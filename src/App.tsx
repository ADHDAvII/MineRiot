import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BellOff,
  BellRing,
  Calculator,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleDollarSign,
  Command,
  Cpu,
  CreditCard,
  FileText,
  Globe,
  Info,
  LayoutDashboard,
  Lock,
  Menu,
  Network,
  Radio,
  RefreshCw,
  Search,
  Server,
  Settings,
  ShieldCheck,
  UserRound,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { AlertsView } from './components/alerts/AlertsView';
import { AboutView } from './components/about/AboutView';
import { AccountManagementView } from './components/account/AccountManagementView';
import { AuthModal } from './components/auth/AuthModal';
import { IamAuthScreen } from './components/auth/IamAuthScreen';
import { BillingView } from './components/billing/BillingView';
import { CommandPalette, CommandPaletteItem } from './components/common/CommandPalette';
import { DashboardView } from './components/dashboard/DashboardView';
import { DesignDemo } from './components/design/DesignDemo';
import { ExpensesView } from './components/expenses/ExpensesView';
import { MinersView } from './components/miners/MinersView';
import { NetworkView } from './components/network/NetworkView';
import { SettingsModal } from './components/noc/SettingsModal';
import { PoolView } from './components/pool/PoolView';
import { ProfitabilityView } from './components/profitability/ProfitabilityView';
import { ReportsView } from './components/reports/ReportsView';
import { RewardsView } from './components/rewards/RewardsView';
import { SystemView } from './components/system/SystemView';
import { LiveFeedView } from './components/telemetry/LiveFeedView';
import { TelemetryView } from './components/telemetry/TelemetryView';
import { WalletView } from './components/wallet/WalletView';
import { BrandMark } from './components/common/BrandLogo';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LiveTelemetryProvider, useLiveTelemetry } from './context/LiveTelemetryContext';
import { MiningProvider } from './context/MiningContext';
import { MineriotProvider, useMineriot } from './context/MineriotContext';

type TabType =
  | 'dashboard' | 'live' | 'miners' | 'account' | 'billing' | 'pool' | 'telemetry' | 'rewards' | 'wallet'
  | 'expenses' | 'profitability' | 'alerts' | 'network' | 'reports' | 'system' | 'about';

const PUBLIC_TABS = new Set<TabType>(['live', 'billing', 'about']);
const TAB_IDS = new Set<TabType>([
  'dashboard', 'live', 'miners', 'account', 'billing', 'pool', 'telemetry', 'rewards', 'wallet',
  'expenses', 'profitability', 'alerts', 'network', 'reports', 'system', 'about',
]);

interface NavigationPage {
  id: TabType;
  label: string;
  icon: React.ReactNode;
}

interface NavigationGroup {
  id: string;
  label: string;
  pages: NavigationPage[];
}

const NAVIGATION_GROUPS: NavigationGroup[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    pages: [
      { id: 'dashboard', label: 'Overview', icon: <LayoutDashboard size={17} strokeWidth={1.7} /> },
      { id: 'live', label: 'Live feed', icon: <Globe size={17} strokeWidth={1.7} /> },
      { id: 'billing', label: 'Billing & Plans', icon: <CreditCard size={17} strokeWidth={1.7} /> },
      { id: 'account', label: 'Account & SSO', icon: <UserRound size={17} strokeWidth={1.7} /> },
    ],
  },
  {
    id: 'fleet',
    label: 'Fleet operations',
    pages: [
      { id: 'miners', label: 'Devices', icon: <Server size={17} strokeWidth={1.7} /> },
      { id: 'telemetry', label: 'Live telemetry', icon: <Activity size={17} strokeWidth={1.7} /> },
      { id: 'pool', label: 'Pools & stratum', icon: <Network size={17} strokeWidth={1.7} /> },
    ],
  },
  {
    id: 'performance',
    label: 'Performance',
    pages: [
      { id: 'rewards', label: 'Rewards', icon: <CircleDollarSign size={17} strokeWidth={1.7} /> },
      { id: 'wallet', label: 'Wallets', icon: <Wallet size={17} strokeWidth={1.7} /> },
      { id: 'expenses', label: 'Energy', icon: <Zap size={17} strokeWidth={1.7} /> },
      { id: 'profitability', label: 'Economics', icon: <Calculator size={17} strokeWidth={1.7} /> },
      { id: 'reports', label: 'Reports', icon: <BarChart3 size={17} strokeWidth={1.7} /> },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    pages: [
      { id: 'alerts', label: 'Incidents', icon: <AlertTriangle size={17} strokeWidth={1.7} /> },
      { id: 'network', label: 'Network', icon: <Radio size={17} strokeWidth={1.7} /> },
      { id: 'system', label: 'Audit log', icon: <ShieldCheck size={17} strokeWidth={1.7} /> },
    ],
  },
  {
    id: 'about',
    label: 'About',
    pages: [{ id: 'about', label: 'About Us', icon: <Info size={17} strokeWidth={1.7} /> }],
  },
];

function getTabFromLocation(): TabType | null {
  const tab = new URLSearchParams(window.location.search).get('page');
  return tab && TAB_IDS.has(tab as TabType) ? tab as TabType : null;
}

function updateTabLocation(tab: TabType, replace = false) {
  const url = new URL(window.location.href);
  url.searchParams.set('page', tab);
  window.history[replace ? 'replaceState' : 'pushState']({ ...window.history.state, tab }, '', url);
}

function CircuitCoreLogo() {
  return <BrandMark />;
}

const MainLayout: React.FC<{ isDemoMode: boolean }> = ({ isDemoMode }) => {
  const { iamEnabled, iamUser, user, userProfile } = useAuth();
  const isLockedGuest = iamEnabled && !iamUser;
  const [currentTab, setCurrentTab] = useState<TabType>(() => getTabFromLocation() ?? 'live');
  const [pendingAuthTab, setPendingAuthTab] = useState<TabType | null>(null);
  const [isIamAuthOpen, setIsIamAuthOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  const [expandedGroups, setExpandedGroups] = useState(['workspace', 'fleet', 'performance', 'operations']);
  const [alertsMuted, setAlertsMuted] = useState(true);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const navigationRef = useRef<HTMLElement>(null);
  const [navigationScroll, setNavigationScroll] = useState({ canScroll: false, atEnd: false });
  const audioSupported = typeof window !== 'undefined' && typeof window.AudioContext === 'function';
  const { incidents, miners, totalHashrateKSol, onlineMinersCount, electricityConfig } = useMineriot();
  const {
    backendConnected,
    isPollingMiners,
    pollLiveMiners,
    themeSettings,
  } = useLiveTelemetry();
  const unresolvedCount = incidents.filter(incident => !incident.resolved).length;
  const activePage = NAVIGATION_GROUPS.flatMap(group => group.pages).find(page => page.id === currentTab)
    ?? (currentTab === 'account' ? { label: 'Account & IAM' } : undefined);
  const profileName = iamUser?.displayName || userProfile?.displayName || user?.displayName || iamUser?.username || 'Guest';
  const profileEmail = iamUser?.email || userProfile?.email || user?.email || 'Not signed in';
  const profilePhotoUrl = userProfile?.photoURL || user?.photoURL || null;
  const profileInitial = profileName.trim().charAt(0).toUpperCase() || 'U';
  const profileRole = iamUser?.role || userProfile?.role;

  useEffect(() => {
    document.title = `${isIamAuthOpen ? 'Sign in' : activePage?.label ?? 'Overview'} | MINERIOT`;
  }, [activePage?.label, isIamAuthOpen]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 760px)');
    const handleViewportChange = () => {
      setIsMobileViewport(mediaQuery.matches);
      if (!mediaQuery.matches) setMobileMenuOpen(false);
    };
    handleViewportChange();
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleViewportChange);
      return () => mediaQuery.removeEventListener('change', handleViewportChange);
    }
    mediaQuery.addListener(handleViewportChange);
    return () => mediaQuery.removeListener(handleViewportChange);
  }, []);

  useEffect(() => {
    const navigation = navigationRef.current;
    if (!navigation) return;

    const updateScrollState = () => {
      const maxScroll = navigation.scrollHeight - navigation.clientHeight;
      const canScroll = maxScroll > 1;
      const atEnd = canScroll && navigation.scrollTop >= maxScroll - 2;
      setNavigationScroll(current => (
        current.canScroll === canScroll && current.atEnd === atEnd
          ? current
          : { canScroll, atEnd }
      ));
    };

    updateScrollState();
    navigation.addEventListener('scroll', updateScrollState, { passive: true });
    window.addEventListener('resize', updateScrollState);
    return () => {
      navigation.removeEventListener('scroll', updateScrollState);
      window.removeEventListener('resize', updateScrollState);
    };
  }, [expandedGroups, sidebarCollapsed, mobileMenuOpen, isMobileViewport]);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !profileMenuRef.current?.contains(event.target)) {
        setProfileMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setProfileMenuOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    if (!iamEnabled) return;
    if (iamUser) {
      setIsIamAuthOpen(false);
      if (pendingAuthTab) {
        setCurrentTab(pendingAuthTab);
        updateTabLocation(pendingAuthTab, true);
        setPendingAuthTab(null);
      }
    } else if (!PUBLIC_TABS.has(currentTab)) {
      setCurrentTab('live');
      updateTabLocation('live', true);
    }
  }, [iamEnabled, iamUser, pendingAuthTab, currentTab]);

  useEffect(() => {
    const handlePopState = () => {
      const nextTab = getTabFromLocation() ?? 'live';
      if (isLockedGuest && !PUBLIC_TABS.has(nextTab)) {
        setCurrentTab('live');
        updateTabLocation('live', true);
        return;
      }
      setCurrentTab(nextTab);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isLockedGuest]);

  useEffect(() => {
    if (!getTabFromLocation()) updateTabLocation('live', true);
  }, []);

  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandOpen(open => !open);
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  useEffect(() => {
    const reduced = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const target = e.target instanceof Element
        ? e.target.closest('.noc-panel, .live-card, .billing-plan-card, .demo-nav-item')
        : null;
      if (!(target instanceof HTMLElement)) return;
      const rect = target.getBoundingClientRect();
      target.style.setProperty('--mx', `${((e.clientX - rect.left) / Math.max(1, rect.width)) * 100}%`);
      target.style.setProperty('--my', `${((e.clientY - rect.top) / Math.max(1, rect.height)) * 100}%`);
    };

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target instanceof Element
        ? e.target.closest('button:not(:disabled), .live-card, .billing-plan-card, .spa-dock-btn')
        : null;
      if (!(target instanceof HTMLElement)) return;
      const rect = target.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height);
      const ripple = document.createElement('span');
      ripple.className = 'mr-ripple';
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
      target.appendChild(ripple);
      window.setTimeout(() => ripple.remove(), 560);
    };

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => {
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  const toggleAlertsMuted = () => {
    setAlertsMuted(value => !value);
  };

  const openAuthPromptFor = (targetTab?: TabType) => {
    if (targetTab) setPendingAuthTab(targetTab);
    setIsIamAuthOpen(true);
  };

  const handleNavigate = (nextTab: TabType) => {
    if (isLockedGuest && !PUBLIC_TABS.has(nextTab)) {
      openAuthPromptFor(nextTab);
      return;
    }
    setCurrentTab(nextTab);
    updateTabLocation(nextTab);
    setMobileMenuOpen(false);
    const group = NAVIGATION_GROUPS.find(item => item.pages.some(page => page.id === nextTab));
    if (group && group.pages.length > 1) {
      setExpandedGroups(current => current.includes(group.id) ? current : [...current, group.id]);
    }
  };

  const handleOpenAccountSettings = () => {
    if (!iamEnabled) {
      setIsAuthModalOpen(true);
      setMobileMenuOpen(false);
      return;
    }
    handleNavigate('account');
  };

  const handleOpenSettings = () => {
    setIsSettingsOpen(true);
    setMobileMenuOpen(false);
  };

  const toggleNavigation = () => {
    if (window.matchMedia('(max-width: 760px)').matches) {
      setMobileMenuOpen(value => !value);
    } else {
      setSidebarCollapsed(value => !value);
    }
  };

  const toggleGroup = (groupId: string) => {
    setExpandedGroups(current => current.includes(groupId)
      ? current.filter(id => id !== groupId)
      : [...current, groupId]);
  };

  if (isLockedGuest && isIamAuthOpen) {
    return (
      <IamAuthScreen
        onClose={() => {
          setIsIamAuthOpen(false);
          setPendingAuthTab(null);
        }}
      />
    );
  }

  return (
    <div
      className={`noc-shell design-demo production-shell ${isLockedGuest ? 'is-public-home' : ''}`}
      data-theme={themeSettings.mode === 'dim-slate' ? 'dark' : themeSettings.mode}
      data-accent={themeSettings.accent}
      data-glass={themeSettings.glassEnabled}
    >
      {mobileMenuOpen && (
        <button
          type="button"
          className="demo-mobile-scrim"
          aria-label="Close navigation"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}
      <aside
        id="main-navigation"
        className={`demo-sidebar ${sidebarCollapsed ? 'is-collapsed' : ''} ${mobileMenuOpen ? 'is-mobile-open' : ''}`}
      >
        <div className="demo-brand">
          <button
            type="button"
            className="demo-brand-home demo-brand-toggle"
            aria-label="Go to MINERIOT Live Feed Home"
            title="MINERIOT Home"
            onClick={() => {
              handleNavigate('live');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            <div className="demo-brand-mark"><CircuitCoreLogo /></div>
            {!sidebarCollapsed && (
              <div className="demo-brand-copy">
                <strong>MINERIOT</strong>
                <span>BLOCKCHAIN · DATA</span>
              </div>
            )}
          </button>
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
          <div className="demo-workspace-avatar">M</div>
          {!sidebarCollapsed && (
            <>
              <div className="demo-workspace-copy">
                <span>Workspace</span>
                <strong>Mineriot operations</strong>
              </div>
              <ChevronDown size={15} />
            </>
          )}
        </div>

        <nav ref={navigationRef} className="demo-tree" aria-label="Main navigation">
          {NAVIGATION_GROUPS.map(group => {
            const expandable = group.pages.length > 1;
            const isExpanded = expandedGroups.includes(group.id);
            const activeInGroup = group.pages.some(page => page.id === currentTab);
            return (
              <section className="demo-nav-group" key={group.id}>
                {!sidebarCollapsed && (
                  <button
                    type="button"
                    className={`demo-nav-group-title ${activeInGroup ? 'has-active' : ''}`}
                    aria-expanded={expandable ? isExpanded : undefined}
                    onClick={() => expandable ? toggleGroup(group.id) : handleNavigate(group.pages[0].id)}
                  >
                    <span>{group.label}</span>
                    {expandable && (isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />)}
                  </button>
                )}
                {(!expandable || isExpanded || sidebarCollapsed) && group.pages.map(page => {
                  const locked = isLockedGuest && !PUBLIC_TABS.has(page.id);
                  const badge = page.id === 'alerts' && !isLockedGuest ? unresolvedCount : undefined;
                  return (
                    <button
                      type="button"
                      key={page.id}
                      className={`demo-nav-item ${currentTab === page.id ? 'is-active' : ''} ${locked ? 'is-locked' : ''}`}
                      aria-current={currentTab === page.id ? 'page' : undefined}
                      title={locked ? `Sign in to unlock ${page.label}` : sidebarCollapsed ? page.label : undefined}
                      onClick={() => handleNavigate(page.id)}
                    >
                      {page.icon}
                      {!sidebarCollapsed && <span>{page.label}</span>}
                      {locked && <Lock size={13} />}
                      {!sidebarCollapsed && badge !== undefined && badge > 0 && <b className="demo-nav-count">{badge}</b>}
                    </button>
                  );
                })}
              </section>
            );
          })}
        </nav>
        {navigationScroll.canScroll && (
          <button
            type="button"
            className="demo-nav-scroll-cue"
            aria-label={navigationScroll.atEnd ? 'Scroll navigation to top' : 'Scroll navigation down'}
            onClick={() => {
              const navigation = navigationRef.current;
              if (!navigation) return;
              const distance = Math.max(navigation.clientHeight * 0.75, 120);
              navigation.scrollBy({
                top: navigationScroll.atEnd ? -distance : distance,
                behavior: 'smooth',
              });
            }}
          >
            <span className="demo-nav-scroll-cue-icon" aria-hidden="true">
              {navigationScroll.atEnd ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </span>
            {!sidebarCollapsed && (
              <span className="demo-nav-scroll-label">
                {navigationScroll.atEnd ? 'Back to top' : 'More below'}
              </span>
            )}
          </button>
        )}

        <div className="demo-sidebar-footer">
          <div className="demo-system-status">
            <i className={backendConnected ? 'is-connected' : 'is-disconnected'} />
            <span>{backendConnected ? 'Telemetry connected' : isDemoMode ? 'Local mode' : 'Backend offline'}</span>
          </div>
          <button
            type="button"
            className="demo-nav-item"
            title="Settings"
            aria-label="Settings"
            onClick={handleOpenSettings}
          >
            <Settings size={17} strokeWidth={1.7} />
            {!sidebarCollapsed && <span>Settings</span>}
          </button>
          {!sidebarCollapsed && <span className="demo-version">MINERIOT · {isDemoMode ? 'LOCAL MODE' : 'LIVE'}</span>}
        </div>
      </aside>
      <div className="demo-main">
        <div className="demo-topbar">
          <div className="demo-topbar-start">
            <button
              type="button"
              className="demo-icon-button"
              aria-label="Toggle hamburger menu"
              aria-controls="main-navigation"
              aria-expanded={window.matchMedia('(max-width: 760px)').matches ? mobileMenuOpen : !sidebarCollapsed}
              onClick={toggleNavigation}
              title="Menu"
            >
              <Menu size={18} />
            </button>
            <button
              type="button"
              className="demo-icon-button demo-menu-toggle demo-mobile-logo-toggle"
              aria-label="MINERIOT Home"
              onClick={() => handleNavigate('live')}
            >
              <CircuitCoreLogo />
            </button>
            <div className="demo-breadcrumb">
              <strong>{activePage?.label ?? 'Overview'}</strong>
            </div>
          </div>
          <div className="demo-topbar-actions">
            <button
              type="button"
              className="demo-cmdk-trigger"
              onClick={() => setIsCommandOpen(true)}
              aria-label="Open command palette"
              title="Quick jump (Ctrl+K)"
            >
              <Search size={13} />
              <span className="demo-cmdk-label">Quick jump…</span>
              <kbd className="demo-kbd">
                <Command size={10} />K
              </kbd>
            </button>
            <button
              type="button"
              className={`demo-topbar-plan-btn ${currentTab === 'billing' ? 'is-active' : ''}`}
              onClick={() => handleNavigate('billing')}
              title="Manage MINERIOT Subscription & Stripe Checkout"
            >
              <CreditCard size={13} />
              <span>Plans</span>
            </button>
            <span className="demo-preview-badge">
              <Activity size={13} />
              {backendConnected ? 'Live telemetry connected' : isDemoMode ? 'Local operations mode' : 'Telemetry offline'}
            </span>
            <div className="demo-profile-menu" ref={profileMenuRef}>
              <button
                type="button"
                className="demo-icon-button demo-profile-toggle"
                aria-label="Profile and quick actions"
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
                aria-controls="demo-profile-menu"
                title="Profile and quick actions"
                onClick={() => setProfileMenuOpen(value => !value)}
              >
                <span className="demo-profile-trigger-avatar">
                  {profilePhotoUrl
                    ? <img src={profilePhotoUrl} alt="" referrerPolicy="no-referrer" />
                    : <UserRound size={21} />}
                </span>
              </button>
              {profileMenuOpen && (
                <div id="demo-profile-menu" className="demo-profile-menu-panel" role="menu" aria-label="Profile and quick actions">
                  <div className="demo-profile-card" role="group" aria-label="User profile">
                    <span className="demo-profile-card-avatar">
                      {profilePhotoUrl
                        ? <img src={profilePhotoUrl} alt={`${profileName} profile picture`} referrerPolicy="no-referrer" />
                        : profileInitial}
                    </span>
                    <span className="demo-profile-identity">
                      <strong>{profileName}</strong>
                      <span>{profileEmail}</span>
                      {profileRole && <small>{profileRole}</small>}
                    </span>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="demo-profile-menu-item"
                    onClick={() => {
                      handleNavigate('billing');
                      setProfileMenuOpen(false);
                    }}
                  >
                    <CreditCard size={16} />
                    <span>Subscriptions &amp; Stripe Billing</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="demo-profile-menu-item"
                    onClick={() => {
                      toggleAlertsMuted();
                      setProfileMenuOpen(false);
                    }}
                    disabled={!audioSupported}
                    aria-pressed={!alertsMuted}
                  >
                    {alertsMuted ? <BellOff size={16} /> : <BellRing size={16} />}
                    <span>{alertsMuted ? 'Unmute alerts' : 'Mute alerts'}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="demo-profile-menu-item"
                    onClick={() => void pollLiveMiners()}
                    disabled={isLockedGuest || isPollingMiners || !backendConnected}
                    title={isLockedGuest ? 'Sign in to poll configured miner IPs' : undefined}
                  >
                    <RefreshCw size={16} className={isPollingMiners ? 'animate-spin' : ''} />
                    <span>{isPollingMiners ? 'Polling IPs…' : 'Poll IPs'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        <main className="noc-main demo-content spa-view-stage" key={currentTab}>
        {(!isLockedGuest && currentTab === 'dashboard') && <DashboardView onNavigateTab={tab => handleNavigate(tab as TabType)} alertsMuted={alertsMuted} />}
        {currentTab === 'live' && <LiveFeedView onRequestAuth={isLockedGuest ? () => openAuthPromptFor('dashboard') : undefined} />}
        {currentTab === 'billing' && <BillingView onRequestAuth={isLockedGuest ? () => openAuthPromptFor('billing') : undefined} />}
        {currentTab === 'about' && <AboutView />}
        {!isLockedGuest && currentTab === 'miners' && <MinersView />}
        {!isLockedGuest && currentTab === 'account' && <AccountManagementView />}
        {!isLockedGuest && currentTab === 'pool' && <PoolView />}
        {!isLockedGuest && currentTab === 'telemetry' && <TelemetryView />}
        {!isLockedGuest && currentTab === 'rewards' && <RewardsView />}
        {!isLockedGuest && currentTab === 'wallet' && <WalletView />}
        {!isLockedGuest && currentTab === 'expenses' && <ExpensesView />}
        {!isLockedGuest && currentTab === 'profitability' && <ProfitabilityView />}
        {!isLockedGuest && currentTab === 'alerts' && <AlertsView />}
        {!isLockedGuest && currentTab === 'network' && <NetworkView />}
        {!isLockedGuest && currentTab === 'reports' && <ReportsView />}
        {!isLockedGuest && currentTab === 'system' && <SystemView />}
      </main>
      <footer className="noc-footer">
        <span><i className={`noc-status-dot ${onlineMinersCount > 0 ? 'is-green' : 'is-amber'}`} /> {isLockedGuest ? 'MINERIOT PUBLIC FEED' : `MINERIOT LIVE · ${onlineMinersCount}/${miners.length} ACTIVE · ${totalHashrateKSol.toFixed(1)} kSol/s`}</span>
        <span>{isLockedGuest ? 'SIGN IN TO UNLOCK NOC OVERVIEW & PERSONAL DEVICES' : (electricityConfig.provider === 'Not configured' ? 'TARIFF NOT CONFIGURED' : `${electricityConfig.provider} · ₹${electricityConfig.tariffPerKwhInr}/kWh`)}</span>
        <span>{backendConnected ? 'LAN POLLER CONNECTED (TCP 4028 / HTTP)' : 'BACKEND OFFLINE'}</span>
      </footer>
      <nav className="spa-mobile-dock" aria-label="Mobile quick navigation">
        <button
          type="button"
          className={`spa-dock-btn ${currentTab === 'live' ? 'is-active' : ''}`}
          onClick={() => handleNavigate('live')}
        >
          <Globe size={18} />
          <span>Feed</span>
        </button>
        <button
          type="button"
          className={`spa-dock-btn ${currentTab === 'dashboard' ? 'is-active' : ''}`}
          onClick={() => handleNavigate('dashboard')}
        >
          <LayoutDashboard size={18} />
          <span>Overview</span>
        </button>
        <button
          type="button"
          className={`spa-dock-btn ${currentTab === 'miners' ? 'is-active' : ''}`}
          onClick={() => handleNavigate('miners')}
        >
          <Server size={18} />
          <span>Devices</span>
        </button>
        <button
          type="button"
          className={`spa-dock-btn ${currentTab === 'billing' ? 'is-active' : ''}`}
          onClick={() => handleNavigate('billing')}
        >
          <CreditCard size={18} />
          <span>Plans</span>
        </button>
        <button
          type="button"
          className={`spa-dock-btn ${currentTab === 'account' ? 'is-active' : ''}`}
          onClick={() => handleNavigate('account')}
        >
          <UserRound size={18} />
          <span>Account</span>
        </button>
      </nav>
      </div>
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onOpenAccount={handleOpenAccountSettings}
      />
      <CommandPalette
        isOpen={isCommandOpen}
        onClose={() => setIsCommandOpen(false)}
        items={[
          ...NAVIGATION_GROUPS.flatMap((group) =>
            group.pages.map<CommandPaletteItem>((page) => ({
              id: `nav-${page.id}`,
              label: page.label,
              description: `Open ${group.label} · ${page.label}`,
              category: 'Navigation',
              badge: isLockedGuest && !PUBLIC_TABS.has(page.id) ? 'Sign in' : undefined,
              icon: page.icon,
              onSelect: () => handleNavigate(page.id),
            })),
          ),
          {
            id: 'act-settings',
            label: 'Workspace Preferences & Theme',
            description: 'Switch AMOLED/Dim/Light theme, accents, and add LAN IPs',
            category: 'Action',
            icon: <Settings size={15} />,
            onSelect: handleOpenSettings,
          },
          {
            id: 'act-poll',
            label: 'Poll Live Miners Now',
            description: 'Run immediate CGMiner TCP 4028 & HTTP telemetry poll',
            category: 'Action',
            icon: <RefreshCw size={15} />,
            onSelect: () => {
              if (!isLockedGuest && backendConnected) void pollLiveMiners();
              else openAuthPromptFor('miners');
            },
          },
          ...miners.slice(0, 8).map<CommandPaletteItem>((m) => ({
            id: `miner-${m.id}`,
            label: m.name || m.ipAddress,
            description: `${m.model} · ${m.status} · ${m.hashrateKSol.toFixed(1)} kSol/s`,
            category: 'Miner',
            badge: m.status,
            icon: <Server size={15} />,
            onSelect: () => handleNavigate('miners'),
          })),
        ]}
      />
      {!isDemoMode && <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />}
    </div>
  );
};

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="noc-access-screen">
          <section>
            <AlertTriangle size={28} />
            <h1>View recovery</h1>
            <p>{this.state.message}</p>
            <button
              type="button"
              className="noc-control noc-button is-primary"
              onClick={() => this.setState({ hasError: false, message: '' })}
            >
              Reload view
            </button>
          </section>
        </div>
      );
    }
    return this.props.children;
  }
}

const WorkspaceProviders: React.FC<{ isDemoMode: boolean }> = ({ isDemoMode }) => (
  <MineriotProvider>
    <LiveTelemetryProvider>
      <MiningProvider>
        <MainLayout isDemoMode={isDemoMode} />
      </MiningProvider>
    </LiveTelemetryProvider>
  </MineriotProvider>
);

const AccessBoundary: React.FC = () => {
  const {
    user,
    userProfile,
    isLoading,
    profileLoadError,
    isFirebaseConfigured,
    iamEnabled,
    iamLoading,
    signOut,
  } = useAuth();
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const isLocalHost =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.startsWith('172.20.') ||
    host.startsWith('192.168.') ||
    host.startsWith('10.') ||
    host === 'appassets.androidplatform.net';
  const isProduction = import.meta.env.PROD;
  const isDemoMode = !isFirebaseConfigured && (!isProduction || isLocalHost);

  if (isLoading || iamLoading) {
    return <div className="noc-access-screen"><p role="status">Checking authentication and approved site access…</p></div>;
  }
  if (iamEnabled && !isFirebaseConfigured) {
    return <WorkspaceProviders isDemoMode={false} />;
  }
  if (!isFirebaseConfigured && isProduction && !isLocalHost) {
    return (
      <div className="noc-access-screen">
        <section><h1>Firebase configuration required</h1><p>Site access is disabled because Firebase is not configured for this production build. Configure Firebase and reload. Production never falls back to demo access.</p></section>
      </div>
    );
  }
  if (isDemoMode) return <WorkspaceProviders isDemoMode />;

  if (!user) {
    return (
      <div className="noc-access-screen">
        <section>
          <ShieldCheck size={30} />
          <h1>Sign in for approved site access</h1>
          <p>Sign-in verifies your identity only. A site administrator must provision a viewer, operator, or admin role before site data is available.</p>
          <button type="button" className="noc-control noc-button is-primary" onClick={() => setIsAuthModalOpen(true)}>SIGN IN</button>
        </section>
        <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />
      </div>
    );
  }
  if (!userProfile) {
    return (
      <div className="noc-access-screen">
        <section>
          <h1>{profileLoadError ? 'Access status unavailable' : 'Access pending approval'}</h1>
          <p>{profileLoadError || 'This authenticated account has no administrator-provisioned site role. No site data is available until an administrator assigns viewer, operator, or admin access.'}</p>
          <div className="noc-modal-actions">
            <button type="button" className="noc-control noc-button" onClick={() => void signOut()}>SIGN OUT</button>
            <button type="button" className="noc-control noc-button is-primary" onClick={() => setIsAuthModalOpen(true)}>ACCOUNT DETAILS</button>
          </div>
        </section>
        <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />
      </div>
    );
  }
  return <WorkspaceProviders isDemoMode={false} />;
};

export default function App() {
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('design-demo') === '1') {
    return <DesignDemo />;
  }

  return (
    <AppErrorBoundary>
      <AuthProvider>
        <AccessBoundary />
      </AuthProvider>
    </AppErrorBoundary>
  );
}
