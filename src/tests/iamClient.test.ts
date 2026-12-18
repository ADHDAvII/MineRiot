import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canControlMiners,
  formatIamIdentifier,
  getRoleDisplayLabel,
  isAdminRole,
  isFounderRole,
  type IamUser,
} from '../services/iamClient.js';

describe('self-hosted IAM role & permission helpers', () => {
  it('distinguishes founder_cto, admin, operator, sec_auditor, and viewer permissions accurately', () => {
    const founder: IamUser = { id: '0', email: 'founder@mineriot.io', username: 'founder', displayName: 'Founder', role: 'founder_cto', isGlobalAdmin: true, permissions: ['*'], approved: true, createdAt: '2026-12-10' };
    const admin: IamUser = { id: '1', email: 'a@x.com', username: 'admin_main', displayName: 'Admin', role: 'admin', approved: true, createdAt: '2026-12-10' };
    const op: IamUser = { id: '2', email: '', username: 'bob_ops', phone: '+919811122233', displayName: 'Op', role: 'operator', approved: true, createdAt: '2026-12-10' };
    const auditor: IamUser = { id: '4', email: 'sec@x.com', displayName: 'Auditor', role: 'sec_auditor', approved: true, createdAt: '2026-12-10' };
    const viewer: IamUser = { id: '3', email: 'v@x.com', displayName: 'View', role: 'viewer', approved: true, createdAt: '2026-12-10' };
    const suspendedOp: IamUser = { ...op, approved: false };

    assert.equal(isFounderRole(founder), true);
    assert.equal(isFounderRole(admin), false);
    assert.equal(isAdminRole(founder), true);
    assert.equal(isAdminRole(admin), true);
    assert.equal(isAdminRole(auditor), false);
    assert.equal(isAdminRole(op), false);
    assert.equal(canControlMiners(founder), true);
    assert.equal(canControlMiners(admin), true);
    assert.equal(canControlMiners(op), true);
    assert.equal(canControlMiners(auditor), false);
    assert.equal(canControlMiners(viewer), false);
    assert.equal(canControlMiners(suspendedOp), false);
    assert.equal(getRoleDisplayLabel(founder), 'Global Admin · Founder & CTO');
    assert.equal(formatIamIdentifier(op), '@bob_ops · +919811122233');
    assert.equal(formatIamIdentifier(admin), '@admin_main · a@x.com');
  });
});
