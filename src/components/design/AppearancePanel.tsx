import React from 'react';
import { Circle, Layers, Moon, Sun, X } from 'lucide-react';
import type { ThemeAccent, ThemeMode } from '../../context/LiveTelemetryContext';

const themeOptions: { id: ThemeMode; label: string; icon: typeof Moon }[] = [
  { id: 'dim-slate', label: 'Dim Slate', icon: Moon },
  { id: 'amoled', label: 'AMOLED', icon: Circle },
  { id: 'frosted', label: 'Frosted grey', icon: Layers },
  { id: 'light', label: 'Light', icon: Sun },
];

const accentOptions: { id: ThemeAccent; label: string }[] = [
  { id: 'mint', label: 'Mineriot mint' },
  { id: 'ocean', label: 'Electric blue' },
  { id: 'violet', label: 'Circuit violet' },
  { id: 'amber', label: 'Citrus gold' },
  { id: 'rose', label: 'Signal rose' },
];

interface AppearancePanelProps {
  theme: ThemeMode;
  accent: ThemeAccent;
  glassEnabled: boolean;
  onThemeChange: (mode: ThemeMode) => void;
  onAccentChange: (accent: ThemeAccent) => void;
  onGlassChange: (enabled: boolean) => void;
  onClose: () => void;
}

export const AppearancePanel: React.FC<AppearancePanelProps> = ({
  theme,
  accent,
  glassEnabled,
  onThemeChange,
  onAccentChange,
  onGlassChange,
  onClose,
}) => (
  <section id="demo-appearance-panel" className="demo-appearance-panel" aria-label="Appearance settings">
    <header className="demo-appearance-heading">
      <div>
        <p className="demo-eyebrow">THEME STUDIO</p>
        <h2>Appearance</h2>
      </div>
      <button type="button" className="demo-icon-button" aria-label="Close appearance settings" onClick={onClose}>
        <X size={16} />
      </button>
    </header>

    <div className="demo-appearance-section">
      <span className="demo-appearance-label">Mode</span>
      <div className="demo-mode-options" role="group" aria-label="Color mode">
        {themeOptions.map(option => {
          const Icon = option.icon;
          return (
            <button
              type="button"
              key={option.id}
              aria-pressed={theme === option.id}
              className={theme === option.id ? 'is-selected' : ''}
              onClick={() => onThemeChange(option.id)}
            >
              <Icon size={14} /> {option.label}
            </button>
          );
        })}
      </div>
    </div>

    <div className="demo-appearance-section">
      <span className="demo-appearance-label">Accent color</span>
      <div className="demo-accent-options" role="group" aria-label="Accent color">
        {accentOptions.map(option => (
          <button
            type="button"
            key={option.id}
            className={`demo-accent-option is-${option.id} ${accent === option.id ? 'is-selected' : ''}`}
            aria-label={option.label}
            aria-pressed={accent === option.id}
            onClick={() => onAccentChange(option.id)}
          >
            <i />
            <span>{option.label}</span>
          </button>
        ))}
      </div>
    </div>

    <button type="button" className="demo-glass-option" aria-pressed={glassEnabled} onClick={() => onGlassChange(!glassEnabled)}>
      <span>
        <strong>Frosted glass</strong>
        <small>Tinted, softly blurred surfaces</small>
      </span>
      <span className={`demo-switch ${glassEnabled ? 'is-on' : ''}`} aria-hidden="true"><i /></span>
    </button>
  </section>
);
