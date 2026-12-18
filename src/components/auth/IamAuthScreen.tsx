import React, { useState } from 'react';
import { ArrowLeft, KeyRound, MailCheck, ShieldCheck, Sparkles, UserPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BrandBanner, BrandLogo } from '../common/BrandLogo';
import { PasswordInput } from '../common/PasswordInput';

interface IamAuthScreenProps {
  onClose?: () => void;
}

function getInitialInviteToken(): string {
  if (typeof window === 'undefined') return '';
  return new URLSearchParams(window.location.search).get('invite')?.trim() || '';
}

export const IamAuthScreen: React.FC<IamAuthScreenProps> = ({ onClose }) => {
  const {
    hasAdmin,
    demoEnabled,
    isFirebaseConfigured,
    signInWithGoogle,
    loginIam,
    registerAdmin,
    registerUser,
    acceptInvite,
  } = useAuth();
  const initialInvite = getInitialInviteToken();
  const [mode, setMode] = useState<'login' | 'signup' | 'invite' | 'admin-bootstrap'>(
    initialInvite ? 'invite' : hasAdmin ? 'login' : 'admin-bootstrap',
  );
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [setupKey, setSetupKey] = useState('');
  const [inviteToken, setInviteToken] = useState(initialInvite);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'admin-bootstrap') {
        await registerAdmin({
          email: email.trim() || undefined,
          username: username.trim() || undefined,
          phone: phone.trim() || undefined,
          password,
          displayName,
          setupKey,
          asFounder: true,
          title: 'Founder & CTO',
        });
      } else if (mode === 'invite') {
        if (!inviteToken.trim()) {
          throw new Error('Paste your Invite Token from your Administrator.');
        }
        await acceptInvite({
          inviteToken: inviteToken.trim(),
          email: email.trim() || undefined,
          username: username.trim() || undefined,
          phone: phone.trim() || undefined,
          password,
          displayName,
        });
      } else if (mode === 'signup') {
        if (!email.trim() && !username.trim() && !phone.trim()) {
          throw new Error('Provide at least an Email, Username, or Phone Number.');
        }
        await registerUser({
          email: email.trim() || undefined,
          username: username.trim() || undefined,
          phone: phone.trim() || undefined,
          password,
          displayName,
        });
      } else {
        await loginIam(identifier, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoQuickLogin = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await loginIam('demo', 'DemoUser123!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSso = async () => {
    setError(null);
    if (!isFirebaseConfigured) {
      setError('Configure Firebase Google SSO or server GOOGLE_OAUTH_CLIENT_ID to enable 1-click SSO.');
      return;
    }
    setSubmitting(true);
    try {
      await signInWithGoogle();
      onClose?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google SSO sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="iam-auth-screen">
      <div className="iam-auth-bg-watermark" aria-hidden="true">
        <div className="iam-auth-bg-sheen brand-shine-surface" />
      </div>
      <div className="iam-auth-glass">
        {onClose && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button type="button" className="unified-pill-btn" onClick={onClose}>
              <ArrowLeft size={12} /> Back to Live Feed
            </button>
            <span style={{ fontSize: 10, color: 'var(--noc-muted)' }}>Sign in to unlock NOC &amp; Personal Devices</span>
          </div>
        )}
        <BrandBanner shine />
        <div className="iam-auth-brand">
          <BrandLogo size={42} shine />
          <div>
            <div className="noc-kicker">MINERIOT ACCOUNT · LOGIN · SIGN UP · SSO · INVITE</div>
            <h1 style={{ margin: '2px 0 0', fontSize: 18, fontWeight: 700, color: '#ffffff' }}>
              {mode === 'admin-bootstrap'
                ? 'Founder & CTO Global Admin Setup'
                : mode === 'invite'
                  ? 'Accept Team Invite'
                  : mode === 'signup'
                    ? 'Sign Up · Create Account'
                    : 'Login to Account'}
            </h1>
          </div>
        </div>

        <div className="iam-auth-tabs" role="tablist">
          {!hasAdmin && (
            <button
              type="button"
              className={`iam-auth-tab ${mode === 'admin-bootstrap' ? 'is-active' : ''}`}
              onClick={() => { setMode('admin-bootstrap'); setError(null); }}
            >
              <ShieldCheck size={12} style={{ display: 'inline', marginRight: 4 }} /> Founder &amp; CTO
            </button>
          )}
          <button
            type="button"
            className={`iam-auth-tab ${mode === 'login' ? 'is-active' : ''}`}
            onClick={() => { setMode('login'); setError(null); }}
          >
            <KeyRound size={12} style={{ display: 'inline', marginRight: 5 }} /> Login
          </button>
          <button
            type="button"
            className={`iam-auth-tab ${mode === 'signup' ? 'is-active' : ''}`}
            onClick={() => { setMode('signup'); setError(null); }}
          >
            <UserPlus size={12} style={{ display: 'inline', marginRight: 5 }} /> Sign Up
          </button>
          <button
            type="button"
            className={`iam-auth-tab ${mode === 'invite' ? 'is-active' : ''}`}
            onClick={() => { setMode('invite'); setError(null); }}
          >
            <MailCheck size={12} style={{ display: 'inline', marginRight: 5 }} /> Invite
          </button>
        </div>

        <button
          type="button"
          onClick={() => void handleGoogleSso()}
          disabled={submitting}
          className="unified-pill-btn"
          style={{
            justifyContent: 'center',
            gap: 10,
            padding: '10px 14px',
            background: 'linear-gradient(145deg, rgba(var(--demo-accent-rgb), 0.14), var(--demo-panel-raised, var(--demo-panel)))',
            color: 'var(--demo-text)',
            border: '1px solid rgba(var(--demo-accent-rgb), 0.36)',
            fontWeight: 700,
            borderRadius: 10,
            marginBottom: 4,
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"/>
            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"/>
            <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"/>
            <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"/>
          </svg>
          <span>Continue with Google SSO</span>
        </button>

        {!hasAdmin && mode === 'admin-bootstrap' && (
          <div
            style={{
              padding: '9px 11px',
              borderRadius: 10,
              background: 'rgba(16, 185, 129, 0.12)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              fontSize: 11,
              color: '#a7f3d0',
            }}
          >
            <ShieldCheck size={13} style={{ display: 'inline', marginRight: 5 }} />
            First-time Admin setup: enter the one-time <b>Admin Setup Key</b> from your server console / <code>iam_bootstrap.key</code>.
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {mode === 'invite' && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: 'var(--noc-muted)' }}>
              Invite Token
              <input
                className="ui-input"
                type="text"
                placeholder="Paste invite token from Founder / Admin"
                value={inviteToken}
                onChange={e => setInviteToken(e.target.value)}
                required
              />
            </label>
          )}
          {(mode === 'signup' || mode === 'invite' || mode === 'admin-bootstrap') && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: 'var(--noc-muted)' }}>
              Full Name
              <input
                className="ui-input"
                type="text"
                placeholder="e.g. Awanish Tripathi"
                value={displayName}
                onChange={e => setDisplayName(e.target.value)}
                required
              />
            </label>
          )}

          {mode === 'login' ? (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: 'var(--noc-muted)' }}>
              Email, Phone Number, or Username
              <input
                className="ui-input"
                type="text"
                autoComplete="username"
                placeholder="name@example.com, +919999900000, or demo"
                value={identifier}
                onChange={e => setIdentifier(e.target.value)}
                required
              />
            </label>
          ) : (
            <>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: 'var(--noc-muted)' }}>
                Email Address {mode === 'signup' ? '(Email, Username, or Phone)' : ''}
                <input
                  className="ui-input"
                  type="email"
                  placeholder="name@example.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required={mode === 'admin-bootstrap'}
                />
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: 'var(--noc-muted)' }}>
                  Username (optional)
                  <input
                    className="ui-input"
                    type="text"
                    placeholder="miner_ops"
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: 'var(--noc-muted)' }}>
                  Phone Number (optional)
                  <input
                    className="ui-input"
                    type="tel"
                    placeholder="+919876543210"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                  />
                </label>
              </div>
            </>
          )}

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: 'var(--noc-muted)' }}>
            Password (min 8 chars)
            <PasswordInput
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              placeholder="••••••••"
              minLength={8}
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
            />
          </label>

          {mode === 'admin-bootstrap' && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: 'var(--noc-muted)' }}>
              Admin Setup Key
              <PasswordInput
                placeholder="Paste bootstrap key from terminal"
                value={setupKey}
                onChange={e => setSetupKey(e.target.value)}
                required
              />
            </label>
          )}

          {error && <div className="live-error-box">{error}</div>}

          <button
            type="submit"
            disabled={submitting}
            className="unified-pill-btn is-primary"
            style={{ justifyContent: 'center', padding: '10px 14px', fontSize: 12 }}
          >
              {submitting
              ? 'Authenticating...'
              : mode === 'admin-bootstrap'
                ? 'Initialize Global Admin (Founder & CTO)'
                : mode === 'invite'
                  ? 'Accept Invite & Launch Account'
                  : mode === 'signup'
                    ? 'Sign Up (Viewer Account)'
                    : 'Login to Account'}
          </button>
        </form>

        {mode === 'login' && demoEnabled && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 12,
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', color: '#93c5fd' }}>
                <Sparkles size={11} style={{ display: 'inline', marginRight: 4 }} />
                PRE-CONFIGURED DEMO VIEWER
              </span>
              <span style={{ fontSize: 10, color: 'var(--noc-muted)' }}>Read-Only Sandbox</span>
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--noc-muted)', lineHeight: 1.45 }}>
              Username: <code style={{ color: '#e2e8f0' }}>demo</code> · Phone:{' '}
              <code style={{ color: '#e2e8f0' }}>+919999900000</code> · Pass:{' '}
              <code style={{ color: '#e2e8f0' }}>DemoUser123!</code>
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
              <button
                type="button"
                className="unified-pill-btn"
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => {
                  setIdentifier('demo');
                  setPassword('DemoUser123!');
                  setError(null);
                }}
              >
                Fill Demo Fields
              </button>
              <button
                type="button"
                disabled={submitting}
                className="unified-pill-btn is-primary"
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => void handleDemoQuickLogin()}
              >
                1-Click Demo Sign In
              </button>
            </div>
          </div>
        )}

        {mode === 'signup' && (
          <p style={{ margin: 0, fontSize: 10, color: 'var(--noc-muted)', lineHeight: 1.5 }}>
            {hasAdmin
              ? <>New public accounts start as <b>Viewer (Read-Only)</b>. An Admin can grant <b>Operator</b> access or disable/delete accounts from Tenant Management.</>
              : <>First complete <b>Admin Setup</b> above with your server setup key before normal users register.</>}
          </p>
        )}
      </div>
    </div>
  );
};
