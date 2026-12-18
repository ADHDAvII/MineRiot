#!/usr/bin/env python3
"""Self-hosted SQLite IAM store for MINERIOT (RBAC + PBKDF2 passwords + HttpOnly sessions).

Supports:
- One-time Admin bootstrap protected by MINERIOT_ADMIN_SETUP_KEY / iam_bootstrap.key
- Public normal user registration (defaults to read-only 'viewer' role)
- Admin user approval, role switching ('admin' | 'operator' | 'viewer'), and removal
- Device ownership & Connect/Disconnect audit logging
"""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import threading
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_DB_PATH = BASE_DIR / "iam.db"
DEFAULT_BOOTSTRAP_PATH = BASE_DIR / "iam_bootstrap.key"
DEFAULT_VAULT_KEY_PATH = BASE_DIR / "iam_vault.key"
SESSION_COOKIE_NAME = "mineriot_session"
SESSION_TTL_SECONDS = 7 * 24 * 3600
VALID_ROLES = ("founder_cto", "admin", "operator", "sec_auditor", "viewer")
ADMIN_ROLES = ("founder_cto", "admin")
INVITABLE_ROLES = ("admin", "operator", "sec_auditor", "viewer")

ROLE_METADATA: Dict[str, Dict[str, Any]] = {
    "founder_cto": {
        "label": "Global Admin · Founder & CTO",
        "tier": 100,
        "permissions": ["*"],
    },
    "admin": {
        "label": "Workspace Admin",
        "tier": 80,
        "permissions": [
            "iam:users:read",
            "iam:users:write",
            "iam:invites:write",
            "miners:read",
            "miners:control",
            "billing:manage",
            "audit:read",
            "settings:manage",
        ],
    },
    "operator": {
        "label": "Fleet Operator",
        "tier": 50,
        "permissions": ["miners:read", "miners:control", "telemetry:read", "billing:self"],
    },
    "sec_auditor": {
        "label": "Security Auditor",
        "tier": 40,
        "permissions": ["iam:users:read", "audit:read", "miners:read", "telemetry:read"],
    },
    "viewer": {
        "label": "Viewer Member",
        "tier": 10,
        "permissions": ["telemetry:read", "billing:self"],
    },
}


def has_permission(user: Optional[Dict[str, Any]], permission: str) -> bool:
    if not user or not user.get("approved", True):
        return False
    role = str(user.get("role") or "viewer")
    perms = ROLE_METADATA.get(role, ROLE_METADATA["viewer"])["permissions"]
    return "*" in perms or permission in perms
EMAIL_RE = re.compile(r"^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$")
USERNAME_RE = re.compile(r"^[a-z0-9_.-]{3,32}$")
PHONE_RE = re.compile(r"^\+?[0-9]{7,15}$")

DEMO_USER_DEFAULTS = {
    "email": "demo@mineriot.local",
    "username": "demo",
    "phone": "+919999900000",
    "display_name": "Demo User",
    "password": "DemoUser123!",
    "role": "viewer",
}


def demo_access_enabled() -> bool:
    return os.environ.get("MINERIOT_ENABLE_DEMO_USER", "").strip().lower() in ("1", "true", "yes")


def _normalize_email(raw: Optional[str]) -> Optional[str]:
    clean = (raw or "").strip().lower()
    if not clean:
        return None
    if not EMAIL_RE.match(clean):
        raise ValueError("Valid email address is required")
    return clean


def _normalize_username(raw: Optional[str]) -> Optional[str]:
    clean = (raw or "").strip().lower()
    if not clean:
        return None
    if not USERNAME_RE.match(clean):
        raise ValueError("Username must be 3-32 characters (letters, numbers, ., _, -)")
    return clean


def _normalize_phone(raw: Optional[str]) -> Optional[str]:
    clean = re.sub(r"[\s\-()]+", "", (raw or "").strip())
    if not clean:
        return None
    if not PHONE_RE.match(clean):
        raise ValueError("Phone number must contain 7-15 digits (optional leading +)")
    return clean


def _actor_label(row: sqlite3.Row | Dict[str, Any]) -> str:
    if isinstance(row, sqlite3.Row):
        return str(row["email"] or row["username"] or row["phone"] or row["id"])
    return str(row.get("email") or row.get("username") or row.get("phone") or row.get("id") or "")


def _hash_password(password: str, salt: Optional[bytes] = None) -> str:
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters")
    used_salt = salt or secrets.token_bytes(16)
    if hasattr(hashlib, "scrypt"):
        digest = hashlib.scrypt(password.encode("utf-8"), salt=used_salt, n=16384, r=8, p=1, dklen=32)
        return f"scrypt${used_salt.hex()}${digest.hex()}"
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), used_salt, 310_000)
    return f"pbkdf2_sha256${used_salt.hex()}${digest.hex()}"


def _verify_password(password: str, encoded: str) -> bool:
    try:
        scheme, salt_hex, expected_hex = encoded.split("$", 2)
        salt = bytes.fromhex(salt_hex)
        if scheme == "scrypt" and hasattr(hashlib, "scrypt"):
            digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32).hex()
            return hmac.compare_digest(digest, expected_hex)
        if scheme == "pbkdf2_sha256":
            digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 260_000).hex()
            if hmac.compare_digest(digest, expected_hex):
                return True
            digest_310 = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 310_000).hex()
            return hmac.compare_digest(digest_310, expected_hex)
        return False
    except (ValueError, TypeError):
        return False


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class IamStore:
    """Thread-safe SQLite store backing user auth, roles, sessions, and audit logs."""

    def __init__(
        self,
        db_path: Path = DEFAULT_DB_PATH,
        bootstrap_path: Path = DEFAULT_BOOTSTRAP_PATH,
    ) -> None:
        self.db_path = db_path
        self.bootstrap_path = bootstrap_path
        self.vault_key_path = db_path.parent / "iam_vault.key"
        self._lock = threading.RLock()
        self._vault_key = self._load_or_create_vault_key()
        self._init_db()
        self.bootstrap_key_hint: Optional[str] = self._ensure_bootstrap_key()

    def _load_or_create_vault_key(self) -> bytes:
        env_key = os.environ.get("MINERIOT_VAULT_KEY", "").strip()
        if env_key:
            return hashlib.sha256(env_key.encode("utf-8")).digest()
        if self.vault_key_path.exists():
            raw = self.vault_key_path.read_text(encoding="utf-8").strip()
            try:
                decoded = bytes.fromhex(raw)
                if len(decoded) == 32:
                    return decoded
            except ValueError:
                pass
        key_bytes = secrets.token_bytes(32)
        self.vault_key_path.parent.mkdir(parents=True, exist_ok=True)
        self.vault_key_path.write_text(key_bytes.hex(), encoding="utf-8")
        try:
            os.chmod(self.vault_key_path, 0o600)
        except OSError:
            pass
        return key_bytes

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute("PRAGMA synchronous = NORMAL")
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA busy_timeout = 5000")
        return conn

    @contextmanager
    def _db(self) -> Iterator[sqlite3.Connection]:
        with self._lock:
            conn = self._connect()
            try:
                yield conn
            finally:
                conn.close()

    def _init_db(self) -> None:
        with self._db() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    email TEXT UNIQUE,
                    username TEXT UNIQUE,
                    phone TEXT UNIQUE,
                    display_name TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL CHECK(role IN ('founder_cto', 'admin', 'operator', 'sec_auditor', 'viewer')),
                    title TEXT,
                    approved INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    last_login_at TEXT
                );
                CREATE TABLE IF NOT EXISTS invitations (
                    id TEXT PRIMARY KEY,
                    token_hash TEXT NOT NULL UNIQUE,
                    email TEXT NOT NULL,
                    invited_role TEXT NOT NULL CHECK(invited_role IN ('admin', 'operator', 'sec_auditor', 'viewer')),
                    title TEXT,
                    created_by_user_id TEXT NOT NULL,
                    created_by_email TEXT NOT NULL,
                    expires_at INTEGER NOT NULL,
                    accepted_at TEXT,
                    revoked INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    expires_at INTEGER NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
                );
                CREATE TABLE IF NOT EXISTS audit_log (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    actor_email TEXT NOT NULL,
                    action TEXT NOT NULL,
                    target TEXT NOT NULL,
                    timestamp TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS iam_meta (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS subscriptions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT UNIQUE,
                    email TEXT,
                    stripe_customer_id TEXT,
                    stripe_subscription_id TEXT UNIQUE,
                    stripe_session_id TEXT,
                    price_id TEXT,
                    plan_name TEXT NOT NULL DEFAULT 'Operator Pro',
                    status TEXT NOT NULL DEFAULT 'incomplete',
                    current_period_end INTEGER,
                    cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS stripe_webhook_events (
                    event_id TEXT PRIMARY KEY,
                    event_type TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'pending',
                    attempts INTEGER NOT NULL DEFAULT 1,
                    payload_json TEXT NOT NULL,
                    last_error TEXT,
                    received_at TEXT NOT NULL,
                    processed_at TEXT
                );
                CREATE TABLE IF NOT EXISTS device_secrets (
                    device_id TEXT PRIMARY KEY,
                    owner_user_id TEXT,
                    ciphertext TEXT NOT NULL,
                    wallet_masked TEXT,
                    updated_at TEXT NOT NULL
                );
                """
            )
            table_info = conn.execute("PRAGMA table_info(users)").fetchall()
            cols = {row["name"] for row in table_info}
            email_col = next((row for row in table_info if row["name"] == "email"), None)
            schema_sql_row = conn.execute(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='users'"
            ).fetchone()
            schema_sql = str(schema_sql_row["sql"] or "") if schema_sql_row else ""
            needs_role_upgrade = "founder_cto" not in schema_sql or "sec_auditor" not in schema_sql
            if (email_col is not None and email_col["notnull"]) or needs_role_upgrade:
                conn.execute("PRAGMA foreign_keys = OFF")
                conn.execute("PRAGMA legacy_alter_table = ON")
                conn.execute("ALTER TABLE users RENAME TO users_legacy")
                conn.executescript(
                    """
                    CREATE TABLE users (
                        id TEXT PRIMARY KEY,
                        email TEXT UNIQUE,
                        username TEXT UNIQUE,
                        phone TEXT UNIQUE,
                        display_name TEXT NOT NULL,
                        password_hash TEXT NOT NULL,
                        role TEXT NOT NULL CHECK(role IN ('founder_cto', 'admin', 'operator', 'sec_auditor', 'viewer')),
                        title TEXT,
                        approved INTEGER NOT NULL DEFAULT 1,
                        created_at TEXT NOT NULL,
                        last_login_at TEXT
                    );
                    INSERT INTO users (id, email, username, phone, display_name, password_hash, role, approved, created_at, last_login_at)
                    SELECT id, email,
                           CASE WHEN EXISTS(SELECT 1 FROM pragma_table_info('users_legacy') WHERE name='username') THEN username ELSE NULL END,
                           CASE WHEN EXISTS(SELECT 1 FROM pragma_table_info('users_legacy') WHERE name='phone') THEN phone ELSE NULL END,
                           display_name, password_hash, role, approved, created_at, last_login_at
                    FROM users_legacy;
                    DROP TABLE users_legacy;
                    """
                )
                conn.execute("PRAGMA legacy_alter_table = OFF")
                conn.execute("PRAGMA foreign_keys = ON")
                cols = {row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()}
            sessions_sql_row = conn.execute(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='sessions'"
            ).fetchone()
            sessions_sql = str(sessions_sql_row["sql"] or "") if sessions_sql_row else ""
            if "users_legacy" in sessions_sql:
                conn.execute("PRAGMA foreign_keys = OFF")
                conn.executescript(
                    """
                    ALTER TABLE sessions RENAME TO sessions_legacy;
                    CREATE TABLE sessions (
                        token_hash TEXT PRIMARY KEY,
                        user_id TEXT NOT NULL,
                        expires_at INTEGER NOT NULL,
                        created_at TEXT NOT NULL,
                        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
                    );
                    INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
                    SELECT s.token_hash, s.user_id, s.expires_at, s.created_at
                    FROM sessions_legacy s
                    INNER JOIN users u ON u.id = s.user_id;
                    DROP TABLE sessions_legacy;
                    """
                )
                conn.execute("PRAGMA foreign_keys = ON")
            if "username" not in cols:
                conn.execute("ALTER TABLE users ADD COLUMN username TEXT")
            if "phone" not in cols:
                conn.execute("ALTER TABLE users ADD COLUMN phone TEXT")
            if "title" not in cols:
                conn.execute("ALTER TABLE users ADD COLUMN title TEXT")
            conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username) WHERE username IS NOT NULL"
            )
            conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone) WHERE phone IS NOT NULL"
            )

            seeded = conn.execute("SELECT 1 FROM iam_meta WHERE key = 'demo_seeded'").fetchone()
            if seeded is None and demo_access_enabled():
                existing_demo = conn.execute(
                    "SELECT 1 FROM users WHERE LOWER(username) = 'demo' OR LOWER(email) = ?",
                    (DEMO_USER_DEFAULTS["email"],),
                ).fetchone()
                if existing_demo is None:
                    now = datetime.now().isoformat(timespec="seconds")
                    conn.execute(
                        """
                        INSERT INTO users (id, email, username, phone, display_name, password_hash, role, approved, created_at, last_login_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, NULL)
                        """,
                        (
                            secrets.token_hex(12),
                            DEMO_USER_DEFAULTS["email"],
                            DEMO_USER_DEFAULTS["username"],
                            DEMO_USER_DEFAULTS["phone"],
                            DEMO_USER_DEFAULTS["display_name"],
                            _hash_password(DEMO_USER_DEFAULTS["password"]),
                            DEMO_USER_DEFAULTS["role"],
                            now,
                        ),
                    )
                conn.execute("INSERT OR REPLACE INTO iam_meta (key, value) VALUES ('demo_seeded', '1')")
            conn.commit()

    def _get_env_or_file_setup_key(self) -> str:
        env_key = (os.environ.get("MINERIOT_ADMIN_SETUP_KEY") or "").strip()
        if env_key:
            return env_key
        if self.bootstrap_path.exists():
            return self.bootstrap_path.read_text(encoding="utf-8").strip()
        return ""

    def _ensure_bootstrap_key(self) -> Optional[str]:
        if self.has_admin():
            if self.bootstrap_path.exists():
                try:
                    self.bootstrap_path.unlink()
                except OSError:
                    pass
            return None
        env_key = (os.environ.get("MINERIOT_ADMIN_SETUP_KEY") or "").strip()
        if env_key:
            return env_key
        if self.bootstrap_path.exists():
            existing = self.bootstrap_path.read_text(encoding="utf-8").strip()
            if existing:
                return existing
        generated = secrets.token_urlsafe(18)
        self.bootstrap_path.write_text(generated, encoding="utf-8")
        try:
            os.chmod(self.bootstrap_path, 0o600)
        except OSError:
            pass
        return generated

    def has_admin(self) -> bool:
        with self._db() as conn:
            row = conn.execute("SELECT 1 FROM users WHERE role IN ('founder_cto', 'admin') LIMIT 1").fetchone()
            return row is not None

    def has_founder(self) -> bool:
        with self._db() as conn:
            row = conn.execute("SELECT 1 FROM users WHERE role = 'founder_cto' LIMIT 1").fetchone()
            return row is not None

    def _public_user(self, row: sqlite3.Row) -> Dict[str, Any]:
        keys = row.keys()
        role = str(row["role"] or "viewer")
        meta = ROLE_METADATA.get(role, ROLE_METADATA["viewer"])
        title = row["title"] if "title" in keys else None
        if role == "founder_cto" and not title:
            title = "Founder & CTO"
        return {
            "id": row["id"],
            "email": row["email"] or "",
            "username": row["username"] if "username" in keys else None,
            "phone": row["phone"] if "phone" in keys else None,
            "displayName": row["display_name"],
            "role": role,
            "roleLabel": meta["label"],
            "isGlobalAdmin": role == "founder_cto",
            "title": title,
            "permissions": list(meta["permissions"]),
            "approved": bool(row["approved"]),
            "createdAt": row["created_at"],
            "lastLoginAt": row["last_login_at"],
        }

    def record_audit(self, actor_email: str, action: str, target: str) -> None:
        now = datetime.now().isoformat(timespec="seconds")
        with self._db() as conn:
            conn.execute(
                "INSERT INTO audit_log (actor_email, action, target, timestamp) VALUES (?, ?, ?, ?)",
                (actor_email, action, target, now),
            )
            conn.commit()

    def list_audit_logs(self, limit: int = 40) -> List[Dict[str, Any]]:
        with self._db() as conn:
            rows = conn.execute(
                "SELECT id, actor_email, action, target, timestamp FROM audit_log ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]

    def _create_session_for(self, conn: sqlite3.Connection, user_id: str) -> str:
        raw_token = secrets.token_urlsafe(32)
        token_hash = _hash_token(raw_token)
        expires_at = int(time.time()) + SESSION_TTL_SECONDS
        now = datetime.now().isoformat(timespec="seconds")
        conn.execute("DELETE FROM sessions WHERE expires_at < ?", (int(time.time()),))
        conn.execute(
            "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
            (token_hash, user_id, expires_at, now),
        )
        conn.execute("UPDATE users SET last_login_at = ? WHERE id = ?", (now, user_id))
        return raw_token

    def _insert_user(
        self,
        email: Optional[str],
        username: Optional[str],
        phone: Optional[str],
        password: str,
        display_name: str,
        role: str,
        approved: bool,
        create_session: bool = True,
        title: Optional[str] = None,
    ) -> Dict[str, Any]:
        clean_email = _normalize_email(email)
        clean_username = _normalize_username(username)
        clean_phone = _normalize_phone(phone)
        if not (clean_email or clean_username or clean_phone):
            raise ValueError("Provide at least an email address, username, or phone number")
        if role not in VALID_ROLES:
            raise ValueError(f"Role must be one of: {', '.join(VALID_ROLES)}")

        pw_hash = _hash_password(password)
        user_id = secrets.token_hex(12)
        now = datetime.now().isoformat(timespec="seconds")
        fallback_name = (
            (clean_email.split("@", 1)[0] if clean_email else None)
            or clean_username
            or clean_phone
            or "User"
        )
        clean_name = display_name.strip() or fallback_name
        clean_title = title or ("Founder & CTO" if role == "founder_cto" else None)

        with self._db() as conn:
            try:
                conn.execute(
                    """
                    INSERT INTO users (id, email, username, phone, display_name, password_hash, role, title, approved, created_at, last_login_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        user_id,
                        clean_email,
                        clean_username,
                        clean_phone,
                        clean_name,
                        pw_hash,
                        role,
                        clean_title,
                        1 if approved else 0,
                        now,
                        now if create_session else None,
                    ),
                )
            except sqlite3.IntegrityError as exc:
                raise ValueError("An account with this email, username, or phone already exists") from exc
            raw_token = self._create_session_for(conn, user_id) if create_session else None
            conn.commit()
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return {"user": self._public_user(row), "token": raw_token, "label": _actor_label(row)}

    def register_admin(
        self,
        email: str = "",
        password: str = "",
        display_name: str = "",
        setup_key: str = "",
        username: Optional[str] = None,
        phone: Optional[str] = None,
        as_founder: bool = False,
        title: Optional[str] = None,
    ) -> Dict[str, Any]:
        with self._lock:
            if self.has_admin():
                raise PermissionError("An Admin account is already configured")

            expected_key = self._get_env_or_file_setup_key()
            if not expected_key or not hmac.compare_digest(setup_key.strip(), expected_key):
                raise PermissionError("Invalid Admin Setup Key")

            founder_emails = {
                item.strip().lower()
                for item in os.environ.get("MINERIOT_FOUNDER_EMAILS", "").split(",")
                if item.strip()
            }
            norm_email = (email or "").strip().lower()
            target_role = "founder_cto" if (as_founder or (norm_email and norm_email in founder_emails)) else "admin"

            created = self._insert_user(
                email=email,
                username=username,
                phone=phone,
                password=password,
                display_name=display_name,
                role=target_role,
                approved=True,
                create_session=True,
                title=title or ("Founder & CTO" if target_role == "founder_cto" else None),
            )

            if self.bootstrap_path.exists():
                try:
                    self.bootstrap_path.unlink()
                except OSError:
                    pass
            self.bootstrap_key_hint = None
        self.record_audit(created["label"], "ADMIN_BOOTSTRAPPED", f"{created['label']} ({target_role})")
        return {"user": created["user"], "token": created["token"]}

    def claim_founder_cto(self, actor: Dict[str, Any], title: str = "Founder & CTO") -> Dict[str, Any]:
        """Elevate the sole authenticated workspace Admin to Global Admin (Founder & CTO) if none exists yet."""
        with self._lock:
            if self.has_founder():
                raise PermissionError("A Global Admin (Founder & CTO) is already assigned")
            if actor.get("role") != "admin":
                raise PermissionError("Only a workspace Admin can claim the initial Founder & CTO seat")
            with self._db() as conn:
                conn.execute(
                    "UPDATE users SET role = 'founder_cto', title = ? WHERE id = ?",
                    ((title or "Founder & CTO").strip()[:80], actor["id"]),
                )
                conn.commit()
                updated = conn.execute("SELECT * FROM users WHERE id = ?", (actor["id"],)).fetchone()
        pub = self._public_user(updated)
        self.record_audit(_actor_label(updated), "FOUNDER_CTO_CLAIMED", f"{_actor_label(updated)} -> founder_cto")
        return pub

    def register_user(
        self,
        email: str = "",
        password: str = "",
        display_name: str = "",
        username: Optional[str] = None,
        phone: Optional[str] = None,
    ) -> Dict[str, Any]:
        if not self.has_admin():
            raise PermissionError("Register the initial Admin account before user signup")

        created = self._insert_user(
            email=email,
            username=username,
            phone=phone,
            password=password,
            display_name=display_name,
            role="viewer",
            approved=True,
            create_session=True,
        )
        self.record_audit(created["label"], "USER_SIGNED_UP", f"{created['label']} (viewer)")
        return {"user": created["user"], "token": created["token"]}

    def login(self, identifier: str = "", password: str = "", *, email: Optional[str] = None) -> Dict[str, Any]:
        raw_ident = (identifier or email or "").strip()
        if not raw_ident or not password:
            raise PermissionError("Invalid email/username/phone or password")
        if raw_ident.lower() in ("demo", "demo@mineriot.local", "+919999900000") and not demo_access_enabled():
            raise PermissionError("Demo access is disabled")
        clean_low = raw_ident.lower()
        clean_phone = re.sub(r"[\s\-()]+", "", raw_ident)
        phone_candidate = clean_phone if PHONE_RE.match(clean_phone) else None

        with self._db() as conn:
            if phone_candidate:
                digits_only = phone_candidate.lstrip("+")
                row = conn.execute(
                    """
                    SELECT * FROM users
                    WHERE LOWER(email) = ? OR LOWER(username) = ?
                       OR phone = ? OR REPLACE(phone, '+', '') = ?
                    LIMIT 1
                    """,
                    (clean_low, clean_low, phone_candidate, digits_only),
                ).fetchone()
            else:
                row = conn.execute(
                    "SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1",
                    (clean_low, clean_low),
                ).fetchone()

            if row is None or not _verify_password(password, row["password_hash"]) or not bool(row["approved"]):
                raise PermissionError("Invalid email/username/phone or password")
            raw_token = self._create_session_for(conn, row["id"])
            conn.commit()
            updated = conn.execute("SELECT * FROM users WHERE id = ?", (row["id"],)).fetchone()
        actor = _actor_label(updated)
        self.record_audit(actor, "USER_LOGIN", actor)
        return {"user": self._public_user(updated), "token": raw_token}

    def get_user_by_token(self, raw_token: Optional[str]) -> Optional[Dict[str, Any]]:
        if not raw_token or not raw_token.strip():
            return None
        token_hash = _hash_token(raw_token.strip())
        now_ts = int(time.time())
        with self._db() as conn:
            row = conn.execute(
                """
                SELECT u.* FROM sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token_hash = ? AND s.expires_at >= ?
                """,
                (token_hash, now_ts),
            ).fetchone()
            if row is None or not bool(row["approved"]):
                return None
            if (
                ((row["username"] or "").lower() == DEMO_USER_DEFAULTS["username"]
                 or (row["email"] or "").lower() == DEMO_USER_DEFAULTS["email"])
                and not demo_access_enabled()
            ):
                return None
            return self._public_user(row)

    def logout(self, raw_token: Optional[str]) -> None:
        if not raw_token or not raw_token.strip():
            return
        token_hash = _hash_token(raw_token.strip())
        with self._db() as conn:
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
            conn.commit()

    def update_profile(
        self,
        user_id: str,
        display_name: Optional[str] = None,
        email: Optional[str] = None,
        username: Optional[str] = None,
        phone: Optional[str] = None,
        current_password: Optional[str] = None,
        new_password: Optional[str] = None,
        keep_token: Optional[str] = None,
    ) -> Dict[str, Any]:
        with self._db() as conn:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            if row is None:
                raise ValueError("Account not found")
            next_name = (display_name.strip() if display_name is not None else row["display_name"]) or row["display_name"]
            next_email = row["email"] if email is None else _normalize_email(email)
            next_username = row["username"] if username is None else _normalize_username(username)
            next_phone = row["phone"] if phone is None else _normalize_phone(phone)
            if not (next_email or next_username or next_phone):
                raise ValueError("Keep at least an email address, username, or phone number")
            next_hash = row["password_hash"]
            if new_password:
                if not current_password or not _verify_password(current_password, row["password_hash"]):
                    raise PermissionError("Current password does not match")
                next_hash = _hash_password(new_password)
            try:
                conn.execute(
                    """
                    UPDATE users
                    SET display_name = ?, email = ?, username = ?, phone = ?, password_hash = ?
                    WHERE id = ?
                    """,
                    (next_name, next_email, next_username, next_phone, next_hash, user_id),
                )
            except sqlite3.IntegrityError as exc:
                raise ValueError("Email, username, or phone number is already in use") from exc
            if new_password:
                if keep_token and keep_token.strip():
                    conn.execute(
                        "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?",
                        (user_id, _hash_token(keep_token.strip())),
                    )
                else:
                    conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
            conn.commit()
            updated = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        actor = _actor_label(updated)
        self.record_audit(actor, "USER_UPDATED_PROFILE", "password updated" if new_password else actor)
        return self._public_user(updated)

    def list_users(self) -> List[Dict[str, Any]]:
        with self._db() as conn:
            rows = conn.execute("SELECT * FROM users ORDER BY created_at ASC").fetchall()
            return [self._public_user(r) for r in rows]

    def admin_update_user(
        self,
        actor: Dict[str, Any],
        target_user_id: str,
        role: Optional[str] = None,
        approved: Optional[bool] = None,
        display_name: Optional[str] = None,
        email: Optional[str] = None,
        username: Optional[str] = None,
        phone: Optional[str] = None,
        new_password: Optional[str] = None,
    ) -> Dict[str, Any]:
        if actor["id"] == target_user_id and ((role and role != actor["role"]) or approved is False):
            raise PermissionError("Admin cannot demote or suspend their own account")
        if role is not None and role not in VALID_ROLES:
            raise ValueError(f"Role must be one of: {', '.join(VALID_ROLES)}")

        with self._db() as conn:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (target_user_id,)).fetchone()
            if row is None:
                raise ValueError("Target user not found")
            if row["role"] == "founder_cto" and actor.get("role") != "founder_cto":
                raise PermissionError("Only the Global Admin (Founder & CTO) can modify founder accounts")
            if role == "founder_cto" and actor.get("role") != "founder_cto":
                raise PermissionError("Only the Global Admin (Founder & CTO) can assign founder_cto role")
            next_role = role or row["role"]
            next_approved = row["approved"] if approved is None else (1 if approved else 0)
            next_name = (display_name.strip() if display_name is not None else row["display_name"]) or row["display_name"]
            next_email = row["email"] if email is None else _normalize_email(email)
            next_username = row["username"] if username is None else _normalize_username(username)
            next_phone = row["phone"] if phone is None else _normalize_phone(phone)
            if not (next_email or next_username or next_phone):
                raise ValueError("User must have at least an email address, username, or phone number")
            next_hash = _hash_password(new_password) if new_password else row["password_hash"]
            try:
                conn.execute(
                    """
                    UPDATE users
                    SET role = ?, approved = ?, display_name = ?, email = ?, username = ?, phone = ?, password_hash = ?
                    WHERE id = ?
                    """,
                    (next_role, next_approved, next_name, next_email, next_username, next_phone, next_hash, target_user_id),
                )
            except sqlite3.IntegrityError as exc:
                raise ValueError("Email, username, or phone number is already in use") from exc
            if next_approved == 0 or (new_password and actor["id"] != target_user_id):
                conn.execute("DELETE FROM sessions WHERE user_id = ?", (target_user_id,))
            conn.commit()
            updated = conn.execute("SELECT * FROM users WHERE id = ?", (target_user_id,)).fetchone()

        self.record_audit(
            _actor_label(actor),
            "ADMIN_UPDATED_USER",
            f"{_actor_label(updated)} -> role={next_role}, approved={bool(next_approved)}"
            + (", password_reset=True" if new_password else ""),
        )
        return self._public_user(updated)

    def admin_create_user(
        self,
        actor: Dict[str, Any],
        password: str,
        display_name: str = "",
        role: str = "viewer",
        email: Optional[str] = None,
        username: Optional[str] = None,
        phone: Optional[str] = None,
        approved: bool = True,
    ) -> Dict[str, Any]:
        created = self._insert_user(
            email=email,
            username=username,
            phone=phone,
            password=password,
            display_name=display_name,
            role=role,
            approved=approved,
            create_session=False,
        )
        self.record_audit(
            _actor_label(actor),
            "ADMIN_CREATED_USER",
            f"{created['label']} ({role}, approved={approved})",
        )
        return created["user"]

    def admin_delete_user(self, actor: Dict[str, Any], target_user_id: str) -> None:
        if actor["id"] == target_user_id:
            raise PermissionError("Admin cannot delete their own account")
        with self._db() as conn:
            row = conn.execute("SELECT id, email, username, phone, role FROM users WHERE id = ?", (target_user_id,)).fetchone()
            if row is None:
                raise ValueError("User not found")
            if row["role"] == "founder_cto":
                raise PermissionError("Global Admin (Founder & CTO) account cannot be deleted")
            conn.execute("DELETE FROM sessions WHERE user_id = ?", (target_user_id,))
            conn.execute("DELETE FROM users WHERE id = ?", (target_user_id,))
            conn.commit()
        self.record_audit(_actor_label(actor), "ADMIN_DELETED_USER", _actor_label(row))

    # --- Enterprise Invitations (RBAC-Scoped Onboarding) ---

    @staticmethod
    def _public_invite(row: sqlite3.Row) -> Dict[str, Any]:
        now_ts = int(time.time())
        return {
            "id": row["id"],
            "email": row["email"],
            "invitedRole": row["invited_role"],
            "roleLabel": ROLE_METADATA.get(row["invited_role"], ROLE_METADATA["viewer"])["label"],
            "title": row["title"],
            "createdByEmail": row["created_by_email"],
            "expiresAt": row["expires_at"],
            "acceptedAt": row["accepted_at"],
            "revoked": bool(row["revoked"]),
            "expired": row["expires_at"] < now_ts,
            "createdAt": row["created_at"],
        }

    def create_invite(
        self,
        actor: Dict[str, Any],
        email: str,
        role: str = "viewer",
        title: str = "",
        expires_hours: int = 72,
    ) -> Dict[str, Any]:
        if actor.get("role") not in ADMIN_ROLES:
            raise PermissionError("Only Global Admin or Workspace Admin can issue invitations")
        clean_email = _normalize_email(email)
        if not clean_email:
            raise ValueError("Invitee email address is required")
        clean_role = (role or "viewer").strip().lower()
        if clean_role not in INVITABLE_ROLES:
            raise ValueError(f"Invited role must be one of: {', '.join(INVITABLE_ROLES)}")
        if clean_role == "admin" and actor.get("role") != "founder_cto":
            raise PermissionError("Only the Global Admin (Founder & CTO) can invite Workspace Admins")

        raw_token = f"mri_{secrets.token_urlsafe(24)}"
        token_hash = _hash_token(raw_token)
        invite_id = secrets.token_hex(10)
        ttl = max(1, min(720, int(expires_hours))) * 3600
        expires_at = int(time.time()) + ttl
        now = _utc_iso()
        clean_title = (title or "").strip()[:80] or None

        with self._db() as conn:
            conn.execute(
                """
                INSERT INTO invitations (
                    id, token_hash, email, invited_role, title,
                    created_by_user_id, created_by_email, expires_at, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    invite_id,
                    token_hash,
                    clean_email,
                    clean_role,
                    clean_title,
                    actor["id"],
                    _actor_label(actor),
                    expires_at,
                    now,
                ),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM invitations WHERE id = ?", (invite_id,)).fetchone()
        self.record_audit(_actor_label(actor), "INVITE_CREATED", f"{clean_email} ({clean_role})")
        return {"invite": self._public_invite(row), "inviteToken": raw_token}

    def list_invites(self) -> List[Dict[str, Any]]:
        with self._db() as conn:
            rows = conn.execute("SELECT * FROM invitations ORDER BY created_at DESC LIMIT 60").fetchall()
        return [self._public_invite(r) for r in rows]

    def revoke_invite(self, actor: Dict[str, Any], invite_id: str) -> None:
        if actor.get("role") not in ADMIN_ROLES:
            raise PermissionError("Admin access required to revoke invites")
        with self._db() as conn:
            row = conn.execute("SELECT id, email FROM invitations WHERE id = ?", (invite_id,)).fetchone()
            if row is None:
                raise ValueError("Invitation not found")
            conn.execute("UPDATE invitations SET revoked = 1 WHERE id = ?", (invite_id,))
            conn.commit()
        self.record_audit(_actor_label(actor), "INVITE_REVOKED", str(row["email"]))

    def accept_invite(
        self,
        invite_token: str,
        email: str,
        password: str,
        display_name: str = "",
        username: Optional[str] = None,
        phone: Optional[str] = None,
    ) -> Dict[str, Any]:
        clean_token = (invite_token or "").strip()
        if not clean_token:
            raise ValueError("Invitation code or token is required")
        clean_email = _normalize_email(email)
        if not clean_email:
            raise ValueError("Valid email address matching the invitation is required")

        token_hash = _hash_token(clean_token)
        now_ts = int(time.time())
        now_iso = _utc_iso()

        with self._lock:
            with self._db() as conn:
                inv = conn.execute(
                    "SELECT * FROM invitations WHERE token_hash = ?",
                    (token_hash,),
                ).fetchone()
                if inv is None or bool(inv["revoked"]):
                    raise PermissionError("Invalid or revoked invitation token")
                if inv["accepted_at"] is not None:
                    raise PermissionError("Invitation token has already been used")
                if int(inv["expires_at"]) < now_ts:
                    raise PermissionError("Invitation token has expired")
                if str(inv["email"]).strip().lower() != clean_email:
                    raise PermissionError("Invitation email does not match your email address")

            created = self._insert_user(
                email=clean_email,
                username=username,
                phone=phone,
                password=password,
                display_name=display_name,
                role=str(inv["invited_role"]),
                approved=True,
                create_session=True,
                title=inv["title"],
            )
            with self._db() as conn:
                conn.execute(
                    "UPDATE invitations SET accepted_at = ? WHERE id = ?",
                    (now_iso, inv["id"]),
                )
                conn.commit()
        self.record_audit(created["label"], "INVITE_ACCEPTED", f"{clean_email} -> {inv['invited_role']}")
        return {"user": created["user"], "token": created["token"]}

    # --- Stripe Subscription & Durable Webhook Inbox ---

    @staticmethod
    def _public_subscription(row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "userId": row["user_id"],
            "email": row["email"],
            "stripeCustomerId": row["stripe_customer_id"],
            "stripeSubscriptionId": row["stripe_subscription_id"],
            "stripeSessionId": row["stripe_session_id"],
            "priceId": row["price_id"],
            "planName": row["plan_name"],
            "status": row["status"],
            "currentPeriodEnd": row["current_period_end"],
            "cancelAtPeriodEnd": bool(row["cancel_at_period_end"]),
            "updatedAt": row["updated_at"],
        }

    def accept_stripe_webhook_event(self, event_id: str, event_type: str, payload_json: str) -> str:
        now = _utc_iso()
        with self._db() as conn:
            existing = conn.execute(
                "SELECT status FROM stripe_webhook_events WHERE event_id = ?",
                (event_id,),
            ).fetchone()
            if existing is not None:
                if existing["status"] == "processed":
                    return "already_processed"
                conn.execute(
                    "UPDATE stripe_webhook_events SET attempts = attempts + 1, status = 'pending', received_at = ? WHERE event_id = ?",
                    (now, event_id),
                )
                conn.commit()
                return "retrying"
            conn.execute(
                """
                INSERT INTO stripe_webhook_events (event_id, event_type, status, attempts, payload_json, received_at)
                VALUES (?, ?, 'pending', 1, ?, ?)
                """,
                (event_id, event_type, payload_json, now),
            )
            conn.commit()
        return "accepted"

    def complete_stripe_webhook_event(self, event_id: str) -> None:
        now = _utc_iso()
        with self._db() as conn:
            conn.execute(
                "UPDATE stripe_webhook_events SET status = 'processed', last_error = NULL, processed_at = ? WHERE event_id = ?",
                (now, event_id),
            )
            conn.commit()

    def fail_stripe_webhook_event(self, event_id: str, error_text: str) -> None:
        with self._db() as conn:
            conn.execute(
                "UPDATE stripe_webhook_events SET status = 'failed', last_error = ? WHERE event_id = ?",
                (error_text[:500], event_id),
            )
            conn.commit()

    def upsert_subscription(
        self,
        user_id: Optional[str],
        email: Optional[str],
        stripe_customer_id: Optional[str],
        stripe_subscription_id: Optional[str],
        stripe_session_id: Optional[str],
        price_id: Optional[str],
        plan_name: str,
        status: str,
        current_period_end: Optional[int],
        cancel_at_period_end: bool = False,
    ) -> Dict[str, Any]:
        now = _utc_iso()
        clean_email = _normalize_email(email) if email else None
        with self._db() as conn:
            existing = None
            if stripe_subscription_id:
                existing = conn.execute(
                    "SELECT * FROM subscriptions WHERE stripe_subscription_id = ?",
                    (stripe_subscription_id,),
                ).fetchone()
            if existing is None and user_id:
                existing = conn.execute(
                    "SELECT * FROM subscriptions WHERE user_id = ?",
                    (user_id,),
                ).fetchone()
            if existing is None and stripe_customer_id:
                existing = conn.execute(
                    "SELECT * FROM subscriptions WHERE stripe_customer_id = ?",
                    (stripe_customer_id,),
                ).fetchone()
            if existing is None and clean_email:
                existing = conn.execute(
                    "SELECT * FROM subscriptions WHERE email = ?",
                    (clean_email,),
                ).fetchone()

            if existing is None:
                conn.execute(
                    """
                    INSERT INTO subscriptions (
                        user_id, email, stripe_customer_id, stripe_subscription_id, stripe_session_id,
                        price_id, plan_name, status, current_period_end, cancel_at_period_end, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        user_id,
                        clean_email,
                        stripe_customer_id,
                        stripe_subscription_id,
                        stripe_session_id,
                        price_id,
                        plan_name or "Operator Pro",
                        status or "incomplete",
                        current_period_end,
                        1 if cancel_at_period_end else 0,
                        now,
                    ),
                )
            else:
                conn.execute(
                    """
                    UPDATE subscriptions
                    SET user_id = COALESCE(?, user_id),
                        email = COALESCE(?, email),
                        stripe_customer_id = COALESCE(?, stripe_customer_id),
                        stripe_subscription_id = COALESCE(?, stripe_subscription_id),
                        stripe_session_id = COALESCE(?, stripe_session_id),
                        price_id = COALESCE(?, price_id),
                        plan_name = COALESCE(?, plan_name),
                        status = ?,
                        current_period_end = COALESCE(?, current_period_end),
                        cancel_at_period_end = ?,
                        updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        user_id,
                        clean_email,
                        stripe_customer_id,
                        stripe_subscription_id,
                        stripe_session_id,
                        price_id,
                        plan_name,
                        status,
                        current_period_end,
                        1 if cancel_at_period_end else 0,
                        now,
                        existing["id"],
                    ),
                )
            conn.commit()
            row = conn.execute(
                """
                SELECT * FROM subscriptions
                WHERE (? IS NOT NULL AND stripe_subscription_id = ?)
                   OR (? IS NOT NULL AND user_id = ?)
                   OR (? IS NOT NULL AND stripe_customer_id = ?)
                   OR (? IS NOT NULL AND email = ?)
                ORDER BY updated_at DESC LIMIT 1
                """,
                (
                    stripe_subscription_id, stripe_subscription_id,
                    user_id, user_id,
                    stripe_customer_id, stripe_customer_id,
                    clean_email, clean_email,
                ),
            ).fetchone()
        return self._public_subscription(row)

    def update_subscription_by_stripe_ids(
        self,
        stripe_subscription_id: Optional[str] = None,
        stripe_customer_id: Optional[str] = None,
        status: str = "active",
        price_id: Optional[str] = None,
        plan_name: Optional[str] = None,
        current_period_end: Optional[int] = None,
        cancel_at_period_end: Optional[bool] = None,
        user_id: Optional[str] = None,
        email: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        now = _utc_iso()
        clean_email = _normalize_email(email) if email else None
        with self._db() as conn:
            row = None
            if stripe_subscription_id:
                row = conn.execute(
                    "SELECT * FROM subscriptions WHERE stripe_subscription_id = ?",
                    (stripe_subscription_id,),
                ).fetchone()
            if row is None and stripe_customer_id:
                row = conn.execute(
                    "SELECT * FROM subscriptions WHERE stripe_customer_id = ?",
                    (stripe_customer_id,),
                ).fetchone()
            if row is None and user_id:
                row = conn.execute(
                    "SELECT * FROM subscriptions WHERE user_id = ?",
                    (user_id,),
                ).fetchone()
            if row is None and clean_email:
                row = conn.execute(
                    "SELECT * FROM subscriptions WHERE email = ?",
                    (clean_email,),
                ).fetchone()
            if row is None:
                if not (stripe_subscription_id or stripe_customer_id or user_id or clean_email):
                    return None
                conn.execute(
                    """
                    INSERT INTO subscriptions (
                        user_id, email, stripe_customer_id, stripe_subscription_id,
                        price_id, plan_name, status, current_period_end, cancel_at_period_end, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        user_id,
                        clean_email,
                        stripe_customer_id,
                        stripe_subscription_id,
                        price_id,
                        plan_name or "Operator Pro",
                        status,
                        current_period_end,
                        1 if cancel_at_period_end else 0,
                        now,
                    ),
                )
            else:
                next_cancel = row["cancel_at_period_end"] if cancel_at_period_end is None else (1 if cancel_at_period_end else 0)
                conn.execute(
                    """
                    UPDATE subscriptions
                    SET user_id = COALESCE(?, user_id),
                        email = COALESCE(?, email),
                        stripe_customer_id = COALESCE(?, stripe_customer_id),
                        stripe_subscription_id = COALESCE(?, stripe_subscription_id),
                        price_id = COALESCE(?, price_id),
                        plan_name = COALESCE(?, plan_name),
                        status = ?,
                        current_period_end = COALESCE(?, current_period_end),
                        cancel_at_period_end = ?,
                        updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        user_id,
                        clean_email,
                        stripe_customer_id,
                        stripe_subscription_id,
                        price_id,
                        plan_name,
                        status,
                        current_period_end,
                        next_cancel,
                        now,
                        row["id"],
                    ),
                )
            conn.commit()
            updated = conn.execute(
                """
                SELECT * FROM subscriptions
                WHERE (? IS NOT NULL AND stripe_subscription_id = ?)
                   OR (? IS NOT NULL AND stripe_customer_id = ?)
                   OR (? IS NOT NULL AND user_id = ?)
                   OR (? IS NOT NULL AND email = ?)
                ORDER BY updated_at DESC LIMIT 1
                """,
                (
                    stripe_subscription_id, stripe_subscription_id,
                    stripe_customer_id, stripe_customer_id,
                    user_id, user_id,
                    clean_email, clean_email,
                ),
            ).fetchone()
        return self._public_subscription(updated) if updated is not None else None

    def get_subscription_for_user(self, user_id: str, email: Optional[str] = None) -> Optional[Dict[str, Any]]:
        clean_email = _normalize_email(email) if email else None
        with self._db() as conn:
            row = conn.execute(
                """
                SELECT * FROM subscriptions
                WHERE user_id = ? OR (? IS NOT NULL AND email = ?)
                ORDER BY updated_at DESC LIMIT 1
                """,
                (user_id, clean_email, clean_email),
            ).fetchone()
        return self._public_subscription(row) if row is not None else None

    def list_subscriptions(self) -> List[Dict[str, Any]]:
        with self._db() as conn:
            rows = conn.execute("SELECT * FROM subscriptions ORDER BY updated_at DESC").fetchall()
        return [self._public_subscription(r) for r in rows]

    def login_or_register_sso(
        self,
        email: str,
        display_name: str = "",
        provider: str = "google",
    ) -> Dict[str, Any]:
        clean_email = _normalize_email(email)
        if not clean_email:
            raise ValueError("SSO provider did not supply a verified email address")
        now = _utc_iso()
        admin_emails = {
            item.strip().lower()
            for item in os.environ.get("MINERIOT_SSO_ADMIN_EMAILS", "").split(",")
            if item.strip()
        }
        with self._db() as conn:
            existing = conn.execute("SELECT * FROM users WHERE email = ?", (clean_email,)).fetchone()
            if existing is not None:
                if not existing["approved"]:
                    raise PermissionError("Account is disabled by administrator")
                raw_token = secrets.token_urlsafe(32)
                conn.execute("UPDATE users SET last_login_at = ? WHERE id = ?", (now, existing["id"]))
                conn.execute(
                    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
                    (_hash_token(raw_token), existing["id"], int(time.time()) + SESSION_TTL_SECONDS, now),
                )
                conn.commit()
                refreshed = conn.execute("SELECT * FROM users WHERE id = ?", (existing["id"],)).fetchone()
                user_dict = self._public_user(refreshed)
                self.record_audit(clean_email, "USER_SSO_LOGIN", f"provider={provider}")
                return {"user": user_dict, "token": raw_token}

        assigned_role = "admin" if clean_email in admin_emails else "viewer"
        random_pw = secrets.token_urlsafe(32) + "!A1a"
        created = self._insert_user(
            email=clean_email,
            username=None,
            phone=None,
            password=random_pw,
            display_name=display_name or clean_email.split("@", 1)[0],
            role=assigned_role,
            approved=True,
            create_session=True,
        )
        self.record_audit(clean_email, "USER_SSO_REGISTER", f"provider={provider}, role={assigned_role}")
        return {"user": created["user"], "token": created["token"]}

    # --- AEAD Encrypted Device / Wallet / Pool Credential Vault ---

    @staticmethod
    def mask_wallet_address(wallet: Optional[str]) -> Optional[str]:
        clean = (wallet or "").strip()
        if not clean:
            return None
        if len(clean) <= 10:
            return f"{clean[:2]}***{clean[-2:]}" if len(clean) > 4 else "****"
        return f"{clean[:6]}...{clean[-4:]}"

    def _aead_encrypt(self, plaintext: str) -> str:
        nonce = secrets.token_bytes(16)
        enc_key = hmac.new(self._vault_key, b"enc|" + nonce, hashlib.sha256).digest()
        mac_key = hmac.new(self._vault_key, b"mac|" + nonce, hashlib.sha256).digest()
        raw = plaintext.encode("utf-8")
        keystream = bytearray()
        counter = 0
        while len(keystream) < len(raw):
            block = hashlib.sha256(enc_key + counter.to_bytes(4, "big")).digest()
            keystream.extend(block)
            counter += 1
        cipher = bytes(a ^ b for a, b in zip(raw, keystream[: len(raw)]))
        tag = hmac.new(mac_key, nonce + cipher, hashlib.sha256).digest()
        return f"v1${nonce.hex()}${cipher.hex()}${tag.hex()}"

    def _aead_decrypt(self, encoded: str) -> str:
        version, nonce_hex, cipher_hex, tag_hex = encoded.split("$", 3)
        if version != "v1":
            raise ValueError("Unsupported vault cipher version")
        nonce = bytes.fromhex(nonce_hex)
        cipher = bytes.fromhex(cipher_hex)
        tag = bytes.fromhex(tag_hex)
        enc_key = hmac.new(self._vault_key, b"enc|" + nonce, hashlib.sha256).digest()
        mac_key = hmac.new(self._vault_key, b"mac|" + nonce, hashlib.sha256).digest()
        expected_tag = hmac.new(mac_key, nonce + cipher, hashlib.sha256).digest()
        if not hmac.compare_digest(tag, expected_tag):
            raise ValueError("Encrypted vault integrity check failed")
        keystream = bytearray()
        counter = 0
        while len(keystream) < len(cipher):
            block = hashlib.sha256(enc_key + counter.to_bytes(4, "big")).digest()
            keystream.extend(block)
            counter += 1
        plain = bytes(a ^ b for a, b in zip(cipher, keystream[: len(cipher)]))
        return plain.decode("utf-8")

    def set_device_secret(
        self,
        device_id: str,
        owner_user_id: Optional[str],
        secret_payload: Dict[str, Any],
        wallet_address: Optional[str] = None,
    ) -> Optional[str]:
        import json as _json
        clean_wallet = (wallet_address or "").strip() or None
        clean_payload = {k: v for k, v in secret_payload.items() if v not in (None, "")}
        if clean_wallet:
            clean_payload["wallet_address"] = clean_wallet
        masked = self.mask_wallet_address(clean_wallet)
        if not clean_payload:
            return masked
        encoded = self._aead_encrypt(_json.dumps(clean_payload, ensure_ascii=False))
        now = _utc_iso()
        with self._db() as conn:
            conn.execute(
                """
                INSERT INTO device_secrets (device_id, owner_user_id, ciphertext, wallet_masked, updated_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(device_id) DO UPDATE SET
                    owner_user_id = excluded.owner_user_id,
                    ciphertext = excluded.ciphertext,
                    wallet_masked = COALESCE(excluded.wallet_masked, device_secrets.wallet_masked),
                    updated_at = excluded.updated_at
                """,
                (device_id, owner_user_id, encoded, masked, now),
            )
            conn.commit()
        return masked

    def get_device_secret_meta(self, device_id: str) -> Dict[str, Any]:
        with self._db() as conn:
            row = conn.execute(
                "SELECT wallet_masked, updated_at FROM device_secrets WHERE device_id = ?",
                (device_id,),
            ).fetchone()
        if row is None:
            return {"hasSecret": False, "walletMasked": None, "updatedAt": None}
        return {"hasSecret": True, "walletMasked": row["wallet_masked"], "updatedAt": row["updated_at"]}

    def decrypt_device_secret(self, device_id: str) -> Optional[Dict[str, Any]]:
        import json as _json
        with self._db() as conn:
            row = conn.execute("SELECT ciphertext FROM device_secrets WHERE device_id = ?", (device_id,)).fetchone()
        if row is None:
            return None
        return _json.loads(self._aead_decrypt(row["ciphertext"]))

    def delete_device_secret(self, device_id: str) -> None:
        with self._db() as conn:
            conn.execute("DELETE FROM device_secrets WHERE device_id = ?", (device_id,))
            conn.commit()

    def get_database_status(self) -> Dict[str, Any]:
        with self._db() as conn:
            journal_mode = conn.execute("PRAGMA journal_mode").fetchone()[0]
            integrity = conn.execute("PRAGMA quick_check").fetchone()[0]
            sqlite_ver = conn.execute("SELECT sqlite_version()").fetchone()[0]
            now_ts = int(time.time())
            counts = {
                "users": int(conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]),
                "activeSessions": int(conn.execute("SELECT COUNT(*) FROM sessions WHERE expires_at >= ?", (now_ts,)).fetchone()[0]),
                "invitations": int(conn.execute("SELECT COUNT(*) FROM invitations").fetchone()[0]),
                "auditLogs": int(conn.execute("SELECT COUNT(*) FROM audit_log").fetchone()[0]),
                "deviceSecrets": int(conn.execute("SELECT COUNT(*) FROM device_secrets").fetchone()[0]),
                "subscriptions": int(conn.execute("SELECT COUNT(*) FROM subscriptions").fetchone()[0]),
            }
        db_size = self.db_path.stat().st_size if self.db_path.exists() else 0
        return {
            "dbFile": self.db_path.name,
            "sqliteVersion": str(sqlite_ver),
            "journalMode": str(journal_mode).upper(),
            "integrityCheck": str(integrity),
            "sizeBytes": db_size,
            "vaultReady": self.vault_key_path.exists() or bool(os.environ.get("MINERIOT_VAULT_KEY", "").strip()),
            "passwordKdf": "scrypt (16384,8,1)" if hasattr(hashlib, "scrypt") else "PBKDF2-SHA256",
            "counts": counts,
        }

    def run_database_maintenance(self, actor: Dict[str, Any], action: str) -> Dict[str, Any]:
        act = action.strip().lower()
        if act == "integrity_check":
            with self._db() as conn:
                res = str(conn.execute("PRAGMA integrity_check").fetchone()[0])
            self.record_audit(_actor_label(actor), "DB_INTEGRITY_CHECK", res)
            return {"action": act, "detail": f"Integrity check: {res}", "status": self.get_database_status()}
        if act == "prune_sessions":
            now_ts = int(time.time())
            with self._db() as conn:
                cur = conn.execute("DELETE FROM sessions WHERE expires_at < ?", (now_ts,))
                deleted = int(cur.rowcount or 0)
                conn.commit()
            self.record_audit(_actor_label(actor), "DB_PRUNE_SESSIONS", f"pruned={deleted}")
            return {"action": act, "detail": f"Removed {deleted} expired session token(s)", "status": self.get_database_status()}
        if act == "vacuum":
            with self._db() as conn:
                conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
                conn.execute("VACUUM")
            self.record_audit(_actor_label(actor), "DB_VACUUM", "WAL checkpoint + VACUUM completed")
            return {"action": act, "detail": "WAL checkpoint & SQLite VACUUM completed", "status": self.get_database_status()}
        if act == "backup":
            backups_dir = self.db_path.parent / "backups"
            backups_dir.mkdir(parents=True, exist_ok=True)
            stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
            backup_path = backups_dir / f"iam-backup-{stamp}.db"
            with self._db() as src_conn:
                dst_conn = sqlite3.connect(backup_path)
                try:
                    src_conn.backup(dst_conn)
                finally:
                    dst_conn.close()
            try:
                os.chmod(backup_path, 0o600)
            except OSError:
                pass
            self.record_audit(_actor_label(actor), "DB_BACKUP", backup_path.name)
            return {"action": act, "detail": f"Encrypted-vault DB snapshot saved: {backup_path.name}", "status": self.get_database_status()}
        raise ValueError("Unsupported database maintenance action")
