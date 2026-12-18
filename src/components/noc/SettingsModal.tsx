import React, { useState } from 'react';
import {
  Bell,
  Download,
  FileText,
  Globe,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import {
  useLiveTelemetry,
  type ThemeAccent,
  type ThemeMode,
} from '../../context/LiveTelemetryContext';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo } from '../common/BrandLogo';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAccount?: () => void;
}

const THEME_MODES: { id: ThemeMode; label: string }[] = [
  { id: 'amoled', label: 'AMOLED' },
  { id: 'dim-slate', label: 'Dim Slate' },
  { id: 'frosted', label: 'Frosted' },
  { id: 'light', label: 'Light' },
];

const ACCENT_SWATCHES: { id: ThemeAccent; label: string; color: string }[] = [
  { id: 'ocean', label: 'Cyan Blue', color: '#22d3ee' },
  { id: 'mint', label: 'Emerald', color: '#10b981' },
  { id: 'amber', label: 'Copper', color: '#e08b4f' },
  { id: 'violet', label: 'Violet', color: '#a78bfa' },
  { id: 'rose', label: 'Crimson', color: '#fb7185' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose, onOpenAccount }) => {
  const { iamEnabled, iamUser } = useAuth();
  const isAndroidApp = typeof navigator !== 'undefined' && navigator.userAgent.includes('MINERIOTWebView/');
  const {
    backendConnected,
    isIosPlatform,
    liveFeed,
    themeSettings,
    setThemeMode,
    setThemeAccent,
    setGlassOpacity,
    refreshLiveBackend,
    setBackendInterval,
  } = useLiveTelemetry();

  const [priceAlerts, setPriceAlerts] = useState(() => localStorage.getItem('mineriot_prefPriceAlerts') !== '0');
  const [thermalAlerts, setThermalAlerts] = useState(() => localStorage.getItem('mineriot_prefThermalAlerts') !== '0');
  const [motionEffects, setMotionEffects] = useState(() => localStorage.getItem('mineriot_prefMotionEffects') !== '0');
  const [compactDensity, setCompactDensity] = useState(() => localStorage.getItem('mineriot_prefCompactDensity') === '1');
  const [currency, setCurrency] = useState<'USD' | 'INR'>(() => (localStorage.getItem('mineriot_currency') === 'INR' ? 'INR' : 'USD'));

  if (!isOpen) return null;

  const togglePref = (key: 'prefPriceAlerts' | 'prefThermalAlerts' | 'prefMotionEffects' | 'prefCompactDensity', current: boolean, setter: (v: boolean) => void) => {
    const next = !current;
    setter(next);
    if (key === 'prefMotionEffects') document.body.classList.toggle('ui-calm', !next);
    if (key === 'prefCompactDensity') document.body.classList.toggle('ui-compact', next);
    try { localStorage.setItem(`mineriot_${key}`, next ? '1' : '0'); } catch {}
  };

  return (
    <div className="settings-backdrop" role="dialog" aria-modal="true" aria-label="MINERIOT Settings">
      <div className="settings-sheet">
        <div className="settings-header">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BrandLogo size={24} shine />
            <Settings size={15} className="txt-accent" />
            <span>Settings</span>
          </h2>
          <button type="button" className="unified-pill-btn" onClick={onClose} aria-label="Close settings">
            <X size={13} /> Close
          </button>
        </div>

        {/* Account & Security */}
        {onOpenAccount && (
          <div className="settings-section">
            <div className="settings-section-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span><ShieldCheck size={11} style={{ display: 'inline', marginRight: 4 }} /> Account</span>
              <span>{iamEnabled && iamUser ? `${iamUser.displayName} (${(iamUser.roleLabel || iamUser.role).toUpperCase()})` : 'Guest Session'}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 10.5, color: 'var(--noc-muted)' }}>
                Manage profile credentials, SSO sign-in, connected ASIC IPs, and role permissions.
              </span>
              <button
                type="button"
                className="unified-pill-btn is-primary"
                onClick={() => {
                  onClose();
                  onOpenAccount();
                }}
              >
                <ShieldCheck size={12} /> Open Account
              </button>
            </div>
          </div>
        )}

        {/* Display & Appearance */}
        <div className="settings-section">
          <div className="settings-section-title">Display, Currency &amp; Appearance</div>
          <div className="theme-row">
            {(['USD', 'INR'] as const).map(cur => (
              <button
                key={cur}
                type="button"
                className={`swatch-chip ${currency === cur ? 'is-active' : ''}`}
                onClick={() => {
                  setCurrency(cur);
                  try { localStorage.setItem('mineriot_currency', cur); } catch {}
                }}
              >
                {cur === 'USD' ? 'USD ($)' : 'INR (₹)'}
              </button>
            ))}
          </div>
          <div className="theme-row">
            {THEME_MODES.map(mode => (
              <button
                key={mode.id}
                type="button"
                className={`swatch-chip ${themeSettings.mode === mode.id ? 'is-active' : ''}`}
                onClick={() => setThemeMode(mode.id)}
              >
                {mode.label}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`swatch-chip ${motionEffects ? 'is-active' : ''}`}
              onClick={() => togglePref('prefMotionEffects', motionEffects, setMotionEffects)}
            >
              3D &amp; Logo Animations: {motionEffects ? 'On' : 'Calm'}
            </button>
            <button
              type="button"
              className={`swatch-chip ${compactDensity ? 'is-active' : ''}`}
              onClick={() => togglePref('prefCompactDensity', compactDensity, setCompactDensity)}
            >
              Layout Density: {compactDensity ? 'Compact' : 'Comfortable'}
            </button>
          </div>
          {themeSettings.glassEnabled && (
            <label style={{ fontSize: 10, color: 'var(--noc-muted)', display: 'flex', alignItems: 'center', gap: 10 }}>
              Glass Opacity ({Math.round(themeSettings.glassOpacity * 100)}%)
              <input
                type="range"
                min="0.35"
                max="0.92"
                step="0.03"
                value={themeSettings.glassOpacity}
                onChange={e => setGlassOpacity(Number(e.target.value))}
                style={{ flex: 1 }}
              />
            </label>
          )}
          <div className="swatch-row">
            {ACCENT_SWATCHES.map(swatch => (
              <button
                key={swatch.id}
                type="button"
                className={`swatch-chip ${themeSettings.accent === swatch.id ? 'is-active' : ''}`}
                onClick={() => setThemeAccent(swatch.id)}
              >
                <span className="swatch-dot" style={{ background: swatch.color }} />
                {swatch.label}
              </button>
            ))}
          </div>
        </div>

        {/* Telemetry Cadence & Alerts */}
        <div className="settings-section">
          <div className="settings-section-title"><Globe size={11} style={{ display: 'inline', marginRight: 4 }} /> Sync Cadence &amp; Alerts</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              {[15, 30, 60, 120, 300].map(sec => (
                <button
                  key={sec}
                  type="button"
                  className={`swatch-chip ${liveFeed?.interval_seconds === sec ? 'is-active' : ''}`}
                  onClick={() => void setBackendInterval(sec)}
                >
                  {sec}s
                </button>
              ))}
            </div>
            <button type="button" className="unified-pill-btn" onClick={() => void refreshLiveBackend()}>
              <RefreshCw size={11} /> Sync Now
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <button
              type="button"
              className={`swatch-chip ${priceAlerts ? 'is-active' : ''}`}
              onClick={() => togglePref('prefPriceAlerts', priceAlerts, setPriceAlerts)}
            >
              <Bell size={11} /> Price Alerts: {priceAlerts ? 'On' : 'Off'}
            </button>
            <button
              type="button"
              className={`swatch-chip ${thermalAlerts ? 'is-active' : ''}`}
              onClick={() => togglePref('prefThermalAlerts', thermalAlerts, setThermalAlerts)}
            >
              <Bell size={11} /> Thermal Warnings: {thermalAlerts ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        {/* Companion App & Docs */}
        <div className="settings-section">
          <div className="settings-section-title">Mobile &amp; Platform</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            {!isAndroidApp && !isIosPlatform && backendConnected && (
              <a className="unified-pill-btn is-primary" href="/apk" style={{ textDecoration: 'none' }}>
                <Download size={11} /> Android Companion App
              </a>
            )}
            {backendConnected && (
              <a className="unified-pill-btn" href="/readme" style={{ textDecoration: 'none' }}>
                <FileText size={11} /> Documentation
              </a>
            )}
            {isIosPlatform && (
              <span style={{ fontSize: 10, color: 'var(--noc-muted)' }}>
                <Smartphone size={11} style={{ display: 'inline', marginRight: 4 }} />
                Install via Safari → Share → Add to Home Screen for full-screen AMOLED mode.
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
