import React, { useMemo } from 'react';
import { ChevronDown, ChevronUp, Download, X } from 'lucide-react';
import { BottomTab, useTradingStore } from '../../store/useTradingStore';
import {
  computeAnalyticsMetrics,
  exportEquityCurveToCsv,
  exportTradesToCsv,
} from '../../engine/analytics';
import {
  formatMoney,
  formatPercent,
  formatPrice,
  formatTimestamp,
} from '../../utils/format';

export const BottomDrawer: React.FC<{ mobileOpen?: boolean; onMobileClose?: () => void }> = ({
  mobileOpen = false,
  onMobileClose,
}) => {
  const open = useTradingStore((s) => s.bottomDrawerOpen);
  const setOpen = useTradingStore((s) => s.setBottomDrawerOpen);
  const tab = useTradingStore((s) => s.bottomTab);
  const setTab = useTradingStore((s) => s.setBottomTab);
  const positions = useTradingStore((s) => s.positions);
  const orders = useTradingStore((s) => s.orders);
  const closedTrades = useTradingStore((s) => s.closedTrades);
  const equityCurve = useTradingStore((s) => s.equityCurve);
  const account = useTradingStore((s) => s.account);
  const timezone = useTradingStore((s) => s.timezone);
  const precision = useTradingStore((s) => s.datasetMeta.pricePrecision);

  const moveSlToBreakeven = useTradingStore((s) => s.moveSlToBreakeven);
  const partialClosePosition = useTradingStore((s) => s.partialClosePosition);
  const closePosition = useTradingStore((s) => s.closePosition);
  const closeAllPositions = useTradingStore((s) => s.closeAllPositions);
  const cancelOrder = useTradingStore((s) => s.cancelOrder);

  const pendingOrders = useMemo(() => orders.filter((o) => o.status === 'pending'), [orders]);
  const metrics = useMemo(
    () => computeAnalyticsMetrics(closedTrades, account.startingBalance, equityCurve),
    [closedTrades, account.startingBalance, equityCurve]
  );

  const tabs: Array<{ id: BottomTab; label: string; badge?: number }> = [
    { id: 'positions', label: 'Open Positions', badge: positions.length || undefined },
    { id: 'orders', label: 'Pending Orders', badge: pendingOrders.length || undefined },
    { id: 'history', label: 'Trade History', badge: closedTrades.length || undefined },
    { id: 'analytics', label: 'Analytics' },
  ];

  return (
    <>
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 bg-black/60 z-40"
          onClick={onMobileClose}
        />
      )}
      <section
        className={`${
          mobileOpen
            ? 'fixed inset-x-0 bottom-14 z-50 h-[66vh] rounded-t-xl border-t border-[#363c4e] shadow-2xl flex'
            : `hidden md:flex ${open ? 'h-[215px]' : 'h-8'} border-t border-[#2a2e39]`
        } shrink-0 bg-[#1e222d] flex-col transition-all duration-150 md:z-20`}
      >
      {/* Tab Bar */}
      <div className="h-8 shrink-0 px-2 flex items-center justify-between border-b border-[#2a2e39] bg-[#1a1e28]">
        <div className="flex items-center gap-0.5 h-full">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`h-full px-3 flex items-center gap-1.5 text-[11px] font-medium border-b-2 transition-colors ${
                tab === t.id && open
                  ? 'border-[#2962ff] text-[#e2e8f0]'
                  : 'border-transparent text-[#787b86] hover:text-[#d1d4dc]'
              }`}
            >
              <span>{t.label}</span>
              {t.badge !== undefined && (
                <span className="px-1.5 py-0.2 rounded-full bg-[#2a2e39] text-[#d1d4dc] text-[10px] font-mono">
                  {t.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {tab === 'positions' && positions.length > 0 && open && (
            <button
              onClick={closeAllPositions}
              className="px-2 py-0.5 rounded bg-[#ef5350]/15 hover:bg-[#ef5350]/25 text-[#f87171] text-[10.5px] font-medium transition-colors"
            >
              Close All
            </button>
          )}
          {(tab === 'history' || tab === 'analytics') && open && (
            <>
              <button
                onClick={() => exportTradesToCsv(closedTrades)}
                disabled={closedTrades.length === 0}
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#252936] hover:bg-[#363c4e] text-[#d1d4dc] text-[10.5px] disabled:opacity-40"
              >
                <Download className="w-3 h-3" />
                <span>Trades CSV</span>
              </button>
              <button
                onClick={() => exportEquityCurveToCsv(equityCurve)}
                disabled={equityCurve.length === 0}
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#252936] hover:bg-[#363c4e] text-[#d1d4dc] text-[10.5px] disabled:opacity-40"
              >
                <Download className="w-3 h-3" />
                <span>Equity CSV</span>
              </button>
            </>
          )}
          <button
            onClick={() => (mobileOpen && onMobileClose ? onMobileClose() : setOpen(!open))}
            title={mobileOpen ? 'Close Journal' : open ? 'Collapse drawer' : 'Expand drawer'}
            className="p-1 rounded text-[#787b86] hover:text-[#e2e8f0] hover:bg-[#2a2e39]"
          >
            {mobileOpen ? (
              <X className="w-4 h-4" />
            ) : open ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Tab Content */}
      {(open || mobileOpen) && (
        <div className="flex-1 overflow-auto min-h-0">
          {/* 1. Open Positions */}
          {tab === 'positions' && (
            positions.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[#5d606b] text-[11.5px]">
                No open positions. Execute a Market order or place an order from a Risk:Reward box.
              </div>
            ) : (
              <table className="w-full text-[11px] font-mono tabular-nums border-collapse">
                <thead className="sticky top-0 bg-[#1a1e28] text-[#787b86] font-sans text-[10.5px] text-left">
                  <tr className="border-b border-[#2a2e39]">
                    <th className="px-3 py-1.5 font-medium">Side</th>
                    <th className="px-3 py-1.5 font-medium">Qty</th>
                    <th className="px-3 py-1.5 font-medium">Entry</th>
                    <th className="px-3 py-1.5 font-medium">Stop Loss</th>
                    <th className="px-3 py-1.5 font-medium">Take Profit</th>
                    <th className="px-3 py-1.5 font-medium">Unrealized PnL</th>
                    <th className="px-3 py-1.5 font-medium">Opened</th>
                    <th className="px-3 py-1.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {positions.map((pos) => (
                    <tr key={pos.id} className="border-b border-[#2a2e39]/60 hover:bg-[#252936]/60">
                      <td className="px-3 py-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            pos.side === 'buy'
                              ? 'bg-[#26a69a]/20 text-[#2bbd9e]'
                              : 'bg-[#ef5350]/20 text-[#f87171]'
                          }`}
                        >
                          {pos.side === 'buy' ? 'LONG' : 'SHORT'}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-[#e2e8f0]">{pos.quantity}</td>
                      <td className="px-3 py-1.5 text-[#e2e8f0]">{formatPrice(pos.entryPrice, precision)}</td>
                      <td className="px-3 py-1.5 text-[#ef5350]">
                        {pos.stopLoss !== null ? formatPrice(pos.stopLoss, precision) : '—'}
                      </td>
                      <td className="px-3 py-1.5 text-[#26a69a]">
                        {pos.takeProfit !== null ? formatPrice(pos.takeProfit, precision) : '—'}
                      </td>
                      <td
                        className={`px-3 py-1.5 font-semibold ${
                          pos.unrealizedPnL >= 0 ? 'text-[#26a69a]' : 'text-[#ef5350]'
                        }`}
                      >
                        {formatMoney(pos.unrealizedPnL, account.currency, { signed: true })}
                      </td>
                      <td className="px-3 py-1.5 text-[#787b86]">
                        {formatTimestamp(pos.entryTime, timezone, 'short')}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <div className="inline-flex items-center gap-1 font-sans">
                          <button
                            onClick={() => moveSlToBreakeven(pos.id)}
                            className="px-1.5 py-0.5 rounded bg-[#252936] hover:bg-[#363c4e] text-[#d1d4dc] text-[10px]"
                          >
                            BE
                          </button>
                          <button
                            onClick={() => partialClosePosition(pos.id)}
                            className="px-1.5 py-0.5 rounded bg-[#252936] hover:bg-[#363c4e] text-[#d1d4dc] text-[10px]"
                          >
                            50%
                          </button>
                          <button
                            onClick={() => closePosition(pos.id)}
                            className="px-1.5 py-0.5 rounded bg-[#ef5350]/15 hover:bg-[#ef5350] text-[#f87171] hover:text-white text-[10px]"
                          >
                            Close
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {/* 2. Pending Orders */}
          {tab === 'orders' && (
            pendingOrders.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[#5d606b] text-[11.5px]">
                No pending Limit or Stop orders.
              </div>
            ) : (
              <table className="w-full text-[11px] font-mono tabular-nums border-collapse">
                <thead className="sticky top-0 bg-[#1a1e28] text-[#787b86] font-sans text-[10.5px] text-left">
                  <tr className="border-b border-[#2a2e39]">
                    <th className="px-3 py-1.5 font-medium">Side</th>
                    <th className="px-3 py-1.5 font-medium">Type</th>
                    <th className="px-3 py-1.5 font-medium">Qty</th>
                    <th className="px-3 py-1.5 font-medium">Trigger Price</th>
                    <th className="px-3 py-1.5 font-medium">SL</th>
                    <th className="px-3 py-1.5 font-medium">TP</th>
                    <th className="px-3 py-1.5 font-medium">Created</th>
                    <th className="px-3 py-1.5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingOrders.map((ord) => (
                    <tr key={ord.id} className="border-b border-[#2a2e39]/60 hover:bg-[#252936]/60">
                      <td className="px-3 py-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            ord.side === 'buy'
                              ? 'bg-[#2962ff]/20 text-[#5b8cff]'
                              : 'bg-[#f59e0b]/20 text-[#fbbf24]'
                          }`}
                        >
                          {ord.side.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 uppercase text-[#9ca3af]">{ord.type}</td>
                      <td className="px-3 py-1.5 text-[#e2e8f0]">{ord.quantity}</td>
                      <td className="px-3 py-1.5 text-[#e2e8f0]">{formatPrice(ord.limitPrice, precision)}</td>
                      <td className="px-3 py-1.5 text-[#ef5350]">
                        {ord.stopLoss !== null ? formatPrice(ord.stopLoss, precision) : '—'}
                      </td>
                      <td className="px-3 py-1.5 text-[#26a69a]">
                        {ord.takeProfit !== null ? formatPrice(ord.takeProfit, precision) : '—'}
                      </td>
                      <td className="px-3 py-1.5 text-[#787b86]">
                        {formatTimestamp(ord.createdAtTime, timezone, 'short')}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <button
                          onClick={() => cancelOrder(ord.id)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#252936] hover:bg-[#ef5350] text-[#9ca3af] hover:text-white font-sans text-[10px]"
                        >
                          <X className="w-3 h-3" />
                          Cancel
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {/* 3. Trade History */}
          {tab === 'history' && (
            closedTrades.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[#5d606b] text-[11.5px]">
                No closed trades yet. Completed trades will appear here with R-multiple and exit reason.
              </div>
            ) : (
              <table className="w-full text-[11px] font-mono tabular-nums border-collapse">
                <thead className="sticky top-0 bg-[#1a1e28] text-[#787b86] font-sans text-[10.5px] text-left">
                  <tr className="border-b border-[#2a2e39]">
                    <th className="px-3 py-1.5 font-medium">Side</th>
                    <th className="px-3 py-1.5 font-medium">Qty</th>
                    <th className="px-3 py-1.5 font-medium">Entry</th>
                    <th className="px-3 py-1.5 font-medium">Exit</th>
                    <th className="px-3 py-1.5 font-medium">Net PnL</th>
                    <th className="px-3 py-1.5 font-medium">R-Mult</th>
                    <th className="px-3 py-1.5 font-medium">Exit Reason</th>
                    <th className="px-3 py-1.5 font-medium">Closed</th>
                    <th className="px-3 py-1.5 font-medium">Note</th>
                  </tr>
                </thead>
                <tbody>
                  {closedTrades.map((t) => (
                    <tr key={t.id} className="border-b border-[#2a2e39]/60 hover:bg-[#252936]/60">
                      <td className="px-3 py-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            t.side === 'buy'
                              ? 'bg-[#26a69a]/20 text-[#2bbd9e]'
                              : 'bg-[#ef5350]/20 text-[#f87171]'
                          }`}
                        >
                          {t.side === 'buy' ? 'LONG' : 'SHORT'}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-[#e2e8f0]">{t.quantity}</td>
                      <td className="px-3 py-1.5 text-[#d1d4dc]">{formatPrice(t.entryPrice, precision)}</td>
                      <td className="px-3 py-1.5 text-[#d1d4dc]">{formatPrice(t.exitPrice, precision)}</td>
                      <td
                        className={`px-3 py-1.5 font-semibold ${
                          t.netPnL >= 0 ? 'text-[#26a69a]' : 'text-[#ef5350]'
                        }`}
                      >
                        {formatMoney(t.netPnL, account.currency, { signed: true })}
                      </td>
                      <td
                        className={`px-3 py-1.5 ${
                          t.rMultiple === null
                            ? 'text-[#5d606b]'
                            : t.rMultiple >= 0
                              ? 'text-[#26a69a]'
                              : 'text-[#ef5350]'
                        }`}
                      >
                        {t.rMultiple !== null ? `${t.rMultiple >= 0 ? '+' : ''}${t.rMultiple.toFixed(2)}R` : '—'}
                      </td>
                      <td className="px-3 py-1.5 font-sans text-[#9ca3af]">{t.exitReason}</td>
                      <td className="px-3 py-1.5 text-[#787b86]">
                        {formatTimestamp(t.exitTime, timezone, 'short')}
                      </td>
                      <td className="px-3 py-1.5 font-sans text-[#787b86] truncate max-w-[140px]">
                        {t.note ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {/* 4. Performance Analytics & Equity Curve */}
          {tab === 'analytics' && (
            <div className="p-3 h-full flex flex-col lg:flex-row gap-3">
              {/* KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1 content-start">
                <StatCard
                  label="Net PnL"
                  value={formatMoney(metrics.netPnL, account.currency, { signed: true, decimals: 0 })}
                  sub={formatPercent(metrics.netPnLPercent, { signed: true })}
                  tone={metrics.netPnL > 0 ? 'bull' : metrics.netPnL < 0 ? 'bear' : 'neutral'}
                />
                <StatCard
                  label="Win Rate"
                  value={`${metrics.winRate.toFixed(1)}%`}
                  sub={`${metrics.winningTrades}W / ${metrics.losingTrades}L`}
                  tone={metrics.winRate >= 50 ? 'bull' : metrics.totalTrades > 0 ? 'bear' : 'neutral'}
                />
                <StatCard
                  label="Profit Factor"
                  value={
                    metrics.profitFactor === Infinity
                      ? '∞'
                      : metrics.profitFactor.toFixed(2)
                  }
                  sub={`Total: ${metrics.totalTrades}`}
                  tone={metrics.profitFactor >= 1.5 ? 'bull' : metrics.profitFactor > 0 && metrics.profitFactor < 1 ? 'bear' : 'neutral'}
                />
                <StatCard
                  label="Average R:R"
                  value={metrics.averageRR !== null ? `${metrics.averageRR >= 0 ? '+' : ''}${metrics.averageRR.toFixed(2)}R` : '—'}
                  sub={metrics.payoffRatio !== null ? `Payoff ${metrics.payoffRatio.toFixed(2)}` : 'No closed SL'}
                  tone={metrics.averageRR !== null && metrics.averageRR > 0 ? 'bull' : 'neutral'}
                />
                <StatCard
                  label="Max Drawdown"
                  value={`${metrics.maxDrawdownPct.toFixed(2)}%`}
                  sub={formatMoney(-metrics.maxDrawdownAbs, account.currency, { decimals: 0 })}
                  tone={metrics.maxDrawdownPct > 0 ? 'bear' : 'neutral'}
                />
                <StatCard
                  label="Expectancy"
                  value={formatMoney(metrics.expectancy, account.currency, { signed: true, decimals: 0 })}
                  sub="Per trade"
                  tone={metrics.expectancy > 0 ? 'bull' : metrics.expectancy < 0 ? 'bear' : 'neutral'}
                />
                <StatCard
                  label="Max Consec. W/L"
                  value={`${metrics.maxConsecutiveWins} / ${metrics.maxConsecutiveLosses}`}
                  sub={`Streak: ${metrics.currentStreak >= 0 ? `+${metrics.currentStreak}W` : `${metrics.currentStreak}L`}`}
                  tone="neutral"
                />
                <StatCard
                  label="Fees Paid"
                  value={formatMoney(metrics.totalCommission, account.currency, { decimals: 0 })}
                  sub={`Avg W/L: ${formatMoney(metrics.avgWin, account.currency, { decimals: 0 })}`}
                  tone="neutral"
                />
              </div>

              {/* Equity Curve SVG */}
              <div className="lg:w-[340px] shrink-0 bg-[#131722] border border-[#2a2e39] rounded p-2.5 flex flex-col">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10.5px] font-medium text-[#9ca3af]">Equity Curve</span>
                  <span className="text-[10px] font-mono text-[#787b86]">
                    Start {formatMoney(account.startingBalance, account.currency, { decimals: 0 })}
                  </span>
                </div>
                <EquityCurveSvg
                  points={equityCurve.map((p) => p.equity)}
                  baseline={account.startingBalance}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </section>
    </>
  );
};

const StatCard: React.FC<{
  label: string;
  value: string;
  sub: string;
  tone: 'bull' | 'bear' | 'neutral';
}> = ({ label, value, sub, tone }) => {
  const valColor =
    tone === 'bull' ? 'text-[#26a69a]' : tone === 'bear' ? 'text-[#ef5350]' : 'text-[#e2e8f0]';
  return (
    <div className="bg-[#131722] border border-[#2a2e39] rounded px-2.5 py-1.5">
      <div className="text-[10px] text-[#787b86] uppercase tracking-wide">{label}</div>
      <div className={`text-[13px] font-mono font-semibold tabular-nums mt-0.5 ${valColor}`}>
        {value}
      </div>
      <div className="text-[10px] font-mono text-[#5d606b] truncate">{sub}</div>
    </div>
  );
};

const EquityCurveSvg: React.FC<{ points: number[]; baseline: number }> = ({ points, baseline }) => {
  const data = points.length >= 2 ? points : [baseline, baseline];
  const min = Math.min(...data, baseline);
  const max = Math.max(...data, baseline);
  const span = Math.max(1, max - min);
  const w = 320;
  const h = 104;
  const pad = 6;

  const coords = data.map((val, i) => {
    const x = pad + (i / (data.length - 1)) * (w - pad * 2);
    const y = h - pad - ((val - min) / span) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const baseY = h - pad - ((baseline - min) / span) * (h - pad * 2);
  const lastVal = data[data.length - 1];
  const stroke = lastVal >= baseline ? '#26a69a' : '#ef5350';
  const fill = lastVal >= baseline ? 'rgba(38, 166, 154, 0.14)' : 'rgba(239, 83, 80, 0.14)';

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full flex-1">
      <line
        x1={pad}
        y1={baseY}
        x2={w - pad}
        y2={baseY}
        stroke="#2a2e39"
        strokeDasharray="4 4"
        strokeWidth={1}
      />
      <polygon
        points={`${pad},${baseY} ${coords.join(' ')} ${w - pad},${baseY}`}
        fill={fill}
      />
      <polyline fill="none" stroke={stroke} strokeWidth={1.8} points={coords.join(' ')} />
    </svg>
  );
};
