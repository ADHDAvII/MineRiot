import {
  collection,
  documentId,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './config';
import {
  AlertIncident,
  AuditLogEntry,
  ElectricityConfig,
  OperatingExpense,
  WalletRecord,
} from '../types/mineriot';

export const INCIDENTS_COLLECTION = 'incidents';
export const AUDIT_LOGS_COLLECTION = 'auditLogs';
export const WALLETS_COLLECTION = 'wallets';
export const EXPENSES_COLLECTION = 'expenses';
export const ELECTRICITY_CONFIG_COLLECTION = 'electricityConfig';
export const MAX_PERSISTED_ITEMS = 100;

type PersistenceErrorHandler = (error: Error) => void;

function requireConfiguredFirebase(): void {
  if (!isFirebaseConfigured) {
    throw new Error('Firebase persistence is not configured.');
  }
}

function reportListenerError(
  collectionName: string,
  onError?: PersistenceErrorHandler,
): PersistenceErrorHandler {
  return (error) => {
    console.error(`[firestore:${collectionName}] subscription failed`, error);
    onError?.(error);
  };
}

function addAuditToBatch(
  batch: ReturnType<typeof writeBatch>,
  entry: AuditLogEntry,
  userId: string,
): void {
  batch.set(doc(db, AUDIT_LOGS_COLLECTION, entry.id), {
    ...entry,
    userId,
    timestampServer: serverTimestamp(),
    createdAt: serverTimestamp(),
  });
}

function subscribeToBoundedCollection<T>(
  collectionName: string,
  callback: (items: T[]) => void,
  onError?: PersistenceErrorHandler,
): () => void {
  if (!isFirebaseConfigured) return () => {};
  const boundedQuery = query(
    collection(db, collectionName),
    orderBy(documentId(), 'desc'),
    limit(MAX_PERSISTED_ITEMS),
  );
  return onSnapshot(
    boundedQuery,
    (snapshot) => callback(snapshot.docs.map((snapshotDoc) => snapshotDoc.data() as T)),
    reportListenerError(collectionName, onError),
  );
}

export function subscribeToExpenses(
  callback: (expenses: OperatingExpense[]) => void,
  onError?: PersistenceErrorHandler,
): () => void {
  return subscribeToBoundedCollection(EXPENSES_COLLECTION, callback, onError);
}

export function subscribeToWallets(
  callback: (wallets: WalletRecord[]) => void,
  onError?: PersistenceErrorHandler,
): () => void {
  return subscribeToBoundedCollection(WALLETS_COLLECTION, callback, onError);
}

export function subscribeToIncidents(
  callback: (incidents: AlertIncident[]) => void,
  onError?: PersistenceErrorHandler,
): () => void {
  return subscribeToBoundedCollection(INCIDENTS_COLLECTION, callback, onError);
}

export function subscribeToAuditLogs(
  callback: (entries: AuditLogEntry[]) => void,
  onError?: PersistenceErrorHandler,
): () => void {
  return subscribeToBoundedCollection(AUDIT_LOGS_COLLECTION, callback, onError);
}

export function subscribeToElectricityConfig(
  callback: (config: ElectricityConfig | null) => void,
  onError?: PersistenceErrorHandler,
): () => void {
  if (!isFirebaseConfigured) return () => {};
  return onSnapshot(
    doc(db, ELECTRICITY_CONFIG_COLLECTION, 'primary'),
    (snapshot) => callback(snapshot.exists() ? snapshot.data() as ElectricityConfig : null),
    reportListenerError(ELECTRICITY_CONFIG_COLLECTION, onError),
  );
}

export async function createExpenseInFirestore(
  expense: OperatingExpense,
  ownerUid: string,
  auditEntry: AuditLogEntry,
): Promise<void> {
  requireConfiguredFirebase();
  const batch = writeBatch(db);
  batch.set(doc(db, EXPENSES_COLLECTION, expense.id), {
    ...expense,
    ownerUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  addAuditToBatch(batch, auditEntry, ownerUid);
  await batch.commit();
}

export async function createWalletInFirestore(
  wallet: WalletRecord,
  userId: string,
  auditEntry: AuditLogEntry,
): Promise<void> {
  requireConfiguredFirebase();
  const batch = writeBatch(db);
  batch.set(doc(db, WALLETS_COLLECTION, wallet.id), {
    id: wallet.id,
    label: wallet.label,
    asset: wallet.asset,
    network: wallet.network,
    ...(wallet.addressType ? { addressType: wallet.addressType } : {}),
    address: wallet.address,
    ...(wallet.explorerUrl ? { explorerUrl: wallet.explorerUrl } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  addAuditToBatch(batch, auditEntry, userId);
  await batch.commit();
}

export async function deleteWalletFromFirestore(
  walletId: string,
  ownerUid: string,
  auditEntry: AuditLogEntry,
): Promise<void> {
  requireConfiguredFirebase();
  const batch = writeBatch(db);
  batch.delete(doc(db, WALLETS_COLLECTION, walletId));
  addAuditToBatch(batch, auditEntry, ownerUid);
  await batch.commit();
}

export async function saveElectricityConfigToFirestore(
  config: ElectricityConfig,
  userId: string,
  auditEntry: AuditLogEntry,
): Promise<void> {
  requireConfiguredFirebase();
  const batch = writeBatch(db);
  batch.set(doc(db, ELECTRICITY_CONFIG_COLLECTION, 'primary'), {
    ...config,
    id: 'primary',
    updatedBy: userId,
    updatedAt: serverTimestamp(),
  });
  addAuditToBatch(batch, auditEntry, userId);
  await batch.commit();
}

export async function updateIncidentInFirestore(
  incidentId: string,
  updates: Pick<AlertIncident, 'acknowledged' | 'resolved'>,
  userId: string,
  auditEntry: AuditLogEntry,
): Promise<void> {
  requireConfiguredFirebase();
  const batch = writeBatch(db);
  batch.update(doc(db, INCIDENTS_COLLECTION, incidentId), {
    ...updates,
    ...(updates.resolved ? { resolvedAt: new Date().toISOString() } : {}),
    updatedAt: serverTimestamp(),
  });
  addAuditToBatch(batch, auditEntry, userId);
  await batch.commit();
}
