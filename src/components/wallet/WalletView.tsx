import React, { useState } from 'react';
import { useMineriot } from '../../context/MineriotContext';
import { useAuth } from '../../context/AuthContext';
import { 
  ShieldCheck, 
  ExternalLink, 
  Plus, 
  Copy, 
  Check, 
  Lock, 
  Wallet,
  Trash2
} from 'lucide-react';
import { WalletRecord } from '../../types/mineriot';

export const WalletView: React.FC = () => {
  const { wallets, persistenceStatus, currentZecPriceInr, currentZecPriceUsd, addWallet, deleteWallet } = useMineriot();
  const { userProfile } = useAuth();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // New Wallet Form State
  const [newLabel, setNewLabel] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newAddressType, setNewAddressType] = useState<'Transparent (t-addr)' | 'Shielded (z-addr)'>('Transparent (t-addr)');

  const isLocalDemo = persistenceStatus.state === 'local';
  const hasSimulatedBalances = isLocalDemo && wallets.length > 0 && wallets.every((wallet) => Number.isFinite(wallet.balance));
  const totalVaultBalance = wallets.reduce((acc, wallet) => acc + (wallet.balance ?? 0), 0);
  const canAddWallet = isLocalDemo || userProfile?.role === 'operator' || userProfile?.role === 'admin';
  const canDeleteWallet = isLocalDemo || userProfile?.role === 'admin';

  const safeExplorerUrl = (raw?: string): string => {
    try {
      const parsed = new URL(raw || '');
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : '#';
    } catch {
      return '#';
    }
  };

  const handleCopy = async (address: string, id: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(address);
      } else {
        const el = document.createElement('textarea');
        el.value = address;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setActionError('Unable to copy wallet address to clipboard.');
    }
  };

  const handleSaveWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLabel = newLabel.trim();
    const cleanAddress = newAddress.trim();
    if (!cleanAddress || !cleanLabel) return;
    if (cleanLabel.length > 120) {
      setFormError('Wallet label must be 120 characters or fewer.');
      return;
    }
    if (cleanAddress.length < 10 || cleanAddress.length > 256) {
      setFormError('Wallet address must be between 10 and 256 characters.');
      return;
    }
    setIsSaving(true);
    setFormError(null);
    try {
      await addWallet({
        label: newLabel.trim(),
        asset: 'ZEC',
        network: 'Zcash Mainnet',
        addressType: newAddressType,
        address: newAddress.trim(),
        explorerUrl: `https://zcashblockexplorer.com/address/${encodeURIComponent(newAddress.trim())}`
      });
      setNewLabel('');
      setNewAddress('');
      setIsAddModalOpen(false);
    } catch {
      setFormError('Could not save this wallet address. Check your access and connection, then try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteWallet = async (walletId: string) => {
    setActionError(null);
    try {
      await deleteWallet(walletId);
    } catch {
      setActionError('Could not remove this wallet address. Check your access and connection, then try again.');
    }
  };

  return (
    <div className="space-y-4 font-sans">
      {/* Security Disclaimer Banner */}
      <div className="bg-[#11141a] border border-[#f39200]/30 rounded-xl p-4 flex items-start gap-3.5 text-xs font-sans">
        <Lock className="w-5 h-5 text-[#f39200] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-bold text-white tracking-wide">
            WALLET ADDRESS BOOK (NO CUSTODY OR LIVE MONITORING)
          </div>
          <p className="text-[#8f9cae] leading-relaxed">
            Only public address metadata is stored. Private keys and recovery phrases are not requested.
            No Zcash indexer is connected, so live balances and transaction status are unavailable.
          </p>
        </div>
      </div>

      {/* Header */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-white tracking-wide font-sans flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#f39200]" />
            Saved Wallet Addresses
          </h2>
          <p className="text-xs text-[#8f9cae] mt-0.5">
            Zcash Transparent (t-addr) and Shielded (z-addr) address metadata
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <div className="bg-[#11141a] border border-[#282e3e] px-3.5 py-2 rounded-lg">
            <span className="text-[#8f9cae] text-[10px] block uppercase font-medium">
              {isLocalDemo ? 'Simulated Balance' : 'Live Balance'}
            </span>
            <span className="text-[#8f9cae] font-semibold font-mono text-sm">
              {isLocalDemo && wallets.length === 0
                ? 'No saved addresses'
                : hasSimulatedBalances
                ? `${totalVaultBalance.toFixed(4)} ZEC (~₹${(totalVaultBalance * currentZecPriceInr).toLocaleString('en-IN', { maximumFractionDigits: 0 })} • $${(totalVaultBalance * currentZecPriceUsd).toLocaleString('en-US', { maximumFractionDigits: 0 })})`
                : 'Unavailable'}
            </span>
          </div>

          {canAddWallet && (
            <button
              onClick={() => setIsAddModalOpen(true)}
              className="px-3.5 py-2 bg-[#f39200] hover:bg-[#f89e1b] text-[#11141a] font-bold rounded-md transition-colors flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save Address</span>
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-950/50 p-3 text-xs text-rose-200">
          {actionError}
        </p>
      )}

      {/* Wallets Cards List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {wallets.map((w) => (
          <div
            key={w.id}
            className="bg-[#1a1e28] border border-[#282e3e] hover:border-[#3b4358] rounded-xl p-4 text-xs space-y-3 relative shadow-sm transition-all"
          >
            <div className="flex items-start justify-between">
              <div>
                <span className="text-sm font-bold text-white block">
                  {w.label}
                </span>
                <span className="text-[11px] text-[#8f9cae]">
                  {w.network} • {w.addressType}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] px-2 py-0.5 rounded-md border border-[#8f9cae]/30 bg-[#11141a] text-[#8f9cae] font-semibold">
                  ADDRESS SAVED
                </span>
                {canDeleteWallet && (
                  <button
                    onClick={() => void handleDeleteWallet(w.id)}
                    className="p-1 hover:text-rose-400 text-[#5d6675] rounded transition-colors"
                    title="Remove this saved address"
                    aria-label={`Remove ${w.label}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Address Box */}
            <div className="p-2.5 bg-[#11141a] border border-[#282e3e] rounded-md flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#e6ebf5] break-all select-all font-mono">
                {w.address}
              </span>
              <button
                onClick={() => handleCopy(w.address, w.id)}
                className="p-1 hover:text-[#f39200] text-[#8f9cae] shrink-0"
                title="Copy Address"
              >
                {copiedId === w.id ? <Check className="w-4 h-4 text-[#00c087]" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>

            <div className="pt-2 border-t border-[#282e3e] text-[11px] text-[#8f9cae]">
              {hasSimulatedBalances
                ? `Simulated demo balance: ${w.balance?.toFixed(4)} ZEC. No live chain data is available.`
                : 'Live balance and transaction status are unavailable; no chain indexer is connected.'}
            </div>

            {/* Link */}
            <div className="pt-2 border-t border-[#282e3e] flex justify-end">
              <a
                href={safeExplorerUrl(w.explorerUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-[#f39200] hover:underline font-semibold flex items-center gap-1"
              >
                <span>View On-Chain Explorer</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        ))}
      </div>

      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs select-none">
          <div className="w-full max-w-md bg-[#1a1e28] border border-[#282e3e] rounded-xl p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#282e3e] pb-3 mb-4">
              <h3 className="text-sm font-bold text-white uppercase font-sans">
                Track External Wallet Address
              </h3>
              <button onClick={() => setIsAddModalOpen(false)} className="text-[#8f9cae] hover:text-white">✕</button>
            </div>

            <form onSubmit={handleSaveWallet} className="space-y-3 font-sans text-xs">
              {formError && (
                <p role="alert" className="rounded border border-rose-500/40 bg-rose-950/50 p-2 text-rose-200">
                  {formError}
                </p>
              )}
              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">Label</label>
                <input
                  type="text"
                  required
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="e.g. Ledger Flex Cold Vault / Safe"
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white focus:border-[#f39200] outline-hidden"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">Address Type</label>
                <select
                  value={newAddressType}
                  onChange={(e) => setNewAddressType(
                    e.target.value === 'Shielded (z-addr)'
                      ? 'Shielded (z-addr)'
                      : 'Transparent (t-addr)',
                  )}
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white font-mono focus:border-[#f39200] outline-hidden cursor-pointer"
                >
                  <option value="Transparent (t-addr)">Transparent (t-addr)</option>
                  <option value="Shielded (z-addr)">Shielded (z-addr / Unified)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">Zcash Public Address</label>
                <input
                  type="text"
                  required
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  placeholder="t1... or u1..."
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white font-mono focus:border-[#f39200] outline-hidden"
                />
              </div>

              <div className="p-3 bg-[#11141a] border border-[#282e3e] rounded-lg text-[11px] text-[#8f9cae]">
                Only public address metadata is saved. Balance polling and transaction monitoring are not configured. Never enter private keys or recovery phrases.
              </div>

              <div className="pt-3 border-t border-[#282e3e] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 border border-[#282e3e] bg-[#11141a] rounded-md text-white hover:bg-[#222736]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 bg-[#f39200] text-[#11141a] font-bold rounded-md hover:bg-[#f89e1b] transition-colors"
                >
                  {isSaving ? 'Saving…' : 'Save Address'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
