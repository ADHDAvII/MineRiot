import type { LiveMinerDevice } from './minerIpClient.js';

export type IamRole = 'admin' | 'operator' | 'viewer';

export interface IamUser {
  id: string;
  email: string;
  username?: string | null;
  phone?: string | null;
  displayName: string;
  role: IamRole;
  approved: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
}

export function formatIamIdentifier(
  user: Pick<IamUser, 'email' | 'username' | 'phone'> | null | undefined,
): string {
  if (!user) return '';
  const parts: string[] = [];
  if (user.username) parts.push(`@${user.username}`);
  if (user.email) parts.push(user.email);
  if (user.phone) parts.push(user.phone);
  return parts.join(' · ');
}

export interface IamAuthStatus {
  iamEnabled: boolean;
  hasAdmin: boolean;
  demoEnabled: boolean;
  currentUser: IamUser | null;
}

export interface IamAuditEvent {
  id: number;
  actor_email: string;
  action: string;
  target: string;
  timestamp: string;
}

export interface AdminOverviewPayload {
  users: IamUser[];
  miners: LiveMinerDevice[];
  sites: Array<{ name: string; url: string; ok?: boolean; error?: string }>;
  interval_seconds: number;
  audit: IamAuditEvent[];
}

export function isAdminRole(user: Pick<IamUser, 'role'> | null | undefined): boolean {
  return user?.role === 'admin';
}

export function canControlMiners(user: Pick<IamUser, 'role' | 'approved'> | null | undefined): boolean {
  if (!user || !user.approved) return false;
  return user.role === 'admin' || user.role === 'operator';
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const fallbackText = await res.text().catch(() => '');
    throw new Error(fallbackText.trim().slice(0, 120) || `Request failed (${res.status})`);
  }
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchIamStatus(): Promise<IamAuthStatus | null> {
  try {
    const res = await fetch('/api/auth/status', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<IamAuthStatus>;
    if (!data.iamEnabled) return null;
    return {
      iamEnabled: true,
      hasAdmin: Boolean(data.hasAdmin),
      demoEnabled: Boolean(data.demoEnabled),
      currentUser: data.currentUser ?? null,
    };
  } catch {
    return null;
  }
}

export async function registerFirstAdmin(payload: {
  email?: string;
  username?: string;
  phone?: string;
  password: string;
  displayName: string;
  setupKey: string;
}): Promise<IamUser> {
  const res = await fetch('/api/auth/register-admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ ok: boolean; user: IamUser }>(res);
  return data.user;
}

export async function registerStandardUser(payload: {
  email?: string;
  username?: string;
  phone?: string;
  password: string;
  displayName: string;
}): Promise<IamUser> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ ok: boolean; user: IamUser }>(res);
  return data.user;
}

export async function loginWithIam(identifier: string, password: string): Promise<IamUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ identifier, password }),
  });
  const data = await parseJsonOrThrow<{ ok: boolean; user: IamUser }>(res);
  return data.user;
}

export async function logoutIamSession(): Promise<void> {
  const res = await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
  });
  if (!res.ok) {
    throw new Error(`Logout failed (${res.status})`);
  }
}

export async function updateMyIamProfile(payload: {
  displayName?: string;
  email?: string;
  username?: string;
  phone?: string;
  currentPassword?: string;
  newPassword?: string;
}): Promise<IamUser> {
  const res = await fetch('/api/auth/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ ok: boolean; user: IamUser }>(res);
  return data.user;
}

export async function fetchAdminOverview(): Promise<AdminOverviewPayload> {
  const res = await fetch('/api/admin/overview', {
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  });
  return parseJsonOrThrow<AdminOverviewPayload>(res);
}

export async function adminCreateUser(payload: {
  email?: string;
  username?: string;
  phone?: string;
  password: string;
  displayName: string;
  role: IamRole;
  approved?: boolean;
}): Promise<IamUser> {
  const res = await fetch('/api/admin/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ ok: boolean; user: IamUser }>(res);
  return data.user;
}

export async function updateUserRoleOrStatus(payload: {
  userId: string;
  role?: IamRole;
  approved?: boolean;
  displayName?: string;
  email?: string;
  username?: string;
  phone?: string;
  newPassword?: string;
}): Promise<IamUser> {
  const res = await fetch('/api/admin/users/update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ ok: boolean; user: IamUser }>(res);
  return data.user;
}

export async function deleteIamUser(userId: string): Promise<void> {
  const res = await fetch('/api/admin/users/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ userId }),
  });
  await parseJsonOrThrow<{ ok: boolean }>(res);
}
