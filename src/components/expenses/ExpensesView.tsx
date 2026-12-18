import React, { useState } from 'react';
import { useMineriot } from '../../context/MineriotContext';
import { useAuth } from '../../context/AuthContext';
import { 
  Zap, 
  DollarSign, 
  Plus, 
  Download, 
  FileText, 
  Sliders, 
  Clock, 
  Building,
  CheckCircle,
  AlertCircle
} from 'lucide-react';
import { OperatingExpense } from '../../types/mineriot';
import {
  calculateMonthlyElectricityCostInr,
  MONTHLY_PROJECTION_DAYS,
} from '../../services/electricityCosts';

export const ExpensesView: React.FC = () => {
  const { 
    expenses, 
    addExpense, 
    electricityConfig, 
    updateElectricityConfig, 
    totalPowerWatts,
    dailyElectricityCostInr,
    persistenceStatus,
  } = useMineriot();
  const { userProfile } = useAuth();

  // Modals state
  const [isAddExpenseModalOpen, setIsAddExpenseModalOpen] = useState(false);
  const [isEditTariffModalOpen, setIsEditTariffModalOpen] = useState(false);
  const [isSavingExpense, setIsSavingExpense] = useState(false);
  const [isSavingTariff, setIsSavingTariff] = useState(false);
  const [expenseError, setExpenseError] = useState<string | null>(null);
  const [tariffError, setTariffError] = useState<string | null>(null);

  // New expense form
  const [newExpForm, setNewExpForm] = useState<Omit<OperatingExpense, 'id'>>({
    date: new Date().toISOString().slice(0, 10),
    category: 'ELECTRICITY',
    title: '',
    amountInr: 0,
    vendor: '',
    invoiceRef: '',
    notes: '',
  });

  // Tariff form
  const [tariffForm, setTariffForm] = useState({
    provider: electricityConfig.provider,
    facilityLocation: electricityConfig.facilityLocation,
    tariffPerKwhInr: electricityConfig.tariffPerKwhInr,
    fixedMonthlyChargesInr: electricityConfig.fixedMonthlyChargesInr,
    dutyTaxPct: electricityConfig.dutyTaxPct,
  });

  const capexTotal = expenses
    .filter(e => e.category === 'HARDWARE' || e.category === 'COOLING_VENTILATION')
    .reduce((acc, e) => acc + e.amountInr, 0);

  const opexTotal = expenses
    .filter(e => e.category === 'ELECTRICITY' || e.category === 'INTERNET_NETWORK' || e.category === 'FACILITY_MAINTENANCE')
    .reduce((acc, e) => acc + e.amountInr, 0);

  // Power economics
  const kwhPerDay = ((totalPowerWatts / 1000) * 24);
  const projectedMonthlyKwh = kwhPerDay * MONTHLY_PROJECTION_DAYS;
  const projectedMonthlyBill = calculateMonthlyElectricityCostInr(totalPowerWatts, electricityConfig);

  const canWriteRecords =
    persistenceStatus.state === 'local' ||
    userProfile?.role === 'operator' ||
    userProfile?.role === 'admin';
  const isTariffConfigured =
    electricityConfig.provider !== 'Not configured' &&
    Boolean(electricityConfig.facilityLocation.trim());

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = newExpForm.title.trim();
    const cleanVendor = newExpForm.vendor.trim();
    if (!cleanTitle || !cleanVendor || !Number.isFinite(newExpForm.amountInr) || newExpForm.amountInr < 0) return;
    setIsSavingExpense(true);
    setExpenseError(null);
    try {
      await addExpense({
        ...newExpForm,
        title: cleanTitle,
        vendor: cleanVendor,
        invoiceRef: newExpForm.invoiceRef.trim(),
        notes: newExpForm.notes.trim(),
      });
      setIsAddExpenseModalOpen(false);
      setNewExpForm({
        date: new Date().toISOString().slice(0, 10),
        category: 'ELECTRICITY',
        title: '',
        amountInr: 0,
        vendor: '',
        invoiceRef: '',
        notes: '',
      });
    } catch {
      setExpenseError('Could not save this expense. Check your access and connection, then try again.');
    } finally {
      setIsSavingExpense(false);
    }
  };

  const handleSaveTariff = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingTariff(true);
    setTariffError(null);
    try {
      await updateElectricityConfig({
        provider: tariffForm.provider.trim(),
        facilityLocation: tariffForm.facilityLocation.trim(),
        tariffPerKwhInr: Number(tariffForm.tariffPerKwhInr),
        fixedMonthlyChargesInr: Number(tariffForm.fixedMonthlyChargesInr),
        dutyTaxPct: Number(tariffForm.dutyTaxPct),
      });
      setIsEditTariffModalOpen(false);
    } catch {
      setTariffError('Could not save the tariff configuration. Check your access and connection, then try again.');
    } finally {
      setIsSavingTariff(false);
    }
  };

  const escapeCsvCell = (val: unknown): string => {
    const raw = String(val ?? '');
    const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${neutralized.replace(/"/g, '""')}"`;
  };

  const handleExportExpensesCsv = () => {
    const headers = 'Expense_ID,Date,Category,Title,Amount_INR,Vendor,Invoice_Ref,Notes\n';
    const rows = expenses.map(e =>
      [e.id, e.date, e.category, e.title, e.amountInr, e.vendor, e.invoiceRef, e.notes]
        .map(escapeCsvCell)
        .join(',')
    ).join('\n');

    const blob = new Blob([headers + rows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MINERIOT_OPEX_Ledger_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-4 font-sans">
      {/* Header */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-white tracking-wide font-sans flex items-center gap-2">
            <Zap className="w-4 h-4 text-[#f39200]" />
            Electricity Management & Operating Costs
          </h2>
          <p className="text-xs text-[#8f9cae] mt-0.5">
            Provider: {electricityConfig.provider} • Location: {electricityConfig.facilityLocation || 'Not configured'}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            onClick={handleExportExpensesCsv}
            className="px-3.5 py-2 bg-[#11141a] border border-[#282e3e] hover:border-[#f39200] text-xs font-sans text-white hover:text-[#f39200] rounded-md transition-colors flex items-center gap-1.5"
            title="Download full OPEX ledger in CSV"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          {canWriteRecords && (
            <>
              <button
                onClick={() => {
                  setTariffError(null);
                  setTariffForm({
                    provider: electricityConfig.provider,
                    facilityLocation: electricityConfig.facilityLocation,
                    tariffPerKwhInr: electricityConfig.tariffPerKwhInr,
                    fixedMonthlyChargesInr: electricityConfig.fixedMonthlyChargesInr,
                    dutyTaxPct: electricityConfig.dutyTaxPct,
                  });
                  setIsEditTariffModalOpen(true);
                }}
                className="px-3.5 py-2 bg-[#11141a] border border-[#282e3e] hover:border-[#f39200] text-white hover:text-[#f39200] rounded-md transition-colors flex items-center gap-1.5"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Configure Tariff</span>
              </button>

              <button
                onClick={() => {
                  setExpenseError(null);
                  setIsAddExpenseModalOpen(true);
                }}
                className="px-3.5 py-2 bg-[#f39200] hover:bg-[#f89e1b] text-[#11141a] font-bold rounded-md transition-colors flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Log Expense Record</span>
              </button>
            </>
          )}
        </div>
      </div>

      {!isTariffConfigured && (
        <p role="status" className="rounded-lg border border-amber-400/40 bg-amber-950/30 p-3 text-xs text-amber-200">
          Site tariff details are incomplete. Confirm the provider, facility location, energy rate, and fixed charges before treating cost or profitability estimates as decision-ready.
        </p>
      )}

      {/* Electricity Telemetry Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-lg p-3.5 shadow-sm">
          <div className="text-[10px] text-[#8f9cae] uppercase">Configured Tariff Rate</div>
          <div className="text-2xl font-bold font-mono text-white mt-1">
            ₹{electricityConfig.tariffPerKwhInr} <span className="text-xs text-[#8f9cae]">/ kWh</span>
          </div>
          <div className="text-[11px] text-[#8f9cae] mt-0.5">
            + {electricityConfig.dutyTaxPct}% State Duty & Taxes
          </div>
        </div>

        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-lg p-3.5 shadow-sm">
          <div className="text-[10px] text-[#8f9cae] uppercase">Daily Power Burn</div>
          <div className="text-2xl font-bold font-mono text-[#f39200] mt-1">
            {kwhPerDay.toFixed(1)} <span className="text-xs text-[#8f9cae]">kWh / day</span>
          </div>
          <div className="text-[11px] text-[#8f9cae] mt-0.5">
            Continuous ~{totalPowerWatts}W fleet draw
          </div>
        </div>

        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-lg p-3.5 shadow-sm">
          <div className="text-[10px] text-[#8f9cae] uppercase">Daily Electricity Cost</div>
          <div className="text-2xl font-bold font-mono text-rose-400 mt-1">
            ₹{dailyElectricityCostInr} <span className="text-xs text-[#8f9cae]">INR</span>
          </div>
          <div className="text-[11px] text-[#8f9cae] mt-0.5">
            Amortized ~₹{(dailyElectricityCostInr / 24).toFixed(1)} / hour
          </div>
        </div>

        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-lg p-3.5 shadow-sm">
          <div className="text-[10px] text-[#8f9cae] uppercase">Projected Monthly Bill</div>
          <div className="text-2xl font-bold font-mono text-white mt-1">
            ₹{projectedMonthlyBill.toFixed(0)} <span className="text-xs text-[#8f9cae]">INR</span>
          </div>
          <div className="text-[11px] text-[#8f9cae] mt-0.5">
            Incl. ₹{electricityConfig.fixedMonthlyChargesInr} demand charge
          </div>
        </div>
      </div>

      {/* Meter Reading Sub-Card */}
      <div className="bg-[#11141a] border border-[#282e3e] rounded-xl p-3.5 text-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Building className="w-4 h-4 text-[#f39200]" />
          <div>
            <span className="text-white font-bold">DIGITAL ENERGY METER READING:</span>{' '}
            <span className="text-[#00c087] font-bold font-mono">{electricityConfig.meterReadingKwh} kWh</span>
            <span className="text-[#8f9cae] text-[11px] ml-2">
              (Recorded: {electricityConfig.meterLastRecorded})
            </span>
          </div>
        </div>
        <span className="text-[11px] text-[#8f9cae]">Dedicated Commercial Sub-panel #02</span>
      </div>

      {/* CAPEX vs OPEX Financial Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 space-y-2 shadow-sm">
          <div className="flex justify-between border-b border-[#282e3e] pb-2">
            <span className="text-xs font-bold text-white uppercase">TOTAL HARDWARE CAPEX INVESTMENT</span>
            <span className="text-sm font-bold text-[#f39200] font-mono">₹{capexTotal.toLocaleString('en-IN')}</span>
          </div>
          <p className="text-[11px] text-[#8f9cae] leading-relaxed">
            Covers 2x Antminer Z15 Pro ASICs, APW12 PSUs, 5kVA online pure sine inverter/stabilizer, and sound-dampened ventilation ducting.
          </p>
        </div>

        <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 space-y-2 shadow-sm">
          <div className="flex justify-between border-b border-[#282e3e] pb-2">
            <span className="text-xs font-bold text-white uppercase">CUMULATIVE OPERATIONAL OPEX</span>
            <span className="text-sm font-bold text-amber-400 font-mono">₹{opexTotal.toLocaleString('en-IN')}</span>
          </div>
          <p className="text-[11px] text-[#8f9cae] leading-relaxed">
            Covers ongoing UPPCL electricity charges, dual-fiber redundant internet connections, and regular maintenance consumables.
          </p>
        </div>
      </div>

      {/* Expenses Ledger Table */}
      <div className="bg-[#1a1e28] border border-[#282e3e] rounded-xl p-4 shadow-sm">
        <div className="flex items-center justify-between border-b border-[#282e3e] pb-3 mb-3">
          <h3 className="text-xs font-bold text-white uppercase tracking-wider font-sans">
            Recorded Invoices & Operational Expenses ({expenses.length})
          </h3>
          <span className="text-[11px] text-[#8f9cae]">
            Accounting & Tax Audit Trail
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-[#282e3e] text-[10px] text-[#8f9cae] uppercase">
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Description</th>
                <th className="py-2.5 px-3">Vendor</th>
                <th className="py-2.5 px-3">Invoice Ref</th>
                <th className="py-2.5 px-3 text-right">Amount (INR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#282e3e]">
              {expenses.map((e) => (
                <tr key={e.id} className="hover:bg-[#1f2430] transition-colors">
                  <td className="py-3 px-3 text-white whitespace-nowrap">
                    {e.date}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className="px-2 py-0.5 text-[10px] border border-[#282e3e] bg-[#11141a] text-[#8f9cae] rounded uppercase font-sans">
                      {e.category.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-medium text-white font-sans">
                    {e.title}
                  </td>
                  <td className="py-3 px-3 text-[#8f9cae] font-sans">
                    {e.vendor}
                  </td>
                  <td className="py-3 px-3 text-[#8f9cae]">
                    {e.invoiceRef}
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-rose-400 whitespace-nowrap font-mono">
                    ₹{e.amountInr.toLocaleString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Log Expense Modal */}
      {isAddExpenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs select-none">
          <div className="w-full max-w-lg bg-[#1a1e28] border border-[#282e3e] rounded-xl p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#282e3e] pb-3 mb-4">
              <h3 className="text-sm font-bold text-white uppercase font-sans">
                Log Operating / Capital Expense
              </h3>
              <button onClick={() => setIsAddExpenseModalOpen(false)} className="text-[#8f9cae] hover:text-white">✕</button>
            </div>

            <form onSubmit={handleSaveExpense} className="space-y-3 font-sans text-xs">
              {expenseError && (
                <p role="alert" className="rounded border border-rose-500/40 bg-rose-950/50 p-2 text-rose-200">
                  {expenseError}
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">Date</label>
                  <input
                    type="date"
                    value={newExpForm.date}
                    onChange={(e) => setNewExpForm({ ...newExpForm, date: e.target.value })}
                    className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white outline-hidden"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">Category</label>
                  <select
                    value={newExpForm.category}
                    onChange={(e) => setNewExpForm({ ...newExpForm, category: e.target.value as OperatingExpense['category'] })}
                    className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white outline-hidden"
                  >
                    <option value="ELECTRICITY">ELECTRICITY</option>
                    <option value="HARDWARE">HARDWARE</option>
                    <option value="COOLING_VENTILATION">COOLING & VENTILATION</option>
                    <option value="INTERNET_NETWORK">INTERNET & NETWORK</option>
                    <option value="FACILITY_MAINTENANCE">FACILITY MAINTENANCE</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">Expense Title</label>
                <input
                  type="text"
                  maxLength={200}
                  placeholder="e.g. Intake Air Filter Replacement"
                  value={newExpForm.title}
                  onChange={(e) => setNewExpForm({ ...newExpForm, title: e.target.value })}
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white outline-hidden"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">Amount (INR ₹)</label>
                  <input
                    type="number"
                    min="0"
                    max="1000000000"
                    step="0.01"
                    value={newExpForm.amountInr || ''}
                    onChange={(e) => setNewExpForm({ ...newExpForm, amountInr: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white font-mono outline-hidden"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">Vendor / Store</label>
                  <input
                    type="text"
                    maxLength={150}
                    placeholder="e.g. Prayagraj Electricals"
                    value={newExpForm.vendor}
                    onChange={(e) => setNewExpForm({ ...newExpForm, vendor: e.target.value })}
                    className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white outline-hidden"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">Invoice Reference / Bill #</label>
                <input
                  type="text"
                  maxLength={100}
                  placeholder="e.g. INV-2026-991"
                  value={newExpForm.invoiceRef}
                  onChange={(e) => setNewExpForm({ ...newExpForm, invoiceRef: e.target.value })}
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white outline-hidden"
                />
              </div>

              <div className="pt-3 border-t border-[#282e3e] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsAddExpenseModalOpen(false)}
                  className="px-4 py-2 border border-[#282e3e] bg-[#11141a] rounded-md text-white hover:bg-[#222736]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingExpense}
                  className="px-4 py-2 bg-[#f39200] text-[#11141a] font-bold rounded-md hover:bg-[#f89e1b] disabled:opacity-60"
                >
                  {isSavingExpense ? 'Saving…' : 'Commit Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Tariff Modal */}
      {isEditTariffModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs select-none">
          <div className="w-full max-w-md bg-[#1a1e28] border border-[#282e3e] rounded-xl p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#282e3e] pb-3 mb-4">
              <h3 className="text-sm font-bold text-white uppercase font-sans">
                Configure Electricity Tariff Parameters
              </h3>
              <button onClick={() => setIsEditTariffModalOpen(false)} className="text-[#8f9cae] hover:text-white">✕</button>
            </div>

            <form onSubmit={handleSaveTariff} className="space-y-3 font-sans text-xs">
              {tariffError && (
                <p role="alert" className="rounded border border-rose-500/40 bg-rose-950/50 p-2 text-rose-200">
                  {tariffError}
                </p>
              )}
              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">
                  Electricity Provider
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={tariffForm.provider === 'Not configured' ? '' : tariffForm.provider}
                  onChange={(e) => setTariffForm({ ...tariffForm, provider: e.target.value })}
                  placeholder="Enter the provider shown on your bill"
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white outline-hidden"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">
                  Facility Location
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={tariffForm.facilityLocation}
                  onChange={(e) => setTariffForm({ ...tariffForm, facilityLocation: e.target.value })}
                  placeholder="Enter the facility location"
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white outline-hidden"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">
                  Energy Rate (₹ / kWh)
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="100000"
                  value={tariffForm.tariffPerKwhInr}
                  onChange={(e) => setTariffForm({ ...tariffForm, tariffPerKwhInr: parseFloat(e.target.value) || 0 })}
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white font-mono outline-hidden"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">
                  Fixed Monthly Demand Charge (₹)
                </label>
                <input
                  type="number"
                  value={tariffForm.fixedMonthlyChargesInr}
                  onChange={(e) => setTariffForm({ ...tariffForm, fixedMonthlyChargesInr: parseFloat(e.target.value) || 0 })}
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white font-mono outline-hidden"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#8f9cae] mb-1 uppercase font-semibold">
                  Electricity Duty & Surcharges (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={tariffForm.dutyTaxPct}
                  onChange={(e) => setTariffForm({ ...tariffForm, dutyTaxPct: parseFloat(e.target.value) || 0 })}
                  className="w-full px-3 py-2 bg-[#11141a] border border-[#282e3e] rounded-md text-white font-mono outline-hidden"
                  required
                />
              </div>

              <div className="pt-3 border-t border-[#282e3e] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsEditTariffModalOpen(false)}
                  className="px-4 py-2 border border-[#282e3e] bg-[#11141a] rounded-md text-white hover:bg-[#222736]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingTariff}
                  className="px-4 py-2 bg-[#f39200] text-[#11141a] font-bold rounded-md hover:bg-[#f89e1b] disabled:opacity-60"
                >
                  {isSavingTariff ? 'Saving…' : 'Save Tariff'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
