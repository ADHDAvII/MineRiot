import React, { useState } from 'react';
import { Check, Copy, LockKeyhole, Wallet } from 'lucide-react';
import type { MiningReward, WalletRecord } from '../../types/mineriot';

interface FinancialLedgerProps {
  rewards: MiningReward[];
  wallets: WalletRecord[];
  zecPriceInr: number;
}

const truncate = (value: string): string =>
  value.length > 23 ? `${value.slice(0, 11)}…${value.slice(-8)}` : value;

export const FinancialLedger: React.FC<FinancialLedgerProps> = ({ rewards, wallets, zecPriceInr }) => {
  const [copiedAddress, setCopiedAddress] = useState<string | null>(null);
  const [copyError, setCopyError] = useState('');
  const transparentWallet = wallets.find(wallet => wallet.addressType.startsWith('Transparent'));
  const shieldedWallet = wallets.find(wallet => wallet.addressType.startsWith('Shielded'));

  const copyAddress = async (wallet: WalletRecord) => {
    setCopyError('');
    try {
      await navigator.clipboard.writeText(wallet.address);
      setCopiedAddress(wallet.id);
      window.setTimeout(() => setCopiedAddress(null), 1800);
    } catch {
      setCopyError('Clipboard access is unavailable in this browser context.');
    }
  };

  return (
    <section className="noc-panel" aria-labelledby="financial-ledger-title">
      <div className="noc-panel-heading">
        <div>
          <div className="noc-kicker">NON-CUSTODIAL · NO CHAIN INDEXER CONNECTED</div>
          <h2 id="financial-ledger-title"><Wallet size={15} /> Address book &amp; payout ledger</h2>
        </div>
        <span className="noc-outline-tag"><LockKeyhole size={12} /> READ-ONLY · UNVERIFIED</span>
      </div>

      <div className="noc-wallet-summary">
        {[transparentWallet, shieldedWallet].map((wallet, index) => (
          <div className="noc-wallet-item" key={wallet?.id ?? `wallet-${index}`}>
            <span className="noc-label">{index === 0 ? 'TRANSPARENT ADDRESS' : 'SHIELDED ADDRESS'}</span>
            {wallet ? (
              <>
                <code title={wallet.address}>{truncate(wallet.address)}</code>
                <button type="button" className="noc-copy-button" onClick={() => void copyAddress(wallet)} aria-label={`Copy ${index === 0 ? 'transparent' : 'shielded'} address`}>
                  {copiedAddress === wallet.id ? <Check size={13} /> : <Copy size={13} />}
                  {copiedAddress === wallet.id ? 'COPIED' : 'COPY'}
                </button>
                <small>Saved metadata only · balance unavailable · not chain-verified</small>
              </>
            ) : <small>No address metadata is configured.</small>}
          </div>
        ))}
      </div>
      {copyError && <p className="noc-inline-warning" role="alert">{copyError}</p>}

      <div className="noc-table-scroll">
        <table className="noc-table">
          <caption className="sr-only">Payout records are stored or sample records and are not blockchain verified.</caption>
          <thead>
            <tr><th>TIMESTAMP</th><th>POOL / SOURCE</th><th>HEIGHT</th><th>TXID</th><th>AMOUNT</th><th>VALUE AT ENTRY</th><th>RECORD STATE</th></tr>
          </thead>
          <tbody>
            {rewards.length === 0 ? (
              <tr><td colSpan={7} className="noc-table-empty">No payout records are available. No wallet indexer is connected.</td></tr>
            ) : rewards.slice(0, 8).map(reward => (
              <tr key={reward.id}>
                <td>{reward.timestamp}</td>
                <td>{reward.minerOrigin}</td>
                <td>{reward.blockHeight.toLocaleString('en-IN')}</td>
                <td><code title={reward.payoutTxId}>{truncate(reward.payoutTxId)}</code></td>
                <td>{reward.amount.toFixed(6)} ZEC</td>
                <td>₹{(reward.fiatValueInr || reward.amount * zecPriceInr).toFixed(2)}</td>
                <td><span className="noc-state-pill">{reward.status} · UNVERIFIED</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="noc-footnote">Any displayed demo entries are synthetic. Saved records do not confirm a payout, transaction, balance, or ownership.</p>
    </section>
  );
};
