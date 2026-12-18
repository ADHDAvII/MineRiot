import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  Cpu,
  Gauge,
  LayoutDashboard,
  Menu,
  Network,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { BrandMark } from '../common/BrandLogo';
import type { ThemeAccent, ThemeMode } from '../../context/LiveTelemetryContext';
import { AppearancePanel } from './AppearancePanel';
import './design-demo.css';

type DemoPageId =
  | 'overview'
  | 'devices'
  | 'telemetry'
  | 'pools'
  | 'energy'
  | 'economics'
  | 'reports'
  | 'incidents'
  | 'audit';

interface DemoPage {
  id: DemoPageId;
  label: string;
  icon: LucideIcon;
}

interface DemoGroup {
  id: string;
  label: string;
  pages: DemoPage[];
}

const navigation: DemoGroup[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    pages: [{ id: 'overview', label: 'Overview', icon: LayoutDashboard }],
  },
  {
    id: 'fleet',
    label: 'Fleet operations',
    pages: [
      { id: 'devices', label: 'Devices', icon: Cpu },
      { id: 'telemetry', label: 'Live telemetry', icon: Activity },
      { id: 'pools', label: 'Pools & stratum', icon: Network },
    ],
  },
  {
    id: 'performance',
    label: 'Performance',
    pages: [
      { id: 'energy', label: 'Energy', icon: Zap },
      { id: 'economics', label: 'Economics', icon: CircleDollarSign },
      { id: 'reports', label: 'Reports', icon: BarChart3 },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    pages: [
      { id: 'incidents', label: 'Incidents', icon: AlertTriangle },
      { id: 'audit', label: 'Audit log', icon: ShieldCheck },
    ],
  },
];

const pageById = new Map(navigation.flatMap(group => group.pages.map(page => [page.id, page] as const)));

const series = {
  hashrate: {
    label: 'Fleet hashrate',
    value: '8.42 kSol/s',
    change: '+6.4%',
    unit: 'kSol/s',
    data: [6.9, 7.1, 6.8, 7.4, 7.2, 7.8, 7.6, 8.1, 7.9, 8.3, 8.0, 8.4, 8.2, 8.7, 8.5, 8.42],
    labels: ['6.0', '7.0', '8.0', '9.0'],
  },
  power: {
    label: 'Power draw',
    value: '18.6 kW',
    change: '-2.1%',
    unit: 'kW',
    data: [19.8, 19.3, 19.5, 19.1, 19.4, 18.9, 19.1, 18.7, 18.9, 18.5, 18.8, 18.4, 18.7, 18.5, 18.4, 18.6],
    labels: ['17', '18', '19', '20'],
  },
};

const deviceRows = [
  { name: 'Z15 Pro · North rack', model: 'Bitmain Antminer Z15 Pro', hashrate: '1.42 kSol/s', state: 'Nominal', tone: 'good' },
  { name: 'Z15 Pro · East rack', model: 'Bitmain Antminer Z15 Pro', hashrate: '1.39 kSol/s', state: 'Nominal', tone: 'good' },
  { name: 'Z15 · West rack', model: 'Bitmain Antminer Z15', hashrate: '1.21 kSol/s', state: 'Attention', tone: 'warn' },
];

function CircuitCoreLogo() {
  return <BrandMark />;
}

function CircuitWatermark() {
  return (
    <svg className="demo-circuit-watermark" viewBox="0 0 640 480" fill="none" aria-hidden="true" focusable="false">
      <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path d="M244 172h-88v-50H92V82H38M396 172h90v-58h70V74h42M244 308h-92v60H88v46H36M396 308h80v54h90v48h40" strokeWidth="2" />
        <path d="M320 122V68h56V34h64M320 358v48h-60v34h-62M188 240h-72v42H54m398-42h74v-44h58" strokeWidth="1.6" />
        <rect x="244" y="156" width="152" height="168" rx="26" strokeWidth="2" />
        <rect x="278" y="193" width="84" height="92" rx="18" strokeWidth="1.7" />
        <path d="M320 193v-32m0 124v-32m-42-14h-32m116 0h34" strokeWidth="1.7" />
      </g>
      <g fill="currentColor">
        <circle cx="38" cy="82" r="4" /><circle cx="598" cy="74" r="4" />
        <circle cx="36" cy="414" r="4" /><circle cx="606" cy="410" r="4" />
        <circle cx="440" cy="34" r="4" /><circle cx="198" cy="440" r="4" />
        <circle cx="54" cy="282" r="4" /><circle cx="586" cy="194" r="4" />
      </g>
    </svg>
  );
}

function getPath(data: number[], width: number, height: number, padding: number) {
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const points = data.map((value, index) => {
    const x = padding + (index / (data.length - 1)) * (width - padding * 2);
    const y = padding + (1 - (value - min) / range) * (height - padding * 2);
    return [x, y] as const;
  });
  const line = points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const lastPoint = points[points.length - 1];
  const area = `${line} L ${lastPoint?.[0].toFixed(1)} ${height - padding} L ${padding} ${height - padding} Z`;
  return { line, area, lastY: lastPoint?.[1] ?? height / 2 };
}

export const DesignDemo: React.FC = () => {
  const [activePage, setActivePage] = useState<DemoPageId>('overview');
  const [expandedGroups, setExpandedGroups] = useState<string[]>(['fleet', 'performance', 'operations']);
  const [activeSeries, setActiveSeries] = useState<keyof typeof series>('hashrate');
  const [period, setPeriod] = useState('24h');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<ThemeMode>('dim-slate');
  const [accent, setAccent] = useState<ThemeAccent>('mint');
  const [glassMode, setGlassMode] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);

  const activePageInfo = pageById.get(activePage) ?? navigation[0].pages[0];
  const chart = series[activeSeries];
  const chartPath = useMemo(() => getPath(chart.data, 760, 250, 22), [chart.data]);

  const toggleGroup = (groupId: string) => {
    setExpandedGroups(current => current.includes(groupId)
      ? current.filter(id => id !== groupId)
      : [...current, groupId]);
  };

  const choosePage = (pageId: DemoPageId) => {
    setActivePage(pageId);
    setMobileMenuOpen(false);
  };

  const chooseTheme = (mode: ThemeMode) => {
    setThemeMode(mode);
    if (mode === 'amoled') setGlassMode(false);
    else if (mode === 'frosted') setGlassMode(true);
  };

  const sidebar = (
    <aside id="demo-sidebar" className={`demo-sidebar ${sidebarCollapsed ? 'is-collapsed' : ''} ${mobileMenuOpen ? 'is-mobile-open' : ''}`}>
      <div className="demo-brand">
        <div className="demo-brand-mark"><CircuitCoreLogo /></div>
        {!sidebarCollapsed && (
          <div className="demo-brand-copy">
            <strong>MINERIOT</strong>
            <span>OPERATIONS</span>
          </div>
        )}
        <button
          type="button"
          className="demo-icon-button demo-sidebar-close"
          aria-label="Close navigation"
          onClick={() => setMobileMenuOpen(false)}
        >
          <X size={17} />
        </button>
      </div>

      <div className="demo-workspace-switcher">
        <div className="demo-workspace-avatar">N</div>
        {!sidebarCollapsed && (
          <>
            <div className="demo-workspace-copy">
              <span>Workspace</span>
              <strong>Northstar Mining</strong>
            </div>
            <ChevronDown size={15} />
          </>
        )}
      </div>

      <nav className="demo-tree" aria-label="Demo navigation">
        {navigation.map(group => {
          const expandable = group.pages.length > 1;
          const isExpanded = expandedGroups.includes(group.id);
          const activeInGroup = group.pages.some(page => page.id === activePage);
          return (
            <section className="demo-nav-group" key={group.id}>
              {!sidebarCollapsed && (
                <button
                  type="button"
                  className={`demo-nav-group-title ${activeInGroup ? 'has-active' : ''}`}
                  aria-expanded={expandable ? isExpanded : undefined}
                  onClick={() => expandable ? toggleGroup(group.id) : choosePage(group.pages[0].id)}
                >
                  <span>{group.label}</span>
                  {expandable && (isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />)}
                </button>
              )}
              {(!expandable || isExpanded || sidebarCollapsed) && group.pages.map(page => {
                const Icon = page.icon;
                return (
                  <button
                    type="button"
                    key={page.id}
                    className={`demo-nav-item ${activePage === page.id ? 'is-active' : ''}`}
                    aria-current={activePage === page.id ? 'page' : undefined}
                    title={sidebarCollapsed ? page.label : undefined}
                    onClick={() => choosePage(page.id)}
                  >
                    <Icon size={17} strokeWidth={1.7} />
                    {!sidebarCollapsed && <span>{page.label}</span>}
                    {!sidebarCollapsed && page.id === 'incidents' && <b className="demo-nav-count">2</b>}
                  </button>
                );
              })}
            </section>
          );
        })}
      </nav>

      <div className="demo-sidebar-footer">
        <div className="demo-system-status"><i /><span>Systems operational</span></div>
        <button
          type="button"
          className="demo-nav-item"
          title="Appearance settings"
          aria-label="Appearance settings"
          aria-expanded={appearanceOpen}
          aria-controls="demo-appearance-panel"
          onClick={() => {
            setAppearanceOpen(true);
            setMobileMenuOpen(false);
          }}
        >
          <Settings size={17} strokeWidth={1.7} />
          {!sidebarCollapsed && <span>Appearance</span>}
        </button>
        {!sidebarCollapsed && <span className="demo-version">MINERIOT · PREVIEW</span>}
      </div>
    </aside>
  );

  return (
    <div className="design-demo" data-theme={themeMode} data-accent={accent} data-glass={glassMode}>
      {mobileMenuOpen && <button type="button" className="demo-mobile-scrim" aria-label="Close navigation" onClick={() => setMobileMenuOpen(false)} />}
      {sidebar}
      <CircuitWatermark />
      <div className={`demo-main ${sidebarCollapsed ? 'is-wide' : ''}`}>
        <header className="demo-topbar">
          <div className="demo-topbar-start">
            <button
              type="button"
              className="demo-icon-button demo-menu-toggle"
              aria-label="Toggle navigation"
              aria-controls="demo-sidebar"
              onClick={() => {
                if (window.matchMedia('(max-width: 760px)').matches) setMobileMenuOpen(true);
                else setSidebarCollapsed(value => !value);
              }}
            >
              <Menu size={19} />
            </button>
            <div className="demo-breadcrumb"><span>Workspace</span><ChevronRight size={13} /><strong>{activePageInfo.label}</strong></div>
          </div>
          <div className="demo-topbar-actions">
            <span className="demo-preview-badge"><Sparkles size={13} /> Concept preview · sample data</span>
            <button type="button" className="demo-search-button"><Search size={16} /><span>Search</span><kbd>⌘ K</kbd></button>
            <button type="button" className="demo-icon-button demo-notification" aria-label="Notifications">
              <Activity size={17} /><i />
            </button>
            <div className="demo-user-avatar" aria-label="Demo operator">O</div>
          </div>
        </header>

        <main className="demo-content">
          <div className="demo-page-heading">
            <div>
              <p className="demo-eyebrow">MINERIOT / OPERATIONS</p>
              <h1>{activePage === 'overview' ? 'Operations overview' : activePageInfo.label}</h1>
              <p className="demo-page-subtitle">
                {activePage === 'overview'
                  ? 'A calm, clear view of fleet performance and site health.'
                  : `A focused workspace for ${activePageInfo.label.toLowerCase()} and fleet operations.`}
              </p>
            </div>
            <div className="demo-heading-actions">
              <span className="demo-live-label"><i /> Live system</span>
              <button type="button" className="demo-secondary-button"><Clock3 size={15} /> Last 24 hours <ChevronDown size={14} /></button>
            </div>
          </div>

          <div className="demo-kpi-grid">
            <article className="demo-kpi-card">
              <div className="demo-kpi-label"><span>Fleet hashrate</span><Activity size={16} /></div>
              <div className="demo-kpi-reading"><strong>8.42</strong><span>kSol/s</span></div>
              <div className="demo-kpi-foot"><span className="demo-positive"><ArrowUpRight size={13} /> 6.4%</span><span>vs. previous period</span></div>
              <svg className="demo-kpi-sparkline" viewBox="0 0 100 28" aria-hidden="true">
                <path d="M1 22 C13 19 14 21 24 16 S37 17 45 12 S59 16 67 9 S81 12 99 3" />
              </svg>
            </article>
            <article className="demo-kpi-card">
              <div className="demo-kpi-label"><span>Power draw</span><Zap size={16} /></div>
              <div className="demo-kpi-reading"><strong>18.6</strong><span>kW</span></div>
              <div className="demo-kpi-foot"><span className="demo-positive"><ArrowDownRight size={13} /> 2.1%</span><span>vs. previous period</span></div>
              <svg className="demo-kpi-sparkline is-blue" viewBox="0 0 100 28" aria-hidden="true">
                <path d="M1 5 C12 9 15 7 24 11 S39 8 47 14 S61 10 69 17 S83 12 99 23" />
              </svg>
            </article>
            <article className="demo-kpi-card">
              <div className="demo-kpi-label"><span>Fleet availability</span><Gauge size={16} /></div>
              <div className="demo-kpi-reading"><strong>98.4</strong><span>%</span></div>
              <div className="demo-kpi-foot"><span className="demo-neutral">Stable</span><span>over the last 24 hours</span></div>
              <div className="demo-kpi-progress"><span /></div>
            </article>
          </div>

          <div className="demo-primary-grid">
            <section className="demo-panel demo-chart-panel">
              <div className="demo-panel-heading">
                <div>
                  <p className="demo-eyebrow">PERFORMANCE TREND</p>
                  <div className="demo-chart-title-row">
                    <h2>{chart.label}</h2>
                    <span className="demo-chart-value">{chart.value}</span>
                    <span className="demo-positive demo-chart-change">
                      {activeSeries === 'hashrate' ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
                      {chart.change.replace('-', '')}
                    </span>
                  </div>
                </div>
                <div className="demo-chart-controls">
                  <div className="demo-segmented" role="tablist" aria-label="Chart metric">
                    <button type="button" role="tab" aria-selected={activeSeries === 'hashrate'} className={activeSeries === 'hashrate' ? 'is-selected' : ''} onClick={() => setActiveSeries('hashrate')}>Hashrate</button>
                    <button type="button" role="tab" aria-selected={activeSeries === 'power'} className={activeSeries === 'power' ? 'is-selected' : ''} onClick={() => setActiveSeries('power')}>Power</button>
                  </div>
                  <div className="demo-periods" aria-label="Chart period">
                    {['1h', '24h', '7d'].map(value => (
                      <button type="button" key={value} className={period === value ? 'is-selected' : ''} aria-pressed={period === value} onClick={() => setPeriod(value)}>{value}</button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="demo-chart-wrap">
                <div className="demo-chart-y-labels" aria-hidden="true">
                  {chart.labels.slice().reverse().map(label => <span key={label}>{label}</span>)}
                </div>
                <svg className="demo-line-chart" viewBox="0 0 760 250" role="img" aria-label={`${chart.label} trend over the last ${period}`}>
                  <defs>
                    <linearGradient id="demo-chart-fill" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="var(--demo-accent)" stopOpacity=".23" />
                      <stop offset="100%" stopColor="var(--demo-accent)" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {[22, 90, 158, 226].map(y => <line key={y} x1="22" x2="738" y1={y} y2={y} className="demo-chart-gridline" />)}
                  <path d={chartPath.area} fill="url(#demo-chart-fill)" />
                  <path d={chartPath.line} className={`demo-chart-line ${activeSeries === 'power' ? 'is-blue' : ''}`} />
                  <circle cx="738" cy={chartPath.lastY} r="4" className="demo-chart-endpoint" />
                </svg>
              </div>
              <div className="demo-chart-x-labels"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>Now</span></div>
              <div className="demo-chart-note"><span><i /> {chart.unit} · aggregated across connected devices</span><span>Refreshed moments ago</span></div>
            </section>

            <section className="demo-panel demo-health-panel">
              <div className="demo-panel-heading">
                <div>
                  <p className="demo-eyebrow">FLEET HEALTH</p>
                  <h2>Device status</h2>
                </div>
                <button type="button" className="demo-link-button" onClick={() => choosePage('devices')}>View fleet <ChevronRight size={14} /></button>
              </div>
              <div className="demo-health-summary">
                <div className="demo-health-ring" role="img" aria-label="24 of 27 demo devices online">
                  <div><strong>24</strong><span>of 27 online</span></div>
                </div>
                <div className="demo-health-legend">
                  <div><i className="is-online" /><span>Online</span><strong>24</strong></div>
                  <div><i className="is-warning" /><span>Attention</span><strong>2</strong></div>
                  <div><i className="is-offline" /><span>Offline</span><strong>1</strong></div>
                </div>
              </div>
              <div className="demo-health-divider" />
              <div className="demo-device-list-heading"><span>Needs attention</span><span>Updated just now</span></div>
              <div className="demo-device-alert">
                <span className="demo-device-icon"><Cpu size={15} /></span>
                <div><strong>Z15 · West rack</strong><span>Temperature above preferred range</span></div>
                <span className="demo-alert-dot" />
              </div>
              <div className="demo-device-alert">
                <span className="demo-device-icon"><Radio size={15} /></span>
                <div><strong>Pool connection</strong><span>Elevated latency detected</span></div>
                <span className="demo-alert-dot is-blue" />
              </div>
            </section>
          </div>

          <div className="demo-secondary-grid">
            <section className="demo-panel demo-table-panel">
              <div className="demo-panel-heading">
                <div>
                  <p className="demo-eyebrow">FLEET SNAPSHOT</p>
                  <h2>Devices in focus</h2>
                </div>
                <button type="button" className="demo-link-button" onClick={() => choosePage('devices')}>All devices <ChevronRight size={14} /></button>
              </div>
              <div className="demo-device-table">
                <div className="demo-table-row demo-table-head"><span>Device</span><span>Hashrate</span><span>Status</span></div>
                {deviceRows.map(device => (
                  <div className="demo-table-row" key={device.name}>
                    <div className="demo-table-device"><span className="demo-table-device-icon"><Cpu size={15} /></span><span><strong>{device.name}</strong><small>{device.model}</small></span></div>
                    <span className="demo-table-hashrate">{device.hashrate}</span>
                    <span className={`demo-state-pill ${device.tone}`}><i />{device.state}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="demo-panel demo-activity-panel">
              <div className="demo-panel-heading">
                <div>
                  <p className="demo-eyebrow">RECENT ACTIVITY</p>
                  <h2>Latest updates</h2>
                </div>
                <button type="button" className="demo-icon-button" aria-label="Activity options"><ChevronDown size={16} /></button>
              </div>
              <div className="demo-activity-list">
                <div className="demo-activity-item"><span className="demo-activity-icon is-green"><Activity size={15} /></span><div><strong>Hashrate stabilized</strong><span>Fleet performance returned to target</span><small>4 minutes ago</small></div></div>
                <div className="demo-activity-item"><span className="demo-activity-icon is-amber"><AlertTriangle size={15} /></span><div><strong>Temperature warning</strong><span>Z15 · West rack needs a check</span><small>18 minutes ago</small></div></div>
                <div className="demo-activity-item"><span className="demo-activity-icon is-blue"><Wallet size={15} /></span><div><strong>Reward received</strong><span>Daily payout recorded</span><small>1 hour ago</small></div></div>
              </div>
            </section>
          </div>

          <footer className="demo-content-footer">
            <span><i /> Demo environment · illustrative values only</span>
            <button type="button" onClick={() => { window.location.href = window.location.pathname; }}>Return to MINERIOT</button>
          </footer>
        </main>
        {appearanceOpen && (
          <AppearancePanel
            theme={themeMode}
            accent={accent}
            glassEnabled={glassMode}
            onThemeChange={chooseTheme}
            onAccentChange={setAccent}
            onGlassChange={setGlassMode}
            onClose={() => setAppearanceOpen(false)}
          />
        )}
      </div>
    </div>
  );
};
