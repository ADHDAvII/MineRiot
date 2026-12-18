import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronRight,
  Cpu,
  Globe,
  KeyRound,
  Layers,
  LogOut,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCog,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLiveTelemetry } from '../../context/LiveTelemetryContext';
import { PasswordInput } from '../common/PasswordInput';
import {
  adminCreateUser,
  canControlMiners,
  createIamInvite,
  deleteIamUser,
  fetchAdminOverview,
  formatIamIdentifier,
  getRoleDisplayLabel,
  isAdminRole,
  isFounderRole,
  revokeIamInvite,
  updateUserRoleOrStatus,
  type AdminOverviewPayload,
  type IamRole,
} from '../../services/iamClient';

type SectionId = 'profile' | 'devices' | 'users' | 'system';

export const AccountManagementView: React.FC = () => {
  const { iamEnabled, iamUser, hasFounder, logoutIam, updateIamProfile, claimFounderCto } = useAuth();
  const {
    backendConnected,
    configuredMiners,
    liveFeed,
    isPollingMiners,
    addLiveMiner,
    toggleLiveMiner,
    removeLiveMiner,
    pollLiveMiners,
    refreshLiveBackend,
    addCustomSite,
    deleteCustomSite,
    setBackendInterval,
  } = useLiveTelemetry();

  const [activeSection, setActiveSection] = useState<SectionId>('profile');
  const [activeSub, setActiveSub] = useState<string>('profile-details');
  const [viewMode, setViewMode] = useState<'stacked' | 'focused'>('focused');
  const [recededIds, setRecededIds] = useState<Record<string, boolean>>({});

  const [adminData, setAdminData] = useState<AdminOverviewPayload | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Profile & Credentials form state
  const [displayName, setDisplayName] = useState(iamUser?.displayName || '');
  const [profileEmail, setProfileEmail] = useState(iamUser?.email || '');
  const [profileUsername, setProfileUsername] = useState(iamUser?.username || '');
  const [profilePhone, setProfilePhone] = useState(iamUser?.phone || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  // Quick Add Miner & URL states
  const [newIp, setNewIp] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newModel, setNewModel] = useState('Bitmain Antminer Z15 Pro');
  const [urlLabel, setUrlLabel] = useState('');
  const [urlValue, setUrlValue] = useState('');

  // Admin + Add User states
  const [showAddUser, setShowAddUser] = useState(true);
  const [addUserName, setAddUserName] = useState('');
  const [addUserEmail, setAddUserEmail] = useState('');
  const [addUserUsername, setAddUserUsername] = useState('');
  const [addUserPhone, setAddUserPhone] = useState('');
  const [addUserPassword, setAddUserPassword] = useState('');
  const [addUserRole, setAddUserRole] = useState<IamRole>('viewer');

  // Admin + Invite / Founder Claim states
  const [founderSetupKey, setFounderSetupKey] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<IamRole>('operator');
  const [latestInviteToken, setLatestInviteToken] = useState<string | null>(null);

  // Admin Edit / Reset Password state for registered users
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserEmail, setEditUserEmail] = useState('');
  const [editUserUsername, setEditUserUsername] = useState('');
  const [editUserPhone, setEditUserPhone] = useState('');
  const [editUserPassword, setEditUserPassword] = useState('');

  const sectionRefs = useRef<Record<SectionId, HTMLElement | null>>({
    profile: null,
    devices: null,
    users: null,
    system: null,
  });

  const userIsAdmin = isAdminRole(iamUser);
  const userIsFounder = isFounderRole(iamUser);
  const userCanControl = !iamEnabled || canControlMiners(iamUser);

  const loadOverview = useCallback(async () => {
    if (!iamEnabled || !userIsAdmin) return;
    try {
      const ov = await fetchAdminOverview();
      setAdminData(ov);
    } catch {
      // ignore transient errors
    }
  }, [iamEnabled, userIsAdmin]);

  useEffect(() => {
    setDisplayName(iamUser?.displayName || '');
    setProfileEmail(iamUser?.email || '');
    setProfileUsername(iamUser?.username || '');
    setProfilePhone(iamUser?.phone || '');
  }, [iamUser]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  // Subtle depth fade transition when stacked glassy layers scroll past viewport top
  useEffect(() => {
    if (viewMode !== 'stacked' || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      entries => {
        setRecededIds(prev => {
          const next = { ...prev };
          for (const entry of entries) {
            const key = entry.target.getAttribute('data-layer-id');
            if (key) next[key] = entry.intersectionRatio < 0.35;
          }
          return next;
        });
      },
      { threshold: [0.15, 0.35, 0.7] },
    );
    (Object.keys(sectionRefs.current) as SectionId[]).forEach(k => {
      const el = sectionRefs.current[k];
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [viewMode]);

  const navigateMenu = (section: SectionId, subId: string) => {
    setActiveSection(section);
    setActiveSub(subId);
    if (viewMode === 'stacked') {
      if (section === 'profile') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        sectionRefs.current[section]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
    if (subId === 'profile-password') {
      window.setTimeout(() => passwordInputRef.current?.focus(), 60);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusBanner(null);
    try {
      await updateIamProfile({
        displayName: displayName.trim(),
        email: profileEmail.trim(),
        username: profileUsername.trim(),
        phone: profilePhone.trim(),
        currentPassword: currentPassword || undefined,
        newPassword: newPassword || undefined,
      });
      setCurrentPassword('');
      setNewPassword('');
      setStatusBanner('Profile, identifiers, and credentials updated.');
      void loadOverview();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Unable to save profile');
    }
  };

  const handleAddDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newIp.trim()) return;
    setStatusBanner(null);
    try {
      const polled = await addLiveMiner({
        target: newIp.trim(),
        name: newLabel.trim() || undefined,
        model: newModel,
      });
      setNewIp('');
      setNewLabel('');
      setStatusBanner(`Added device ${polled?.name || newIp.trim()} (${polled?.status || 'SAVED'}).`);
      void loadOverview();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Failed to add device');
    }
  };

  const handleToggleDevice = async (id: string, currentlyEnabled: boolean) => {
    setStatusBanner(null);
    try {
      const res = await toggleLiveMiner(id, !currentlyEnabled);
      setStatusBanner(`${res?.name || id} is now ${res?.enabled === false ? 'DISCONNECTED' : 'CONNECTED'}.`);
      void loadOverview();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Toggle failed');
    }
  };

  const handleRoleUpdate = async (userId: string, role: IamRole, approved: boolean) => {
    setStatusBanner(null);
    try {
      const updated = await updateUserRoleOrStatus({ userId, role, approved });
      const ident = formatIamIdentifier(updated) || updated.displayName;
      setStatusBanner(`Updated ${ident} → ${updated.role.toUpperCase()} (${updated.approved ? 'Enabled' : 'Disabled'}).`);
      void loadOverview();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Role change failed');
    }
  };

  const handleAdminCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusBanner(null);
    try {
      if (!addUserEmail.trim() && !addUserUsername.trim() && !addUserPhone.trim()) {
        setStatusBanner('Enter at least an Email, Username, or Phone Number for the new user.');
        return;
      }
      const created = await adminCreateUser({
        displayName: addUserName.trim(),
        email: addUserEmail.trim() || undefined,
        username: addUserUsername.trim() || undefined,
        phone: addUserPhone.trim() || undefined,
        password: addUserPassword,
        role: addUserRole,
        approved: true,
      });
      setAddUserName('');
      setAddUserEmail('');
      setAddUserUsername('');
      setAddUserPhone('');
      setAddUserPassword('');
      setAddUserRole('viewer');
      setStatusBanner(`Created ${created.role.toUpperCase()} account: ${formatIamIdentifier(created) || created.displayName}.`);
      void loadOverview();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Unable to create user');
    }
  };

  const handleDeleteUser = async (userId: string, label: string) => {
    setStatusBanner(null);
    try {
      await deleteIamUser(userId);
      setStatusBanner(`Deleted account ${label}.`);
      void loadOverview();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'User delete failed');
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusBanner(null);
    try {
      const res = await createIamInvite({
        email: inviteEmail.trim() || undefined,
        role: inviteRole,
        expiresHours: 72,
      });
      setInviteEmail('');
      setLatestInviteToken(res.inviteToken);
      setStatusBanner(`Invite generated for ${res.invite.role.toUpperCase()} (${res.invite.email || 'open link'}).`);
      void loadOverview();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Invite creation failed');
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    setStatusBanner(null);
    try {
      await revokeIamInvite(inviteId);
      setStatusBanner('Invite revoked.');
      void loadOverview();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Revoke invite failed');
    }
  };

  const handleClaimFounder = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusBanner(null);
    try {
      const elevated = await claimFounderCto(founderSetupKey.trim());
      setFounderSetupKey('');
      setStatusBanner(`Elevated ${elevated.displayName} to Global Admin · Founder & CTO (*).`);
      void loadOverview();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Founder & CTO elevation failed');
    }
  };

  const displayedMiners = userIsAdmin && adminData ? adminData.miners : configuredMiners;
  const displayedSites = userIsAdmin && adminData ? adminData.sites : (liveFeed?.customSites || []);
  const shouldShow = (id: SectionId) => viewMode === 'stacked' || activeSection === id;

  return (
    <div className="iam-workspace">
      {/* Left Sticky Glassy Menu & Sub-Menu */}
      <aside className="iam-sidebar" aria-label="Account Navigation">
        <div className="iam-user-banner">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <strong style={{ fontSize: 12 }}>{iamUser?.displayName || 'Local Session'}</strong>
            <span className={`iam-role-pill role-${iamUser?.role || 'viewer'}`}>
              {getRoleDisplayLabel(iamUser).toUpperCase()}
            </span>
          </div>
          <span style={{ fontSize: 10, color: 'var(--noc-muted)' }}>
            {formatIamIdentifier(iamUser) || (iamEnabled ? 'Signed in' : 'Single-node local session')}
          </span>
        </div>

        {/* Menu 1: Profile & Security */}
        <div className="iam-menu-group">
          <button
            type="button"
            className={`iam-main-btn ${activeSection === 'profile' ? 'is-active' : ''}`}
            onClick={() => navigateMenu('profile', 'profile-details')}
          >
            <span><UserCog size={13} style={{ display: 'inline', marginRight: 6 }} /> Profile &amp; Account</span>
            <ChevronRight size={13} />
          </button>
          <div className="iam-submenu">
            <button
              type="button"
              className={`iam-sub-btn ${activeSub === 'profile-details' ? 'is-active' : ''}`}
              onClick={() => navigateMenu('profile', 'profile-details')}
            >
              <span>Identity &amp; Role</span>
            </button>
            {iamEnabled && (
              <button
                type="button"
                className={`iam-sub-btn ${activeSub === 'profile-password' ? 'is-active' : ''}`}
                onClick={() => navigateMenu('profile', 'profile-password')}
              >
                <span>Password &amp; Session</span>
              </button>
            )}
          </div>
        </div>

        {/* Menu 2: Monitoring Devices */}
        <div className="iam-menu-group">
          <button
            type="button"
            className={`iam-main-btn ${activeSection === 'devices' ? 'is-active' : ''}`}
            onClick={() => navigateMenu('devices', 'devices-miners')}
          >
            <span><Cpu size={13} style={{ display: 'inline', marginRight: 6 }} /> Monitoring Devices</span>
            <ChevronRight size={13} />
          </button>
          <div className="iam-submenu">
            <button
              type="button"
              className={`iam-sub-btn ${activeSub === 'devices-miners' ? 'is-active' : ''}`}
              onClick={() => navigateMenu('devices', 'devices-miners')}
            >
              <span>LAN Miner IPs</span>
              <b>{displayedMiners.length}</b>
            </button>
            <button
              type="button"
              className={`iam-sub-btn ${activeSub === 'devices-feeds' ? 'is-active' : ''}`}
              onClick={() => navigateMenu('devices', 'devices-feeds')}
            >
              <span>Feeds &amp; URLs</span>
              <b>{displayedSites.length}</b>
            </button>
          </div>
        </div>

        {/* Menu 3: User & Tenant IAM */}
        {(!iamEnabled || userIsAdmin) && (
          <div className="iam-menu-group">
            <button
              type="button"
              className={`iam-main-btn ${activeSection === 'users' ? 'is-active' : ''}`}
              onClick={() => navigateMenu('users', 'iam-users')}
            >
              <span><Users size={13} style={{ display: 'inline', marginRight: 6 }} /> Tenant &amp; Users</span>
              <ChevronRight size={13} />
            </button>
            <div className="iam-submenu">
              <button
                type="button"
                className={`iam-sub-btn ${activeSub === 'iam-users' ? 'is-active' : ''}`}
                onClick={() => navigateMenu('users', 'iam-users')}
              >
                <span>Registered Users</span>
                <b>{adminData?.users.length ?? 0}</b>
              </button>
              <button
                type="button"
                className={`iam-sub-btn ${activeSub === 'iam-matrix' ? 'is-active' : ''}`}
                onClick={() => navigateMenu('users', 'iam-matrix')}
              >
                <span>Access Levels</span>
              </button>
            </div>
          </div>
        )}

        {/* Menu 4: System & Security Audit */}
        {(!iamEnabled || userIsAdmin) && (
          <div className="iam-menu-group">
            <button
              type="button"
              className={`iam-main-btn ${activeSection === 'system' ? 'is-active' : ''}`}
              onClick={() => navigateMenu('system', 'system-controls')}
            >
              <span><Activity size={13} style={{ display: 'inline', marginRight: 6 }} /> Controls &amp; Audit</span>
              <ChevronRight size={13} />
            </button>
            <div className="iam-submenu">
              <button
                type="button"
                className={`iam-sub-btn ${activeSub === 'system-controls' ? 'is-active' : ''}`}
                onClick={() => navigateMenu('system', 'system-controls')}
              >
                <span>Poll Interval &amp; Sync</span>
              </button>
              <button
                type="button"
                className={`iam-sub-btn ${activeSub === 'system-audit' ? 'is-active' : ''}`}
                onClick={() => navigateMenu('system', 'system-audit')}
              >
                <span>Security Audit Log</span>
                <b>{adminData?.audit.length ?? 0}</b>
              </button>
            </div>
          </div>
        )}

        {iamEnabled && iamUser && (
          <button
            type="button"
            className="unified-pill-btn"
            style={{ justifyContent: 'center', marginTop: 4 }}
            onClick={() => void logoutIam()}
          >
            <LogOut size={12} /> Sign Out
          </button>
        )}
      </aside>

      {/* Right Stage: Expanded Glassy Layered Panels */}
      <div className="iam-stage">
        <div className="iam-stage-bar">
          <div>
            <div className="noc-kicker">ACCOUNT · IDENTITY, SSO, INVITES &amp; RBAC</div>
            <strong style={{ fontSize: 13 }}>
              {activeSection === 'profile' && 'Profile, Credentials & Role Access'}
              {activeSection === 'devices' && 'Live Device Control — Connect / Disconnect Miners & Endpoints'}
              {activeSection === 'users' && 'User Accounts, Role Assignment & Isolation'}
              {activeSection === 'system' && 'Server Controls & Real-Time Audit Log'}
            </strong>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`swatch-chip ${viewMode === 'stacked' ? 'is-active' : ''}`}
              onClick={() => setViewMode('stacked')}
            >
              <Layers size={11} /> Stacked Glass Scroll
            </button>
            <button
              type="button"
              className={`swatch-chip ${viewMode === 'focused' ? 'is-active' : ''}`}
              onClick={() => setViewMode('focused')}
            >
              Focused Tab View
            </button>
          </div>
        </div>

        {statusBanner && (
          <div
            style={{
              padding: '8px 12px',
              borderRadius: 10,
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.4)',
              fontSize: 11,
              color: '#a7f3d0',
            }}
          >
            {statusBanner}
          </div>
        )}

        {/* Layer 1: Profile & Password */}
        {shouldShow('profile') && (
          <section
            ref={el => { sectionRefs.current.profile = el; }}
            data-layer-id="profile"
            style={{ '--layer-offset': '10px', zIndex: 1 } as React.CSSProperties}
            className={`iam-glass-layer ${activeSection === 'profile' ? 'is-focused' : ''} ${recededIds.profile ? 'is-receded' : ''}`}
          >
            <div className="unified-toolbar" style={{ marginBottom: 10 }}>
              <div>
                <div className="noc-kicker">LAYER 01 · ACCOUNT IDENTITY</div>
                <h2 style={{ margin: '2px 0 0', fontSize: 14 }}>Profile &amp; Access Scope</h2>
              </div>
              <span className={`iam-role-pill role-${iamUser?.role || 'viewer'}`}>
                <ShieldCheck size={11} /> {getRoleDisplayLabel(iamUser).toUpperCase()}
              </span>
            </div>

            {iamEnabled && iamUser && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {(iamUser.permissions && iamUser.permissions.length > 0 ? iamUser.permissions : ['telemetry:read']).map(perm => (
                  <span key={perm} className="swatch-chip is-active" style={{ fontSize: 10, padding: '3px 8px' }}>
                    {perm === '*' ? 'WILDCARD (*)' : perm}
                  </span>
                ))}
              </div>
            )}

            {iamEnabled && userIsAdmin && !hasFounder && !userIsFounder && (
              <form
                onSubmit={handleClaimFounder}
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'rgba(251, 191, 36, 0.1)',
                  border: '1px solid rgba(251, 191, 36, 0.4)',
                  marginBottom: 12,
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  alignItems: 'center',
                }}
              >
                <span style={{ fontSize: 11, color: '#fde68a', fontWeight: 700 }}>
                  Elevate to Global Admin · Founder &amp; CTO:
                </span>
                <PasswordInput
                  placeholder="Enter IAM Setup Key"
                  value={founderSetupKey}
                  onChange={e => setFounderSetupKey(e.target.value)}
                  required
                />
                <button type="submit" className="unified-pill-btn is-primary">
                  <ShieldCheck size={11} /> Claim Founder &amp; CTO Role
                </button>
              </form>
            )}

            {iamEnabled && iamUser ? (
              <form onSubmit={handleProfileSave} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 10, color: 'var(--noc-muted)' }}>
                  Full Name
                  <input className="ui-input" value={displayName} onChange={e => setDisplayName(e.target.value)} required />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 10, color: 'var(--noc-muted)' }}>
                  Email Address
                  <input className="ui-input" type="email" placeholder="name@example.com" value={profileEmail} onChange={e => setProfileEmail(e.target.value)} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 10, color: 'var(--noc-muted)' }}>
                  Username
                  <input className="ui-input" placeholder="e.g. matrix" value={profileUsername} onChange={e => setProfileUsername(e.target.value)} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 10, color: 'var(--noc-muted)' }}>
                  Phone Number
                  <input className="ui-input" type="tel" placeholder="+9198..." value={profilePhone} onChange={e => setProfilePhone(e.target.value)} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 10, color: 'var(--noc-muted)' }}>
                  Current Password (required to change password)
                  <PasswordInput
                    ref={passwordInputRef}
                    placeholder="Enter current password"
                    value={currentPassword}
                    onChange={e => setCurrentPassword(e.target.value)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 10, color: 'var(--noc-muted)' }}>
                  New Password (min 8 chars)
                  <PasswordInput
                    minLength={8}
                    placeholder="Leave blank to keep existing"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                  />
                </label>
                <div style={{ display: 'flex', alignItems: 'flex-end', gridColumn: '1 / -1' }}>
                  <button type="submit" className="unified-pill-btn is-primary">
                    <KeyRound size={12} /> Save Profile &amp; Password
                  </button>
                </div>
              </form>
            ) : (
              <p style={{ margin: 0, fontSize: 11, color: 'var(--noc-muted)' }}>
                Running in direct local mode. When served via IAM-enabled `dashboard_server.py`, Admin and User accounts authenticate with isolated session cookies here.
              </p>
            )}
          </section>
        )}

        {/* Layer 2: Monitoring Devices (Connect / Disconnect / Add / Remove) */}
        {shouldShow('devices') && (
          <section
            ref={el => { sectionRefs.current.devices = el; }}
            data-layer-id="devices"
            style={{ '--layer-offset': '18px', zIndex: 2 } as React.CSSProperties}
            className={`iam-glass-layer ${activeSection === 'devices' ? 'is-focused' : ''} ${recededIds.devices ? 'is-receded' : ''}`}
          >
            <div className="unified-toolbar" style={{ marginBottom: 8 }}>
              <div>
                <div className="noc-kicker">LAYER 02 · HARDWARE &amp; ENDPOINTS</div>
                <h2 style={{ margin: '2px 0 0', fontSize: 14 }}>All Monitoring Devices ({displayedMiners.length} IPs · {displayedSites.length} Feeds)</h2>
              </div>
              <button
                type="button"
                className="unified-pill-btn"
                onClick={() => void pollLiveMiners()}
                disabled={isPollingMiners || !backendConnected}
              >
                <RefreshCw size={11} /> {isPollingMiners ? 'Polling...' : 'Poll Active IPs'}
              </button>
            </div>

            {userCanControl ? (
              <form className="miner-add-form" onSubmit={handleAddDevice}>
                <input
                  className="ui-input"
                  placeholder="Miner IP / host:port (e.g. 192.168.1.50)"
                  value={newIp}
                  onChange={e => setNewIp(e.target.value)}
                  required
                />
                <input
                  className="ui-input"
                  placeholder="Device Label"
                  value={newLabel}
                  onChange={e => setNewLabel(e.target.value)}
                />
                <select className="ui-select" value={newModel} onChange={e => setNewModel(e.target.value)}>
                  <option value="Bitmain Antminer Z15 Pro">Antminer Z15 Pro</option>
                  <option value="Bitmain Antminer Z15">Antminer Z15</option>
                  <option value="Bitmain Antminer L9">Antminer L9</option>
                  <option value="Antminer / Generic ASIC">Generic ASIC</option>
                </select>
                <button type="submit" className="unified-pill-btn is-primary">
                  <Plus size={12} /> Connect Miner IP
                </button>
              </form>
            ) : (
              <div style={{ fontSize: 11, color: 'var(--noc-muted)', padding: '6px 0' }}>
                Your account role is <b>VIEWER (Read-Only)</b>. Ask an Admin to upgrade your role to <b>OPERATOR</b> to connect or manage Miner IPs.
              </div>
            )}

            <div className="iam-table-scroll">
              <table className="iam-table">
                <thead>
                  <tr>
                    <th>Device</th>
                    <th>Endpoint</th>
                    <th>Owner</th>
                    <th>Status</th>
                    <th>Telemetry</th>
                    <th>Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedMiners.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ color: 'var(--noc-muted)' }}>No LAN miner IPs registered for your scope yet.</td>
                    </tr>
                  ) : (
                    displayedMiners.map(m => {
                      const isEnabled = m.enabled !== false;
                      return (
                        <tr key={m.id}>
                          <td><b>{m.name}</b><br /><span style={{ fontSize: 9.5, color: 'var(--noc-muted)' }}>{m.model}</span></td>
                          <td><code>{m.ip}:{m.port}</code></td>
                          <td style={{ fontSize: 10, color: 'var(--noc-muted)' }}>{m.owner_email || 'Local / Shared'}</td>
                          <td>
                            <span className={`live-card-badge ${m.online ? 'is-online' : 'is-offline'}`}>
                              {m.status}
                            </span>
                          </td>
                          <td>
                            <b>{m.online ? m.hashrate_display : '—'}</b>
                            <div style={{ fontSize: 9.5, color: 'var(--noc-muted)' }}>
                              {m.temp_max_c !== null ? `${m.temp_max_c}°C` : (m.error || '—')}
                            </div>
                          </td>
                          <td>
                            {userCanControl && (
                              <div style={{ display: 'flex', gap: 5 }}>
                                <button
                                  type="button"
                                  className={`unified-pill-btn ${isEnabled ? '' : 'is-primary'}`}
                                  onClick={() => void handleToggleDevice(m.id, isEnabled)}
                                >
                                  <Power size={11} /> {isEnabled ? 'Disconnect' : 'Connect'}
                                </button>
                                <button
                                  type="button"
                                  className="unified-pill-btn"
                                  onClick={() => void removeLiveMiner(m.id).then(() => loadOverview())}
                                  aria-label={`Delete ${m.name}`}
                                >
                                  <Trash2 size={11} />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* External Feeds & URLs */}
            {userIsAdmin && (
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                <div className="noc-kicker" style={{ marginBottom: 6 }}>EXTERNAL FEEDS / MARKETS &amp; CUSTOM URLS</div>
                <form
                  onSubmit={async e => {
                    e.preventDefault();
                    if (!urlValue.trim()) return;
                    const ok = await addCustomSite(urlLabel.trim() || urlValue.trim(), urlValue.trim());
                    if (ok) {
                      setUrlLabel('');
                      setUrlValue('');
                      void loadOverview();
                    }
                  }}
                  style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr auto', gap: 6, marginBottom: 8 }}
                >
                  <input className="ui-input" placeholder="Feed Label" value={urlLabel} onChange={e => setUrlLabel(e.target.value)} />
                  <input className="ui-input" type="url" placeholder="https://..." value={urlValue} onChange={e => setUrlValue(e.target.value)} required />
                  <button type="submit" className="unified-pill-btn is-primary">+ Add Feed URL</button>
                </form>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {displayedSites.map(s => (
                    <div key={s.name} className="swatch-chip" style={{ gap: 8 }}>
                      <Globe size={11} />
                      <span><b>{s.name}</b> ({s.ok ? 'OK' : 'ERR'})</span>
                      <button
                        type="button"
                        onClick={() => void deleteCustomSite(s.name).then(() => loadOverview())}
                        style={{ background: 'transparent', border: 0, color: '#f87171', cursor: 'pointer', padding: 0 }}
                        aria-label={`Remove ${s.name}`}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Layer 3: User & Role Management (Admin Only) */}
        {shouldShow('users') && (!iamEnabled || userIsAdmin) && (
          <section
            ref={el => { sectionRefs.current.users = el; }}
            data-layer-id="users"
            style={{ '--layer-offset': '26px', zIndex: 3 } as React.CSSProperties}
            className={`iam-glass-layer ${activeSection === 'users' ? 'is-focused' : ''} ${recededIds.users ? 'is-receded' : ''}`}
          >
            <div className="unified-toolbar" style={{ marginBottom: 8 }}>
              <div>
                <div className="noc-kicker">LAYER 03 · TENANT ACCESS CONTROL</div>
                <h2 style={{ margin: '2px 0 0', fontSize: 14 }}>Users &amp; Role Permissions</h2>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className={`unified-pill-btn ${showAddUser ? 'is-primary' : ''}`}
                  onClick={() => setShowAddUser(v => !v)}
                >
                  <UserPlus size={11} /> + Add User
                </button>
                <button type="button" className="unified-pill-btn" onClick={() => void loadOverview()}>
                  <RefreshCw size={11} /> Refresh Users
                </button>
              </div>
            </div>

            {showAddUser && (
              <form
                onSubmit={handleAdminCreateUser}
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  marginBottom: 12,
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                  gap: 8,
                  alignItems: 'center',
                }}
              >
                <input
                  className="ui-input"
                  placeholder="Full Name (e.g. Ravi)"
                  value={addUserName}
                  onChange={e => setAddUserName(e.target.value)}
                  required
                />
                <input
                  className="ui-input"
                  type="email"
                  placeholder="Email (optional)"
                  value={addUserEmail}
                  onChange={e => setAddUserEmail(e.target.value)}
                />
                <input
                  className="ui-input"
                  placeholder="Username (e.g. ravi_ops)"
                  value={addUserUsername}
                  onChange={e => setAddUserUsername(e.target.value)}
                />
                <input
                  className="ui-input"
                  type="tel"
                  placeholder="Phone (+9198...)"
                  value={addUserPhone}
                  onChange={e => setAddUserPhone(e.target.value)}
                />
                <PasswordInput
                  minLength={8}
                  placeholder="Password (min 8)"
                  value={addUserPassword}
                  onChange={e => setAddUserPassword(e.target.value)}
                  required
                />
                <select
                  className="ui-select"
                  value={addUserRole}
                  onChange={e => setAddUserRole(e.target.value as IamRole)}
                >
                  <option value="viewer">viewer (Read-Only)</option>
                  <option value="sec_auditor">sec_auditor (Compliance &amp; Audit)</option>
                  <option value="operator">operator (Own Miner IPs)</option>
                  <option value="admin">admin (Platform Admin)</option>
                  {userIsFounder && <option value="founder_cto">founder_cto (Global Admin)</option>}
                </select>
                <button type="submit" className="unified-pill-btn is-primary">
                  <UserPlus size={11} /> Create User
                </button>
              </form>
            )}

            <div className="iam-table-scroll">
              <table className="iam-table">
                <thead>
                  <tr>
                    <th>Account</th>
                    <th>Role</th>
                    <th>Access Status</th>
                    <th>Last Login</th>
                    <th>Admin Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(adminData?.users || []).map(u => {
                    const isSelf = u.id === iamUser?.id;
                    const rowIsFounder = isFounderRole(u);
                    const lockedRow = rowIsFounder && !userIsFounder;
                    const ident = formatIamIdentifier(u) || u.displayName;
                    const isEditing = editingUserId === u.id;
                    return (
                      <React.Fragment key={u.id}>
                        <tr>
                          <td>
                            <b>{u.displayName}</b>
                            {isSelf && <span style={{ marginLeft: 6, fontSize: 9, color: 'var(--ui-accent, #10b981)' }}>(YOU)</span>}
                            <br />
                            <span style={{ fontSize: 10, color: 'var(--noc-muted)' }}>{ident}</span>
                          </td>
                          <td>
                            <select
                              className="ui-select"
                              value={u.role}
                              disabled={isSelf || lockedRow}
                              onChange={e => void handleRoleUpdate(u.id, e.target.value as IamRole, u.approved)}
                              style={{ width: 'auto', padding: '4px 8px', fontSize: 10 }}
                            >
                              <option value="viewer">viewer (Read-Only)</option>
                              <option value="sec_auditor">sec_auditor (Audit &amp; Compliance)</option>
                              <option value="operator">operator (Own Miner IPs)</option>
                              <option value="admin">admin (Platform Admin)</option>
                              <option value="founder_cto">founder_cto (Global Admin · CTO)</option>
                            </select>
                          </td>
                          <td>
                            <span className={`live-card-badge ${u.approved ? 'is-online' : 'is-offline'}`}>
                              {u.approved ? 'ACTIVE' : 'DISABLED'}
                            </span>
                          </td>
                          <td style={{ fontSize: 10, color: 'var(--noc-muted)' }}>{u.lastLoginAt || '—'}</td>
                          <td>
                            {isSelf ? (
                              <button
                                type="button"
                                className="unified-pill-btn is-primary"
                                onClick={() => navigateMenu('profile', 'profile-password')}
                              >
                                <Pencil size={11} /> Edit Profile / Password
                              </button>
                            ) : lockedRow ? (
                              <span style={{ fontSize: 10, color: '#fde68a' }}>PROTECTED FOUNDER</span>
                            ) : (
                              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  className={`unified-pill-btn ${isEditing ? 'is-primary' : ''}`}
                                  onClick={() => {
                                    if (isEditing) {
                                      setEditingUserId(null);
                                    } else {
                                      setEditingUserId(u.id);
                                      setEditUserName(u.displayName || '');
                                      setEditUserEmail(u.email || '');
                                      setEditUserUsername(u.username || '');
                                      setEditUserPhone(u.phone || '');
                                      setEditUserPassword('');
                                    }
                                  }}
                                >
                                  <Pencil size={11} /> {isEditing ? 'Close' : 'Edit / Reset'}
                                </button>
                                <button
                                  type="button"
                                  className={`unified-pill-btn ${u.approved ? '' : 'is-primary'}`}
                                  onClick={() => void handleRoleUpdate(u.id, u.role, !u.approved)}
                                >
                                  {u.approved ? 'Disable' : 'Enable'}
                                </button>
                                <button
                                  type="button"
                                  className="unified-pill-btn"
                                  onClick={() => void handleDeleteUser(u.id, ident)}
                                  aria-label={`Delete ${ident}`}
                                >
                                  <Trash2 size={11} /> Delete
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                        {isEditing && !isSelf && (
                          <tr>
                            <td colSpan={5} style={{ background: 'rgba(255,255,255,0.03)', padding: 10 }}>
                              <form
                                onSubmit={async e => {
                                  e.preventDefault();
                                  setStatusBanner(null);
                                  try {
                                    const updated = await updateUserRoleOrStatus({
                                      userId: u.id,
                                      displayName: editUserName.trim(),
                                      email: editUserEmail.trim(),
                                      username: editUserUsername.trim(),
                                      phone: editUserPhone.trim(),
                                      newPassword: editUserPassword || undefined,
                                    });
                                    setEditingUserId(null);
                                    setEditUserPassword('');
                                    setStatusBanner(
                                      `Updated ${formatIamIdentifier(updated) || updated.displayName}${editUserPassword ? ' (password reset)' : ''}.`,
                                    );
                                    void loadOverview();
                                  } catch (err) {
                                    setStatusBanner(err instanceof Error ? err.message : 'Unable to update user');
                                  }
                                }}
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                                  gap: 8,
                                  alignItems: 'center',
                                }}
                              >
                                <input className="ui-input" placeholder="Full Name" value={editUserName} onChange={e => setEditUserName(e.target.value)} required />
                                <input className="ui-input" type="email" placeholder="Email" value={editUserEmail} onChange={e => setEditUserEmail(e.target.value)} />
                                <input className="ui-input" placeholder="Username" value={editUserUsername} onChange={e => setEditUserUsername(e.target.value)} />
                                <input className="ui-input" type="tel" placeholder="Phone" value={editUserPhone} onChange={e => setEditUserPhone(e.target.value)} />
                                <PasswordInput minLength={8} placeholder="Reset Password (optional)" value={editUserPassword} onChange={e => setEditUserPassword(e.target.value)} />
                                <button type="submit" className="unified-pill-btn is-primary">Save Changes</button>
                              </form>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                  {(!adminData || adminData.users.length === 0) && (
                    <tr><td colSpan={5} style={{ color: 'var(--noc-muted)' }}>Sign in via the Self-Hosted IAM server to manage users here.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Invite Team Member Generator & Directory */}
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
              <div className="noc-kicker" style={{ marginBottom: 6 }}>INVITE TEAM MEMBERS · CRYPTOGRAPHIC RBAC TOKENS</div>
              <form
                onSubmit={handleCreateInvite}
                style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr auto', gap: 8, marginBottom: 10 }}
              >
                <input
                  className="ui-input"
                  type="email"
                  placeholder="Invitee Email (optional for open link)"
                  value={inviteEmail}
                  onChange={e => setInviteEmail(e.target.value)}
                />
                <select
                  className="ui-select"
                  value={inviteRole}
                  onChange={e => setInviteRole(e.target.value as IamRole)}
                >
                  <option value="viewer">viewer (Read-Only)</option>
                  <option value="sec_auditor">sec_auditor (Audit &amp; Compliance)</option>
                  <option value="operator">operator (Own Miner IPs)</option>
                  <option value="admin">admin (Platform Admin)</option>
                </select>
                <button type="submit" className="unified-pill-btn is-primary">
                  <UserPlus size={11} /> Generate Invite
                </button>
              </form>
              {latestInviteToken && (
                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: 'rgba(16, 185, 129, 0.12)',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                    fontSize: 11,
                    marginBottom: 8,
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 8,
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>
                    One-time Invite Token: <code style={{ userSelect: 'all' }}>{latestInviteToken}</code>
                  </span>
                  <span style={{ fontSize: 10, color: 'var(--noc-muted)' }}>
                    Redeem under Account → Invite or <code>?invite={latestInviteToken}</code>
                  </span>
                </div>
              )}
              {(adminData?.invites || []).length > 0 && (
                <div className="iam-table-scroll">
                  <table className="iam-table">
                    <thead>
                      <tr>
                        <th>Email / Scope</th>
                        <th>Role</th>
                        <th>Status</th>
                        <th>Expires</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(adminData?.invites || []).map(inv => (
                        <tr key={inv.id}>
                          <td>{inv.email || 'Open Link Invite'}</td>
                          <td><code>{inv.role}</code></td>
                          <td>
                            <span className={`live-card-badge ${inv.status === 'pending' ? 'is-online' : 'is-offline'}`}>
                              {inv.status.toUpperCase()}
                            </span>
                          </td>
                          <td style={{ fontSize: 10, color: 'var(--noc-muted)' }}>{inv.expiresAt}</td>
                          <td>
                            {inv.status === 'pending' ? (
                              <button
                                type="button"
                                className="unified-pill-btn"
                                onClick={() => void handleRevokeInvite(inv.id)}
                              >
                                Revoke
                              </button>
                            ) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Layer 4: Server Interval & Security Audit */}
        {shouldShow('system') && (!iamEnabled || userIsAdmin) && (
          <section
            ref={el => { sectionRefs.current.system = el; }}
            data-layer-id="system"
            style={{ '--layer-offset': '34px', zIndex: 4 } as React.CSSProperties}
            className={`iam-glass-layer ${activeSection === 'system' ? 'is-focused' : ''} ${recededIds.system ? 'is-receded' : ''}`}
          >
            <div className="unified-toolbar" style={{ marginBottom: 8 }}>
              <div>
                <div className="noc-kicker">LAYER 04 · BACKEND SYNC &amp; AUDIT LOG</div>
                <h2 style={{ margin: '2px 0 0', fontSize: 14 }}>Polling Interval &amp; Activity History</h2>
              </div>
              <button type="button" className="unified-pill-btn is-primary" onClick={() => void refreshLiveBackend()}>
                <RefreshCw size={11} /> Refresh All Monitors
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {[15, 30, 60, 120, 300].map(sec => (
                <button
                  key={sec}
                  type="button"
                  className={`swatch-chip ${(adminData?.interval_seconds ?? liveFeed?.interval_seconds) === sec ? 'is-active' : ''}`}
                  onClick={() => void setBackendInterval(sec).then(() => loadOverview())}
                >
                  Poll Every {sec}s
                </button>
              ))}
            </div>

            <div className="iam-table-scroll">
              <table className="iam-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Target</th>
                  </tr>
                </thead>
                <tbody>
                  {(adminData?.audit || []).slice(0, 12).map(ev => (
                    <tr key={ev.id}>
                      <td style={{ fontSize: 10, color: 'var(--noc-muted)' }}>{ev.timestamp}</td>
                      <td>{ev.actor_email}</td>
                      <td><code>{ev.action}</code></td>
                      <td style={{ fontSize: 10, color: 'var(--noc-muted)' }}>{ev.target}</td>
                    </tr>
                  ))}
                  {(!adminData || adminData.audit.length === 0) && (
                    <tr><td colSpan={4} style={{ color: 'var(--noc-muted)' }}>No audit entries recorded yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
