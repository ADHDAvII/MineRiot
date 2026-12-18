#!/usr/bin/env python3
"""Stripe Embedded Form 2 subscription checkout & verified webhook billing helpers."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

STRIPE_API_BASE = "https://api.stripe.com/v1"
STRIPE_API_VERSION = "2026-11-18.endive"
STRIPE_INTEGRATION_IDENTIFIER = "custom_embedded_web_0002"
DEFAULT_WEBHOOK_TOLERANCE_SECONDS = 300


class StripeConfigError(ValueError):
    """Raised when required Stripe credentials or price IDs are not configured."""


class StripeApiError(RuntimeError):
    """Raised when the Stripe REST API returns an error response."""

    def __init__(self, message: str, status_code: int = 502, code: Optional[str] = None) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code


def get_stripe_settings() -> Dict[str, Any]:
    """Return runtime Stripe configuration from environment variables (secrets masked)."""
    secret_key = (os.environ.get("STRIPE_SECRET_KEY") or "").strip()
    publishable_key = (
        os.environ.get("STRIPE_PUBLISHABLE_KEY")
        or os.environ.get("VITE_STRIPE_PUBLISHABLE_KEY")
        or ""
    ).strip()
    webhook_secret = (os.environ.get("STRIPE_WEBHOOK_SECRET") or "").strip()

    default_price_id = (os.environ.get("STRIPE_DEFAULT_PRICE_ID") or "").strip()
    pro_price_id = (os.environ.get("STRIPE_PRO_PRICE_ID") or default_price_id).strip()
    fleet_price_id = (os.environ.get("STRIPE_FLEET_PRICE_ID") or "").strip()

    plans: List[Dict[str, Any]] = [
        {
            "id": "starter",
            "name": "Telemetry Core",
            "tagline": "Essential LAN miner polling & live public markets",
            "priceLabel": "Free",
            "interval": "forever",
            "priceId": None,
            "configured": True,
            "isFree": True,
            "features": [
                "Up to 2 local ASIC/CGMiner devices",
                "Real-time hashrate & temperature telemetry",
                "Live CoinGecko & NiceHash market stream",
            ],
        },
        {
            "id": "pro",
            "name": "Operator Pro",
            "tagline": "Full fleet NOC automation, anomaly alerts & tariff ledger",
            "priceLabel": "$29",
            "interval": "month",
            "priceId": pro_price_id or None,
            "configured": bool(pro_price_id and secret_key and publishable_key),
            "isFree": False,
            "popular": True,
            "features": [
                "Unlimited ASIC/HTTP/CGMiner 4028 devices",
                "Automated thermal & hashboard incident alerts",
                "ZIP deployment analyzer & P&L electricity accounting",
                "Android Telemetry companion sync",
            ],
        },
        {
            "id": "fleet",
            "name": "Facility Enterprise",
            "tagline": "Multi-site RBAC IAM, priority webhooks & SLA exports",
            "priceLabel": "$99",
            "interval": "month",
            "priceId": fleet_price_id or pro_price_id or None,
            "configured": bool((fleet_price_id or pro_price_id) and secret_key and publishable_key),
            "isFree": False,
            "features": [
                "Multi-operator IAM roles & full audit log export",
                "Priority webhook ingestion & custom price mapping",
                "Multi-site stratum & tariff profitability suite",
            ],
        },
    ]

    return {
        "configured": bool(secret_key and publishable_key),
        "secretKeyConfigured": bool(secret_key),
        "webhookSecretConfigured": bool(webhook_secret),
        "publishableKey": publishable_key,
        "stripeVersion": STRIPE_API_VERSION,
        "integrationIdentifier": STRIPE_INTEGRATION_IDENTIFIER,
        "defaultPriceId": default_price_id or pro_price_id,
        "plans": plans,
    }


def resolve_price_for_checkout(plan_id: Optional[str] = None, requested_price_id: Optional[str] = None) -> Tuple[str, str]:
    """Resolve and validate the Stripe Price ID and human plan name for checkout."""
    settings = get_stripe_settings()
    plans_by_id = {p["id"]: p for p in settings["plans"]}
    clean_plan_id = (plan_id or "pro").strip().lower()
    selected_plan = plans_by_id.get(clean_plan_id)

    if selected_plan and selected_plan.get("isFree"):
        raise StripeConfigError("Starter Core is already free and does not require Stripe Checkout.")

    allowed_prices = {
        p["priceId"]: p["name"]
        for p in settings["plans"]
        if p.get("priceId")
    }
    if settings["defaultPriceId"]:
        allowed_prices.setdefault(settings["defaultPriceId"], "Operator Pro")

    if requested_price_id:
        clean_price = requested_price_id.strip()
        if not allowed_prices:
            if not clean_price.startswith("price_"):
                raise StripeConfigError("Invalid Stripe Price ID format.")
            return clean_price, (selected_plan["name"] if selected_plan else "MINERIOT Subscription")
        if clean_price not in allowed_prices:
            raise StripeConfigError("Requested Stripe Price ID is not in the configured plan catalog.")
        return clean_price, allowed_prices[clean_price]

    if selected_plan and selected_plan.get("priceId"):
        return str(selected_plan["priceId"]), str(selected_plan["name"])

    if settings["defaultPriceId"]:
        return str(settings["defaultPriceId"]), "Operator Pro"

    raise StripeConfigError(
        "Stripe Price ID is not configured. Set STRIPE_DEFAULT_PRICE_ID or STRIPE_PRO_PRICE_ID in your environment."
    )


def build_embedded_form_checkout_params(
    price_id: str,
    user: Optional[Dict[str, Any]] = None,
    plan_id: str = "pro",
    return_url: Optional[str] = None,
) -> Dict[str, str]:
    """Build exact form-encoded parameters matching Stripe Embedded Form 2 (2026-11-18.endive)."""
    params: Dict[str, str] = {
        "line_items[0][price]": price_id,
        "line_items[0][quantity]": "1",
        "billing_address_collection": "auto",
        "payment_method_collection": "always",
        "submit_type": "auto",
        "integration_identifier": STRIPE_INTEGRATION_IDENTIFIER,
        "mode": "subscription",
        "ui_mode": "form",
        "metadata[plan_id]": plan_id,
    }
    if user:
        if user.get("id"):
            params["client_reference_id"] = str(user["id"])
            params["metadata[user_id]"] = str(user["id"])
        if user.get("email"):
            params["customer_email"] = str(user["email"])
        if user.get("displayName"):
            params["metadata[customer_name]"] = str(user["displayName"])[:200]
    if return_url:
        params["return_url"] = return_url
    return params


def _stripe_request(
    method: str,
    path: str,
    form_params: Optional[Dict[str, str]] = None,
    idempotency_key: Optional[str] = None,
) -> Dict[str, Any]:
    secret_key = (os.environ.get("STRIPE_SECRET_KEY") or "").strip()
    if not secret_key:
        raise StripeConfigError(
            "STRIPE_SECRET_KEY is not configured on the server. Add it to your environment before creating Checkout sessions."
        )

    url = f"{STRIPE_API_BASE}{path}"
    data: Optional[bytes] = None
    headers: Dict[str, str] = {
        "Authorization": f"Bearer {secret_key}",
        "Stripe-Version": STRIPE_API_VERSION,
        "Accept": "application/json",
    }
    if form_params is not None:
        data = urllib.parse.urlencode(form_params).encode("utf-8")
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    if idempotency_key:
        headers["Idempotency-Key"] = idempotency_key[:255]

    req = urllib.request.Request(url=url, data=data, headers=headers, method=method.upper())
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw = resp.read().decode("utf-8")
            parsed = json.loads(raw) if raw else {}
            return parsed if isinstance(parsed, dict) else {}
    except urllib.error.HTTPError as exc:
        body_text = ""
        try:
            body_text = exc.read().decode("utf-8", errors="replace")
        finally:
            exc.close()
        err_msg = f"Stripe API HTTP {exc.code}"
        err_code: Optional[str] = None
        try:
            err_json = json.loads(body_text)
            if isinstance(err_json, dict) and isinstance(err_json.get("error"), dict):
                err_msg = str(err_json["error"].get("message") or err_msg)
                err_code = err_json["error"].get("code")
        except json.JSONDecodeError:
            if body_text:
                err_msg = f"{err_msg}: {body_text[:240]}"
        raise StripeApiError(err_msg, status_code=exc.code, code=err_code) from exc
    except urllib.error.URLError as exc:
        raise StripeApiError(f"Failed to reach Stripe API: {exc.reason}", status_code=502) from exc


def create_checkout_session(
    user: Dict[str, Any],
    plan_id: Optional[str] = None,
    price_id: Optional[str] = None,
    idempotency_key: Optional[str] = None,
    return_url: Optional[str] = None,
) -> Dict[str, Any]:
    """Create a Stripe Checkout Session configured for Embedded Form 2 subscription flow."""
    clean_plan_id = (plan_id or "pro").strip().lower()
    resolved_price_id, plan_name = resolve_price_for_checkout(clean_plan_id, price_id)
    form_params = build_embedded_form_checkout_params(
        price_id=resolved_price_id,
        user=user,
        plan_id=clean_plan_id,
        return_url=return_url,
    )
    if not idempotency_key:
        # Derive operation-scoped idempotency key (per user + plan + 10-minute bucket)
        bucket = int(time.time() // 600)
        raw_key = f"checkout:{user.get('id', 'anon')}:{resolved_price_id}:{bucket}"
        idempotency_key = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()[:40]

    session = _stripe_request("POST", "/checkout/sessions", form_params=form_params, idempotency_key=idempotency_key)
    return {
        "sessionId": session.get("id"),
        "clientSecret": session.get("client_secret"),
        "url": session.get("url"),
        "status": session.get("status"),
        "paymentStatus": session.get("payment_status"),
        "priceId": resolved_price_id,
        "planId": clean_plan_id,
        "planName": plan_name,
        "stripeVersion": STRIPE_API_VERSION,
        "integrationIdentifier": STRIPE_INTEGRATION_IDENTIFIER,
    }


def retrieve_checkout_session(session_id: str) -> Dict[str, Any]:
    """Retrieve a Checkout Session from Stripe API (with expanded subscription object)."""
    clean_id = session_id.strip()
    if not clean_id or not clean_id.startswith("cs_"):
        raise StripeConfigError("Invalid Stripe Checkout Session ID")
    return _stripe_request("GET", f"/checkout/sessions/{urllib.parse.quote(clean_id)}?expand[]=subscription")


def verify_stripe_signature(
    payload: bytes,
    sig_header: str,
    webhook_secret: str,
    tolerance_seconds: int = DEFAULT_WEBHOOK_TOLERANCE_SECONDS,
    now_ts: Optional[int] = None,
) -> bool:
    """Verify Stripe-Signature HMAC-SHA256 header and timestamp tolerance."""
    if not sig_header or not webhook_secret:
        return False

    timestamp: Optional[int] = None
    signatures_v1: List[str] = []
    for part in sig_header.split(","):
        if "=" not in part:
            continue
        k, v = part.strip().split("=", 1)
        if k == "t":
            try:
                timestamp = int(v)
            except ValueError:
                return False
        elif k == "v1":
            if v:
                signatures_v1.append(v)

    if timestamp is None or not signatures_v1:
        return False

    current_time = int(time.time()) if now_ts is None else int(now_ts)
    if abs(current_time - timestamp) > max(0, tolerance_seconds):
        return False

    signed_payload = f"{timestamp}.".encode("utf-8") + payload
    expected_sig = hmac.new(
        webhook_secret.strip().encode("utf-8"),
        signed_payload,
        hashlib.sha256,
    ).hexdigest()

    return any(hmac.compare_digest(expected_sig, candidate) for candidate in signatures_v1)


def _plan_name_for_price(price_id: Optional[str]) -> str:
    if not price_id:
        return "Operator Pro"
    settings = get_stripe_settings()
    for plan in settings["plans"]:
        if plan.get("priceId") == price_id:
            return str(plan["name"])
    return "Operator Pro"


def _extract_price_from_subscription(sub_obj: Dict[str, Any]) -> Optional[str]:
    items = (sub_obj.get("items") or {}).get("data")
    if isinstance(items, list) and items:
        first_price = (items[0] or {}).get("price")
        if isinstance(first_price, dict):
            return first_price.get("id")
        if isinstance(first_price, str):
            return first_price
    return None


def sync_checkout_session_to_store(session: Dict[str, Any], iam_store_obj: Any, fallback_user: Optional[Dict[str, Any]] = None) -> Optional[Dict[str, Any]]:
    """Persist checkout session + expanded subscription info into IamStore safely."""
    metadata = session.get("metadata") if isinstance(session.get("metadata"), dict) else {}
    user_id = str(metadata.get("user_id") or session.get("client_reference_id") or (fallback_user or {}).get("id") or "")
    email = str(
        session.get("customer_email")
        or ((session.get("customer_details") or {}).get("email") if isinstance(session.get("customer_details"), dict) else "")
        or (fallback_user or {}).get("email")
        or ""
    ).strip().lower() or None

    sub_raw = session.get("subscription")
    sub_id = sub_raw.get("id") if isinstance(sub_raw, dict) else (str(sub_raw) if sub_raw else None)
    sub_status = (
        str(sub_raw.get("status"))
        if isinstance(sub_raw, dict) and sub_raw.get("status")
        else ("active" if session.get("payment_status") == "paid" else str(session.get("status") or "incomplete"))
    )
    price_id = _extract_price_from_subscription(sub_raw) if isinstance(sub_raw, dict) else None
    period_end = int(sub_raw["current_period_end"]) if isinstance(sub_raw, dict) and sub_raw.get("current_period_end") else None
    cancel_at_period_end = bool(sub_raw.get("cancel_at_period_end")) if isinstance(sub_raw, dict) else False
    customer_id = session.get("customer")
    if isinstance(customer_id, dict):
        customer_id = customer_id.get("id")
    plan_name = _plan_name_for_price(price_id)
    if metadata.get("plan_id") == "fleet":
        plan_name = "Facility Enterprise"

    if not user_id and not email and not customer_id and not sub_id:
        return None

    return iam_store_obj.upsert_subscription(
        user_id=user_id or None,
        email=email,
        stripe_customer_id=str(customer_id) if customer_id else None,
        stripe_subscription_id=str(sub_id) if sub_id else None,
        stripe_session_id=str(session.get("id")) if session.get("id") else None,
        price_id=price_id,
        plan_name=plan_name,
        status=sub_status,
        current_period_end=period_end,
        cancel_at_period_end=cancel_at_period_end,
    )


def apply_verified_webhook_event(event: Dict[str, Any], iam_store_obj: Any) -> Dict[str, Any]:
    """Process a verified Stripe event idempotently using the durable webhook inbox."""
    event_id = str(event.get("id") or "").strip()
    event_type = str(event.get("type") or "").strip()
    if not event_id or not event_type:
        raise ValueError("Webhook event missing id or type")

    payload_json = json.dumps(event, ensure_ascii=False)
    inbox_state = iam_store_obj.accept_stripe_webhook_event(event_id, event_type, payload_json)
    if inbox_state == "already_processed":
        return {"ok": True, "eventId": event_id, "eventType": event_type, "deduplicated": True}

    data_obj = ((event.get("data") or {}).get("object")) if isinstance(event.get("data"), dict) else {}
    if not isinstance(data_obj, dict):
        data_obj = {}

    try:
        if event_type == "checkout.session.completed":
            sync_checkout_session_to_store(data_obj, iam_store_obj)
        elif event_type in (
            "customer.subscription.created",
            "customer.subscription.updated",
            "customer.subscription.deleted",
        ):
            sub_id = str(data_obj.get("id") or "").strip() or None
            customer_id = data_obj.get("customer")
            if isinstance(customer_id, dict):
                customer_id = customer_id.get("id")
            status = str(data_obj.get("status") or ("canceled" if event_type.endswith("deleted") else "active"))
            price_id = _extract_price_from_subscription(data_obj)
            plan_name = _plan_name_for_price(price_id) if price_id else None
            period_end = int(data_obj["current_period_end"]) if data_obj.get("current_period_end") else None
            cancel_at_period_end = bool(data_obj.get("cancel_at_period_end", False))
            metadata = data_obj.get("metadata") if isinstance(data_obj.get("metadata"), dict) else {}
            user_id = str(metadata.get("user_id") or "") or None
            iam_store_obj.update_subscription_by_stripe_ids(
                stripe_subscription_id=sub_id,
                stripe_customer_id=str(customer_id) if customer_id else None,
                status=status,
                price_id=price_id,
                plan_name=plan_name,
                current_period_end=period_end,
                cancel_at_period_end=cancel_at_period_end,
                user_id=user_id,
            )
        elif event_type in ("invoice.paid", "invoice.payment_failed"):
            sub_id = data_obj.get("subscription")
            if isinstance(sub_id, dict):
                sub_id = sub_id.get("id")
            customer_id = data_obj.get("customer")
            if isinstance(customer_id, dict):
                customer_id = customer_id.get("id")
            email = str(data_obj.get("customer_email") or "").strip().lower() or None
            next_status = "active" if event_type == "invoice.paid" else "past_due"
            iam_store_obj.update_subscription_by_stripe_ids(
                stripe_subscription_id=str(sub_id) if sub_id else None,
                stripe_customer_id=str(customer_id) if customer_id else None,
                status=next_status,
                email=email,
            )
        elif event_type == "payment_intent.succeeded":
            # Record audit marker; subscription lifecycle events handle plan transitions
            iam_store_obj.record_audit("stripe:webhook", "STRIPE_PAYMENT_SUCCEEDED", str(data_obj.get("id") or event_id))

        iam_store_obj.complete_stripe_webhook_event(event_id)
        return {"ok": True, "eventId": event_id, "eventType": event_type, "deduplicated": False}
    except Exception as exc:
        iam_store_obj.fail_stripe_webhook_event(event_id, str(exc))
        raise
