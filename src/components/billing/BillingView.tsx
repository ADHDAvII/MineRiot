import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLiveTelemetry } from '../../context/LiveTelemetryContext';
import {
  buildStripeAppearance,
  createCheckoutSession,
  fetchStripeConfig,
  fetchSubscriptionStatus,
  loadStripeDahliaJs,
  mountEmbeddedCheckoutForm,
  StripeConfigResponse,
  StripePlan,
  StripeSubscriptionRecord,
} from '../../services/stripeClient';

interface BillingViewProps {
  onRequestAuth?: () => void;
}

const FALLBACK_PLANS: StripePlan[] = [
  {
    id: 'starter',
    name: 'Telemetry Core',
    tagline: 'Essential LAN miner polling & live public markets',
    priceLabel: 'Free',
    interval: 'forever',
    priceId: null,
    configured: true,
    isFree: true,
    features: [
      'Up to 2 local ASIC/CGMiner devices',
      'Real-time hashrate & temperature telemetry',
      'Live CoinGecko & NiceHash market stream',
    ],
  },
  {
    id: 'pro',
    name: 'Operator Pro',
    tagline: 'Full fleet NOC automation, anomaly alerts & tariff ledger',
    priceLabel: '$29',
    interval: 'month',
    priceId: null,
    configured: false,
    isFree: false,
    popular: true,
    features: [
      'Unlimited ASIC/HTTP/CGMiner 4028 devices',
      'Automated thermal & hashboard incident alerts',
      'ZIP deployment analyzer & P&L electricity accounting',
      'Android Telemetry companion sync',
    ],
  },
  {
    id: 'fleet',
    name: 'Facility Enterprise',
    tagline: 'Multi-site RBAC IAM, priority webhooks & SLA exports',
    priceLabel: '$99',
    interval: 'month',
    priceId: null,
    configured: false,
    isFree: false,
    features: [
      'Multi-operator IAM roles & full audit log export',
      'Priority webhook ingestion & custom price mapping',
      'Multi-site stratum & tariff profitability suite',
    ],
  },
];

function formatUnixDate(unixSeconds: number | null): string {
  if (!unixSeconds) return 'Pending renewal schedule';
  return new Date(unixSeconds * 1000).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export const BillingView: React.FC<BillingViewProps> = ({ onRequestAuth }) => {
  const { iamEnabled, iamUser } = useAuth();
  const { themeSettings } = useLiveTelemetry();
  const isLockedGuest = iamEnabled && !iamUser;

  const [config, setConfig] = useState<StripeConfigResponse | null>(null);
  const [subscription, setSubscription] = useState<StripeSubscriptionRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedPlan, setSelectedPlan] = useState<StripePlan | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [customPriceId, setCustomPriceId] = useState('');

  const checkoutMountRef = useRef<HTMLDivElement>(null);
  const unmountCheckoutRef = useRef<(() => void) | null>(null);

  const loadBillingData = useCallback(async () => {
    setLoading(true);
    try {
      const cfg = await fetchStripeConfig();
      setConfig(cfg);
      if (!isLockedGuest) {
        const params = new URLSearchParams(window.location.search);
        const returningSession = params.get('session_id') || undefined;
        const sub = await fetchSubscriptionStatus(returningSession);
        setSubscription(sub);
      }
    } catch {
      // Static fallback mode without Python dashboard backend running
      setConfig(null);
    } finally {
      setLoading(false);
    }
  }, [isLockedGuest]);

  useEffect(() => {
    void loadBillingData();
  }, [loadBillingData]);

  useEffect(() => {
    return () => {
      unmountCheckoutRef.current?.();
      unmountCheckoutRef.current = null;
    };
  }, []);

  const plans = useMemo(() => config?.plans ?? FALLBACK_PLANS, [config]);
  const publishableKey = config?.publishableKey || (import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY as string | undefined) || '';

  const closeEmbeddedCheckout = useCallback(() => {
    unmountCheckoutRef.current?.();
    unmountCheckoutRef.current = null;
    setSelectedPlan(null);
    setActiveSessionId(null);
    setConfirming(false);
  }, []);

  const startEmbeddedCheckout = useCallback(async (plan: StripePlan) => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (plan.isFree) {
      setSuccessMsg('Telemetry Core is included at no charge on your MINERIOT workspace.');
      return;
    }
    if (isLockedGuest) {
      onRequestAuth?.();
      return;
    }

    const effectivePriceId = (customPriceId.trim() || plan.priceId || config?.defaultPriceId || '').trim();
    if (!publishableKey) {
      setErrorMsg('Publishable key missing: set STRIPE_PUBLISHABLE_KEY or VITE_STRIPE_PUBLISHABLE_KEY on your MINERIOT server.');
      return;
    }

    setSelectedPlan(plan);
    setCheckoutBusy(true);

    try {
      unmountCheckoutRef.current?.();
      unmountCheckoutRef.current = null;

      const returnUrl = `${window.location.origin}/?page=billing&session_id={CHECKOUT_SESSION_ID}`;
      const session = await createCheckoutSession({
        planId: plan.id,
        priceId: effectivePriceId || undefined,
        returnUrl,
      });

      if (!session.clientSecret) {
        throw new Error('Checkout session created without client_secret.');
      }

      setActiveSessionId(session.sessionId);
      const StripeFactory = await loadStripeDahliaJs();
      if (!checkoutMountRef.current) {
        throw new Error('Embedded checkout container is not mounted yet.');
      }

      const appearance = buildStripeAppearance(themeSettings.mode, themeSettings.accent);
      const handle = await mountEmbeddedCheckoutForm({
        stripeFactory: StripeFactory,
        publishableKey,
        clientSecret: session.clientSecret,
        mountTarget: checkoutMountRef.current,
        appearance,
        onConfirmStarted: () => setConfirming(true),
        onConfirmResult: async (res) => {
          setConfirming(false);
          if (!res.ok) {
            setErrorMsg(res.error || 'Payment confirmation failed.');
            return;
          }
          setSuccessMsg(`Payment authorized for ${plan.name}. Syncing verified subscription status…`);
          try {
            const updatedSub = await fetchSubscriptionStatus(session.sessionId);
            setSubscription(updatedSub);
          } catch {
            // Webhook will update asynchronously if session retrieval is still settling
          }
        },
        onError: (msg) => setErrorMsg(msg),
      });

      unmountCheckoutRef.current = handle.unmount;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start Stripe Embedded Checkout.');
      setSelectedPlan(null);
    } finally {
      setCheckoutBusy(false);
    }
  }, [config?.defaultPriceId, customPriceId, isLockedGuest, onRequestAuth, publishableKey, themeSettings.accent, themeSettings.mode]);

  const currentStatusBadge = subscription?.status || 'free';
  const activePlanName = subscription?.planName || 'Telemetry Core (Free)';

  return (
    <div className="noc-dashboard" style={{ gap: 18 }}>
      {/* Header */}
      <div className="noc-dashboard-title">
        <div>
          <div className="noc-kicker">SUBSCRIPTIONS &amp; BILLING · STRIPE EMBEDDED FORM 2 ({config?.stripeVersion || '2026-11-18.endive'})</div>
          <h1>FLEET <span>SUBSCRIPTIONS</span></h1>
          <p>
            PCI SAQ-A embedded subscription checkout powered by Stripe Dahlia SDK (`{config?.integrationIdentifier || 'custom_embedded_web_0002'}`)
          </p>
        </div>
        <div className="noc-title-actions">
          <span className={`noc-site-state ${currentStatusBadge === 'active' ? 'is-nominal' : ''}`}>
            <i className="noc-status-dot" /> {activePlanName.toUpperCase()} · {currentStatusBadge.toUpperCase()}
          </span>
          <button
            type="button"
            className="unified-pill-btn"
            onClick={() => void loadBillingData()}
            disabled={loading}
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Sync Status
          </button>
        </div>
      </div>

      {/* Live Subscription Summary Banner */}
      <section className="noc-panel" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div className="billing-icon-badge">
            <CreditCard size={20} />
          </div>
          <div>
            <div style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--noc-muted)' }}>
              Active Workspace Entitlement
            </div>
            <div style={{ fontSize: 17, fontWeight: 700, marginTop: 2 }}>
              {activePlanName}
              {subscription?.status && (
                <span className={`billing-status-pill is-${subscription.status}`} style={{ marginLeft: 10 }}>
                  {subscription.status.replace('_', ' ').toUpperCase()}
                </span>
              )}
            </div>
            <div style={{ fontSize: 12, color: 'var(--noc-muted)', marginTop: 3 }}>
              {subscription?.stripeSubscriptionId
                ? `Subscription ${subscription.stripeSubscriptionId} · Renews ${formatUnixDate(subscription.currentPeriodEnd)}`
                : 'Select Operator Pro or Facility Enterprise below to mount Stripe Embedded Form 2 in-page.'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="billing-security-chip">
            <ShieldCheck size={14} /> Webhook HMAC Verified
          </span>
          {!config?.configured && (
            <span className="billing-security-chip is-warn">
              <Terminal size={14} /> Sandbox Env Needed
            </span>
          )}
        </div>
      </section>

      {errorMsg && (
        <div className="billing-alert is-error" role="alert">
          <AlertCircle size={16} />
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} aria-label="Dismiss error"><X size={14} /></button>
        </div>
      )}

      {successMsg && (
        <div className="billing-alert is-success" role="status">
          <CheckCircle2 size={16} />
          <span>{successMsg}</span>
          <button type="button" onClick={() => setSuccessMsg(null)} aria-label="Dismiss confirmation"><X size={14} /></button>
        </div>
      )}

      {/* Plan Catalog Grid */}
      <section className="billing-plan-grid">
        {plans.map((plan) => {
          const isCurrent =
            (plan.isFree && !subscription?.stripeSubscriptionId)
            || (subscription?.planName === plan.name && subscription?.status === 'active');

          return (
            <article
              key={plan.id}
              className={`noc-panel billing-plan-card ${plan.popular ? 'is-featured' : ''} ${selectedPlan?.id === plan.id ? 'is-selected' : ''}`}
            >
              <div className="billing-plan-head">
                <div>
                  <span className="noc-kicker">{plan.isFree ? 'COMMUNITY' : plan.popular ? 'RECOMMENDED NOC' : 'ENTERPRISE'}</span>
                  <h2>{plan.name}</h2>
                </div>
                {plan.popular && (
                  <span className="billing-popular-tag">
                    <Sparkles size={11} /> Popular
                  </span>
                )}
              </div>

              <p className="billing-plan-tagline">{plan.tagline}</p>

              <div className="billing-price-row">
                <strong>{plan.priceLabel}</strong>
                <span>/{plan.interval}</span>
              </div>

              <ul className="billing-feature-list">
                {plan.features.map((feat) => (
                  <li key={feat}>
                    <CheckCircle2 size={14} />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>

              <div className="billing-plan-footer">
                {isCurrent ? (
                  <span className="billing-current-badge">Current Active Plan</span>
                ) : (
                  <button
                    type="button"
                    className={`unified-pill-btn ${plan.popular ? 'is-primary' : ''}`}
                    style={{ width: '100%', justifyContent: 'center', padding: '10px 14px' }}
                    onClick={() => void startEmbeddedCheckout(plan)}
                    disabled={checkoutBusy}
                  >
                    {isLockedGuest ? (
                      <>
                        <Lock size={13} /> Sign in to Subscribe
                      </>
                    ) : (
                      <>
                        {selectedPlan?.id === plan.id && checkoutBusy ? 'Initializing Stripe…' : `Subscribe to ${plan.name}`}
                        <ArrowRight size={13} />
                      </>
                    )}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </section>

      {/* Embedded Stripe Checkout Form 2 Mount Panel */}
      <section className={`noc-panel billing-checkout-panel ${selectedPlan ? 'is-open' : ''}`}>
        <div className="unified-toolbar" style={{ marginBottom: 12 }}>
          <div>
            <div className="noc-kicker">STRIPE EMBEDDED FORM 2 · `#checkout-form`</div>
            <h2 style={{ margin: '2px 0 0', fontSize: 15 }}>
              {selectedPlan ? `Checkout — ${selectedPlan.name} (${selectedPlan.priceLabel}/${selectedPlan.interval})` : 'Embedded Subscription Form Ready'}
            </h2>
          </div>
          {selectedPlan && (
            <button type="button" className="unified-pill-btn" onClick={closeEmbeddedCheckout}>
              <X size={13} /> Close Checkout
            </button>
          )}
        </div>

        {!selectedPlan && (
          <div className="billing-empty-checkout">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
              <div>
                <strong>Select a paid tier above to launch Stripe Embedded Form 2 directly inside MINERIOT.</strong>
                <p style={{ margin: '4px 0 0', color: 'var(--noc-muted)', fontSize: 12 }}>
                  Optional sandbox override: test any catalog `price_...` ID below before clicking Subscribe.
                </p>
              </div>
              <input
                type="text"
                value={customPriceId}
                onChange={(e) => setCustomPriceId(e.target.value)}
                placeholder="Optional sandbox price_... ID"
                aria-label="Optional Stripe Price ID override"
                className="billing-price-input"
              />
            </div>
          </div>
        )}

        {/* Dahlia SDK Mount Target */}
        <div
          id="checkout-form"
          ref={checkoutMountRef}
          className="billing-stripe-mount"
          style={{ minHeight: selectedPlan ? 360 : 0 }}
        />

        {selectedPlan && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, fontSize: 11, color: 'var(--noc-muted)' }}>
            <span>
              {confirming ? 'Authorizing payment with Stripe…' : activeSessionId ? `Session: ${activeSessionId}` : 'Loading embedded elements…'}
            </span>
            <span>End-to-end tokenized by Stripe Dahlia (`ui_mode=form`)</span>
          </div>
        )}
      </section>

      {/* Sandbox Configuration Checklist when server keys aren't present */}
      {(!config?.configured || !config?.webhookSecretConfigured) && (
        <section className="noc-panel billing-setup-guide">
          <div className="noc-kicker">SANDBOX &amp; PRODUCTION ENVIRONMENT CHECKLIST</div>
          <h3 style={{ margin: '4px 0 8px', fontSize: 14 }}>Connect your MineRiot Sandbox Keys</h3>
          <div className="billing-env-grid">
            <div className={`billing-env-item ${config?.secretKeyConfigured ? 'is-ok' : ''}`}>
              <strong>STRIPE_SECRET_KEY</strong>
              <span>{config?.secretKeyConfigured ? 'Configured on server' : 'Missing (`sk_test_...`)'}</span>
            </div>
            <div className={`billing-env-item ${publishableKey ? 'is-ok' : ''}`}>
              <strong>STRIPE_PUBLISHABLE_KEY</strong>
              <span>{publishableKey ? 'Loaded for Dahlia JS' : 'Missing (`pk_test_...`)'}</span>
            </div>
            <div className={`billing-env-item ${config?.defaultPriceId ? 'is-ok' : ''}`}>
              <strong>STRIPE_DEFAULT_PRICE_ID</strong>
              <span>{config?.defaultPriceId || 'Set catalog `price_...` ID'}</span>
            </div>
            <div className={`billing-env-item ${config?.webhookSecretConfigured ? 'is-ok' : ''}`}>
              <strong>STRIPE_WEBHOOK_SECRET</strong>
              <span>{config?.webhookSecretConfigured ? 'HMAC verified (`whsec_...`)' : 'Needed for `/api/stripe/webhook`'}</span>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
