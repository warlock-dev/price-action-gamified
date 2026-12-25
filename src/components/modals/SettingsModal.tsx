import { clearCloudTrades } from '../../firebase/cloudSync';
import React, { useEffect, useState } from 'react';
import { RotateCcw, Settings, X } from 'lucide-react';
import { useTradingStore } from '../../store/useTradingStore';
import { CurrencyCode, FillAssumption } from '../../types/trading';

export const SettingsModal: React.FC = () => {
  const open = useTradingStore((s) => s.settingsModalOpen);
  const setOpen = useTradingStore((s) => s.setSettingsModalOpen);
  const account = useTradingStore((s) => s.account);
  const updateAccountSettings = useTradingStore((s) => s.updateAccountSettings);
  const resetAccount = useTradingStore((s) => s.resetAccount);

  const [startingBalance, setStartingBalance] = useState(String(account.startingBalance));
  const [currency, setCurrency] = useState<CurrencyCode>(account.currency);
  const [defaultRiskPercent, setDefaultRiskPercent] = useState(String(account.defaultRiskPercent));
  const [commission, setCommission] = useState(String(account.commissionPerOrder));
  const [slippage, setSlippage] = useState(String(account.slippagePoints));
  const [fillAssumption, setFillAssumption] = useState<FillAssumption>(account.fillAssumption);

  useEffect(() => {
    if (open) {
      setStartingBalance(String(account.startingBalance));
      setCurrency(account.currency);
      setDefaultRiskPercent(String(account.defaultRiskPercent));
      setCommission(String(account.commissionPerOrder));
      setSlippage(String(account.slippagePoints));
      setFillAssumption(account.fillAssumption);
    }
  }, [open, account]);

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateAccountSettings({
      startingBalance: Math.max(100, Number(startingBalance) || 100000),
      currency,
      defaultRiskPercent: Math.max(0.1, Math.min(25, Number(defaultRiskPercent) || 1)),
      commissionPerOrder: Math.max(0, Number(commission) || 0),
      slippagePoints: Math.max(0, Number(slippage) || 0),
      fillAssumption,
    });
    setOpen(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSave}
        className="w-full max-w-md bg-[#1e222d] border border-[#363c4e] rounded-lg shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#2a2e39] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#5b8cff]" />
            <h2 className="text-[13px] font-semibold text-[#e2e8f0]">
              Account & Simulator Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 rounded text-[#787b86] hover:text-[#e2e8f0] hover:bg-[#2a2e39]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 text-[11.5px]">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[#9ca3af] mb-1">Starting Capital</label>
              <input
                type="number"
                min={100}
                value={startingBalance}
                onChange={(e) => setStartingBalance(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-[#131722] border border-[#2a2e39] focus:border-[#2962ff] font-mono text-[#e2e8f0] outline-none"
              />
            </div>
            <div>
              <label className="block text-[#9ca3af] mb-1">Display Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full px-2.5 py-1.5 rounded bg-[#131722] border border-[#2a2e39] text-[#e2e8f0] outline-none"
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[#9ca3af] mb-1">Default Risk %</label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                max="25"
                value={defaultRiskPercent}
                onChange={(e) => setDefaultRiskPercent(e.target.value)}
                className="w-full px-2 py-1.5 rounded bg-[#131722] border border-[#2a2e39] font-mono text-[#e2e8f0] outline-none"
              />
            </div>
            <div>
              <label className="block text-[#9ca3af] mb-1">Fee / Fill</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={commission}
                onChange={(e) => setCommission(e.target.value)}
                className="w-full px-2 py-1.5 rounded bg-[#131722] border border-[#2a2e39] font-mono text-[#e2e8f0] outline-none"
              />
            </div>
            <div>
              <label className="block text-[#9ca3af] mb-1">Slippage (pts)</label>
              <input
                type="number"
                step="0.05"
                min="0"
                value={slippage}
                onChange={(e) => setSlippage(e.target.value)}
                className="w-full px-2 py-1.5 rounded bg-[#131722] border border-[#2a2e39] font-mono text-[#e2e8f0] outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[#9ca3af] mb-1.5">
              Intra-Bar Conflict Assumption (SL & TP in same candle)
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFillAssumption('conservative')}
                className={`p-2 rounded border text-left transition-colors ${
                  fillAssumption === 'conservative'
                    ? 'border-[#2962ff] bg-[#2962ff]/12 text-[#e2e8f0]'
                    : 'border-[#2a2e39] bg-[#131722] text-[#9ca3af]'
                }`}
              >
                <div className="font-semibold text-[11px]">Conservative (Default)</div>
                <div className="text-[10px] text-[#787b86]">Assumes Stop Loss fills first</div>
              </button>
              <button
                type="button"
                onClick={() => setFillAssumption('optimistic')}
                className={`p-2 rounded border text-left transition-colors ${
                  fillAssumption === 'optimistic'
                    ? 'border-[#2962ff] bg-[#2962ff]/12 text-[#e2e8f0]'
                    : 'border-[#2a2e39] bg-[#131722] text-[#9ca3af]'
                }`}
              >
                <div className="font-semibold text-[11px]">Optimistic</div>
                <div className="text-[10px] text-[#787b86]">Assumes Take Profit fills first</div>
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-[#2a2e39] flex items-center justify-between">
            <span className="text-[10.5px] text-[#787b86]">
              Clears open positions, orders & trade history
            </span>
            <button
              type="button"
              onClick={async () => {
                if (!window.confirm('Delete all trade history, on this device and in the cloud?')) return;
                try {
                  await clearCloudTrades();
                } catch {
                  useTradingStore.getState().pushToast('Cloud trades could not be cleared. Local ledger reset.', 'warning');
                }
                resetAccount({
                  startingBalance: Math.max(100, Number(startingBalance) || 100000),
                  currency,
                });
                setOpen(false);
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#ef5350]/15 hover:bg-[#ef5350]/25 text-[#f87171] text-[11px] font-medium"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Ledger
            </button>
          </div>
        </div>

        <div className="px-4 py-2.5 border-t border-[#2a2e39] bg-[#1a1e28] flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="px-3 py-1.5 rounded text-[11.5px] text-[#9ca3af] hover:text-[#e2e8f0] hover:bg-[#2a2e39]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white text-[11.5px] font-medium"
          >
            Save Settings
          </button>
        </div>
      </form>
    </div>
  );
};
