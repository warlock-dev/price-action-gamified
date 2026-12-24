import { AnalyticsMetrics, ClosedTrade, EquityPoint } from '../types/trading';

/**
 * Computes exact strategy performance metrics from closed trades and equity curve.
 */
export function computeAnalyticsMetrics(
  closedTrades: ClosedTrade[],
  startingBalance: number,
  equityCurve: EquityPoint[]
): AnalyticsMetrics {
  // Process trades chronologically (stored newest-first in UI list)
  const chronological = [...closedTrades].sort((a, b) => a.exitTime - b.exitTime);

  const totalTrades = chronological.length;
  let winningTrades = 0;
  let losingTrades = 0;
  let breakevenTrades = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let totalCommission = 0;
  let largestWin = 0;
  let largestLoss = 0;
  let rSum = 0;
  let rCount = 0;

  let curWinStreak = 0;
  let curLossStreak = 0;
  let maxConsecutiveWins = 0;
  let maxConsecutiveLosses = 0;
  let currentStreak = 0;

  for (const t of chronological) {
    totalCommission += t.commission;

    if (t.netPnL > 0.005) {
      winningTrades += 1;
      grossProfit += t.netPnL;
      if (t.netPnL > largestWin) largestWin = t.netPnL;
      curWinStreak += 1;
      curLossStreak = 0;
      if (curWinStreak > maxConsecutiveWins) maxConsecutiveWins = curWinStreak;
      currentStreak = curWinStreak;
    } else if (t.netPnL < -0.005) {
      losingTrades += 1;
      grossLoss += Math.abs(t.netPnL);
      if (t.netPnL < largestLoss) largestLoss = t.netPnL;
      curLossStreak += 1;
      curWinStreak = 0;
      if (curLossStreak > maxConsecutiveLosses) maxConsecutiveLosses = curLossStreak;
      currentStreak = -curLossStreak;
    } else {
      breakevenTrades += 1;
      curWinStreak = 0;
      curLossStreak = 0;
      currentStreak = 0;
    }

    if (t.rMultiple !== null && Number.isFinite(t.rMultiple)) {
      rSum += t.rMultiple;
      rCount += 1;
    }
  }

  const netPnL = chronological.reduce((acc, t) => acc + t.netPnL, 0);
  const netPnLPercent = startingBalance > 0 ? (netPnL / startingBalance) * 100 : 0;
  const winRate = totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;
  const avgWin = winningTrades > 0 ? grossProfit / winningTrades : 0;
  const avgLoss = losingTrades > 0 ? -(grossLoss / losingTrades) : 0;
  const payoffRatio = avgLoss < 0 ? avgWin / Math.abs(avgLoss) : null;
  const averageRR = rCount > 0 ? rSum / rCount : null;
  const expectancy = totalTrades > 0 ? netPnL / totalTrades : 0;

  // Max drawdown from realized trade equity curve (plus intraday recorded equityCurve)
  let peak = startingBalance;
  let maxDrawdownAbs = 0;
  let maxDrawdownPct = 0;

  const series = equityCurve.length > 0 ? equityCurve.map((p) => p.equity) : [];
  for (const eq of series) {
    if (eq > peak) peak = eq;
    const ddAbs = peak - eq;
    const ddPct = peak > 0 ? (ddAbs / peak) * 100 : 0;
    if (ddAbs > maxDrawdownAbs) maxDrawdownAbs = ddAbs;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;
  }

  return {
    totalTrades,
    winningTrades,
    losingTrades,
    breakevenTrades,
    winRate,
    profitFactor,
    netPnL,
    netPnLPercent,
    grossProfit,
    grossLoss,
    avgWin,
    avgLoss,
    averageRR,
    payoffRatio,
    maxDrawdownAbs,
    maxDrawdownPct,
    expectancy,
    maxConsecutiveWins,
    maxConsecutiveLosses,
    currentStreak,
    largestWin,
    largestLoss,
    totalCommission,
  };
}

function downloadCsv(filename: string, rows: string[][]): void {
  const csv = rows
    .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportTradesToCsv(closedTrades: ClosedTrade[]): void {
  const header = [
    'Trade ID',
    'Side',
    'Entry Time (UTC)',
    'Exit Time (UTC)',
    'Entry Price',
    'Exit Price',
    'Quantity',
    'Gross PnL',
    'Commission',
    'Net PnL',
    'R-Multiple',
    'Exit Reason',
    'Equity After',
    'Note',
  ];
  const rows = [...closedTrades]
    .sort((a, b) => a.exitTime - b.exitTime)
    .map((t) => [
      t.id,
      t.side.toUpperCase(),
      new Date(t.entryTime * 1000).toISOString(),
      new Date(t.exitTime * 1000).toISOString(),
      t.entryPrice.toFixed(2),
      t.exitPrice.toFixed(2),
      String(t.quantity),
      t.grossPnL.toFixed(2),
      t.commission.toFixed(2),
      t.netPnL.toFixed(2),
      t.rMultiple !== null ? t.rMultiple.toFixed(2) : '',
      t.exitReason,
      t.equityAfter.toFixed(2),
      t.note ?? '',
    ]);
  downloadCsv(`pa-replay-trades-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...rows]);
}

export function exportEquityCurveToCsv(equityCurve: EquityPoint[]): void {
  const header = ['Timestamp (UTC)', 'Balance', 'Equity', 'Drawdown %'];
  const rows = equityCurve.map((pt) => [
    new Date(pt.time * 1000).toISOString(),
    pt.balance.toFixed(2),
    pt.equity.toFixed(2),
    pt.drawdownPct.toFixed(3),
  ]);
  downloadCsv(`pa-replay-equity-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...rows]);
}
