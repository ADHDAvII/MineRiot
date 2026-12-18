import React, { useState } from 'react';
import { ArrowLeft, KeyRound, ShieldCheck, Sparkles, UserPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BrandBanner, BrandLogo } from '../common/BrandLogo';
import { PasswordInput } from '../common/PasswordInput';

interface IamAuthScreenProps {
  onClose?: () => void;
}

export const IamAuthScreen: React.FC<IamAuthScreenProps> = ({ onClose }) => {
  const { hasAdmin, demoEnabled, isFirebaseConfigured, signInWithGoogle, loginIam, registerAdmin, registerUser } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup' | 'admin-bootstrap'>(
    hasAdmin ? 'login' : 'admin-bootstrap',
  );
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [setupKey, setSetupKey] = useState('');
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
            <div className="noc-kicker">MINERIOT · BLOCKCHAIN · DATA · AUTOMATION</div>
            <h1 style={{ margin: '2px 0 0', fontSize: 18, fontWeight: 700, color: '#ffffff' }}>
              {mode === 'admin-bootstrap'
                ? 'Initialize Primary Admin'
                : mode === 'signup'
                  ? 'Sign Up · Create Account'
                  : 'Sign In to MINERIOT'}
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
              <ShieldCheck size={12} style={{ display: 'inline', marginRight: 4 }} /> Admin Setup
            </button>
          )}
          <button
            type="button"
            className={`iam-auth-tab ${mode === 'login' ? 'is-active' : ''}`}
            onClick={() => { setMode('login'); setError(null); }}
          >
            <KeyRound size={12} style={{ display: 'inline', marginRight: 5 }} /> Sign In
          </button>
          <button
            type="button"
            className={`iam-auth-tab ${mode === 'signup' ? 'is-active' : ''}`}
            onClick={() => { setMode('signup'); setError(null); }}
          >
            <UserPlus size={12} style={{ display: 'inline', marginRight: 5 }} /> Sign Up
          </button>
        </div>

        <button
          type="button"
          onClick={() => void handleGoogleSso()}
          disabled={submitting}
          className="unified-pill-btn"
          style={{
            justifyContent: 'center',
            padding: '10px 14px',
            background: '#ffffff',
            color: '#0f172a',
            fontWeight: 700,
            borderRadius: 10,
            marginBottom: 4,
          }}
        >
          <span>G &nbsp; Continue with Google SSO</span>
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
          {(mode === 'signup' || mode === 'admin-bootstrap') && (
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
                ? 'Create Admin Account & Launch'
                : mode === 'signup'
                  ? 'Create User Account (Viewer)'
                  : 'Sign In to MINERIOT'}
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
