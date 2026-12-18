import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

const walletRecord = {
  id: 'wallet-1',
  label: 'Operations',
  asset: 'ZEC',
  network: 'Zcash Mainnet',
  addressType: 'Transparent (t-addr)',
  address: 't1abcdefghij1234567890',
  explorerUrl: 'https://zcashblockexplorer.com/address/t1abcdefghij1234567890',
};

function auditRecord(id: string, userId: string) {
  return {
    id,
    timestamp: new Date().toISOString(),
    actor: 'Test operator',
    action: 'CREATE_RECORD',
    category: 'CONFIG',
    details: 'Rules emulator test',
    ipAddress: 'not-collected',
    timestampServer: serverTimestamp(),
    createdAt: serverTimestamp(),
    userId,
  };
}

async function provisionUser(
  uid: string,
  role: 'viewer' | 'operator' | 'admin',
  accessApproved = true,
): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'users', uid), {
      uid,
      role,
      accessApproved,
      nodeName: 'Test site',
    });
  });
}

describe('Firestore security rules', () => {
  before(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: 'demo-mineriot-rules',
      firestore: {
        rules: readFileSync('firestore.rules', 'utf8'),
      },
    });
  });

  after(async () => {
    await testEnv.cleanup();
  });

  it('denies access to unauthenticated and unapproved users', async () => {
    await provisionUser('unapproved', 'operator', false);

    const publicDb = testEnv.unauthenticatedContext().firestore();
    const unapprovedDb = testEnv.authenticatedContext('unapproved').firestore();

    await assertFails(getDoc(doc(publicDb, 'wallets', walletRecord.id)));
    await assertFails(getDoc(doc(unapprovedDb, 'wallets', walletRecord.id)));
  });

  it('allows viewers to read shared records but not write or provision profiles', async () => {
    await provisionUser('viewer-1', 'viewer');
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'wallets', walletRecord.id), walletRecord);
    });

    const db = testEnv.authenticatedContext('viewer-1').firestore();
    await assertSucceeds(getDoc(doc(db, 'wallets', walletRecord.id)));
    await assertFails(setDoc(doc(db, 'wallets', 'viewer-wallet'), {
      ...walletRecord,
      id: 'viewer-wallet',
    }));
    await assertFails(setDoc(doc(db, 'users', 'viewer-1'), {
      uid: 'viewer-1',
      role: 'admin',
      accessApproved: true,
      nodeName: 'Test site',
    }));
  });

  it('allows operators to create valid wallet and expense records with matching audit entries', async () => {
    await provisionUser('operator-1', 'operator');
    const db = testEnv.authenticatedContext('operator-1').firestore();

    const walletBatch = writeBatch(db);
    walletBatch.set(doc(db, 'wallets', walletRecord.id), walletRecord);
    walletBatch.set(doc(db, 'auditLogs', 'AUD-wallet-1'), auditRecord('AUD-wallet-1', 'operator-1'));
    await assertSucceeds(walletBatch.commit());

    const expenseBatch = writeBatch(db);
    expenseBatch.set(doc(db, 'expenses', 'expense-1'), {
      id: 'expense-1',
      date: '2026-03-01',
      category: 'ELECTRICITY',
      title: 'Monthly utility bill',
      amountInr: 1200,
      vendor: 'Utility provider',
      invoiceRef: '',
      notes: '',
      ownerUid: 'operator-1',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    expenseBatch.set(doc(db, 'auditLogs', 'AUD-expense-1'), auditRecord('AUD-expense-1', 'operator-1'));
    await assertSucceeds(expenseBatch.commit());

    await provisionUser('operator-shared', 'operator');
    const otherOperatorDb = testEnv.authenticatedContext('operator-shared').firestore();
    await assertSucceeds(setDoc(doc(otherOperatorDb, 'expenses', 'expense-1'), {
      id: 'expense-1',
      date: '2026-03-01',
      category: 'ELECTRICITY',
      title: 'Monthly utility bill (verified)',
      amountInr: 1250,
      vendor: 'Utility provider',
      invoiceRef: 'INV-001',
      notes: 'Updated by second operator',
      ownerUid: 'operator-1',
      updatedAt: serverTimestamp(),
    }));
  });

  it('rejects forged audit identity, document IDs, and wallet balance fields', async () => {
    await provisionUser('operator-2', 'operator');
    const db = testEnv.authenticatedContext('operator-2').firestore();

    await assertFails(setDoc(doc(db, 'wallets', 'wallet-with-balance'), {
      ...walletRecord,
      id: 'wallet-with-balance',
      balance: 12,
    }));
    await assertFails(setDoc(doc(db, 'auditLogs', 'AUD-other-user'), auditRecord('AUD-other-user', 'another-user')));
    await assertFails(setDoc(doc(db, 'auditLogs', 'AUD-path-mismatch'), auditRecord('AUD-other-id', 'operator-2')));
  });

  it('allows operators to update tariff configuration and limits deletes to admins', async () => {
    await provisionUser('operator-3', 'operator');
    await provisionUser('admin-1', 'admin');

    const operatorDb = testEnv.authenticatedContext('operator-3').firestore();
    await assertSucceeds(setDoc(doc(operatorDb, 'electricityConfig', 'primary'), {
      provider: 'Utility provider',
      tariffPerKwhInr: 8.25,
      fixedMonthlyChargesInr: 1450,
      dutyTaxPct: 5,
      facilityLocation: 'Test site',
      meterReadingKwh: 100,
      meterLastRecorded: '2026-03-01',
      updatedBy: 'operator-3',
      id: 'primary',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(deleteDoc(doc(operatorDb, 'wallets', walletRecord.id)));

    const adminDb = testEnv.authenticatedContext('admin-1').firestore();
    await assertSucceeds(deleteDoc(doc(adminDb, 'wallets', walletRecord.id)));
  });
});
