import { Candle } from '../../types/trading';

export const IST = 19800;
export const dayOf = (t: number) => Math.floor((t + IST) / 86400);
export const minuteOf = (t: number) => Math.floor(((t + IST) % 86400) / 60);
const EOD = 915; // 15:15 square-off

export type Side = 'long' | 'short';
export type SessionFilter = 'any' | 'morning' | 'afternoon';

export interface Trade {
  side: Side;
  entry: number;
  stop: number;
  target: number;
  entryT: number;
  tag: string;
  note: string;
  checks?: Check[];
}

export interface Check {
  ok: boolean;
  good: string;
  bad: string;
}

export interface Result {
  exit: number;
  exitT: number;
  reason: string;
  r: number;
  points: number;
  mfe: number;
  mae: number;
  ranToTarget: boolean;
  leftR: number;
}

export interface Drill {
  id: number;
  instId: string;
  symbol: string;
  blind: boolean;
  offset: number;
  startT: number;
  endT: number;
  levels: number[];
  trade?: Trade;
  result?: Result;
  followed?: boolean;
  late?: number[];
  xp?: number;
  clean?: boolean;
  retry?: boolean;
  fib?: number[];
  presetId?: string;
  minRR?: number;
  mood?: 'calm' | 'focused' | 'rushed' | 'tilted';
}

export interface DrillPreset {
  id: string;
  name: string;
  subtitle: string;
  pick: 'mix' | 'lib_nifty-50' | 'lib_nifty-bank';
  blind: boolean;
  minRR: number;
  session: SessionFilter;
  accent: string;
  isRetry?: boolean;
}

export const DRILL_PRESETS: DrillPreset[] = [
  {
    id: 'blindspot_mix',
    name: 'Blindspot Mix',
    subtitle: 'NIFTY + BANKNIFTY, hidden date & price, 2R min',
    pick: 'mix',
    blind: true,
    minRR: 2,
    session: 'any',
    accent: '#2962ff',
  },
  {
    id: 'sniper_25r',
    name: 'Sniper 2.5R',
    subtitle: 'High-selectivity setups only, 2.5R min',
    pick: 'mix',
    blind: true,
    minRR: 2.5,
    session: 'any',
    accent: '#26a69a',
  },
  {
    id: 'morning_open',
    name: 'Morning Open',
    subtitle: '09:30–11:00 IST volatility & liquidity sweeps',
    pick: 'mix',
    blind: true,
    minRR: 2,
    session: 'morning',
    accent: '#f59e0b',
  },
  {
    id: 'afternoon_rev',
    name: 'Afternoon Reversal',
    subtitle: '13:00–14:30 IST rejections & late traps',
    pick: 'mix',
    blind: true,
    minRR: 2,
    session: 'afternoon',
    accent: '#a78bfa',
  },
  {
    id: 'nifty_50',
    name: 'NIFTY 50 Focus',
    subtitle: 'Master one index personality in Blindspot',
    pick: 'lib_nifty-50',
    blind: true,
    minRR: 2,
    session: 'any',
    accent: '#38bdf8',
  },
  {
    id: 'fix_leak',
    name: 'Fix My Leak',
    subtitle: 'Spaced retry of your worst or rule-break trades',
    pick: 'mix',
    blind: true,
    minRR: 2,
    session: 'any',
    accent: '#ef5350',
    isRetry: true,
  },
];

export const RANKS = [
  { level: 1, title: 'Rookie', minXp: 0, color: '#9ca3af' },
  { level: 2, title: 'Chart Apprentice', minXp: 150, color: '#38bdf8' },
  { level: 3, title: 'Tape Reader', minXp: 400, color: '#a78bfa' },
  { level: 4, title: 'Disciplined', minXp: 800, color: '#f59e0b' },
  { level: 5, title: 'Sniper', minXp: 1400, color: '#26a69a' },
  { level: 6, title: 'Funded Trader', minXp: 2300, color: '#34d399' },
  { level: 7, title: 'Market Operator', minXp: 3600, color: '#fbbf24' },
];

export function getRank(xp: number) {
  let current = RANKS[0];
  let next: (typeof RANKS)[number] | null = RANKS[1];
  for (let i = 0; i < RANKS.length; i++) {
    if (xp >= RANKS[i].minXp) {
      current = RANKS[i];
      next = RANKS[i + 1] ?? null;
    }
  }
  const span = next ? Math.max(1, next.minXp - current.minXp) : 1;
  const progress = next ? Math.min(100, Math.round(((xp - current.minXp) / span) * 100)) : 100;
  return { ...current, next, progress, xpToNext: next ? Math.max(0, next.minXp - xp) : 0 };
}

/** Match session window in IST minutes from midnight. */
function inSessionWindow(min: number, session: SessionFilter): boolean {
  if (session === 'morning') return min >= 570 && min <= 660; // 09:30–11:00
  if (session === 'afternoon') return min >= 780 && min <= 870; // 13:00–14:30
  return min >= 570 && min <= 870; // 09:30–14:30
}

/**
 * Pick a safe random bar from 09:30–14:30 IST (or preset window) with context.
 * Bounded retries + deterministic fallback so short/sparse datasets never hang.
 */
export function randomIndex(b: Candle[], session: SessionFilter = 'any'): number {
  if (b.length <= 2) return 0;
  const minStart = b.length > 2000 ? 1500 : Math.min(60, Math.floor(b.length * 0.1));
  const tailPad = b.length > 2000 ? 400 : Math.min(30, Math.floor(b.length * 0.1));
  const maxStart = Math.max(minStart + 1, b.length - tailPad);
  const span = maxStart - minStart;

  if (b.length > 2000) {
    for (let attempt = 0; attempt < 1200; attempt++) {
      const i = minStart + Math.floor(Math.random() * span);
      const m = minuteOf(b[i].time);
      if (
        inSessionWindow(m, session) &&
        dayOf(b[i - 1500].time) < dayOf(b[i].time) &&
        b[i + 300] &&
        dayOf(b[i + 30].time) === dayOf(b[i].time)
      ) {
        return i;
      }
    }
  }

  // Fallback: collect all valid candidates in range (or any valid intraday bar)
  const candidates: number[] = [];
  for (let i = minStart; i < maxStart; i++) {
    if (inSessionWindow(minuteOf(b[i].time), session)) candidates.push(i);
  }
  if (candidates.length > 0) {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
  return minStart + Math.floor(Math.random() * Math.max(1, span));
}

export const isDayEnd = (b: Candle[], i: number) =>
  i >= b.length - 1 || minuteOf(b[i].time) >= EOD - 1 || dayOf(b[i + 1].time) !== dayOf(b[i].time);

/** Step forward minute by minute until n bars, a marked zone, an exit or 15:15. Stop wins a same-candle tie. */
export function advance(b: Candle[], from: number, n: number, levels: number[], trade?: Trade) {
  if (b.length === 0) return { i: 0 };
  let i = Math.max(0, Math.min(b.length - 1, from));
  const zones = zonesOf(levels);
  while (i - from < n && !isDayEnd(b, i)) {
    const prev = b[i];
    const c = b[++i];
    if (trade) {
      const s = trade.side === 'long' ? 1 : -1;
      const worst = s > 0 ? c.low : c.high;
      const best = s > 0 ? c.high : c.low;
      if ((worst - trade.stop) * s <= 0) {
        return { i, exit: (c.open - trade.stop) * s < 0 ? c.open : trade.stop, reason: 'Stop loss' };
      }
      if ((best - trade.target) * s >= 0) {
        return { i, exit: (c.open - trade.target) * s > 0 ? c.open : trade.target, reason: 'Target' };
      }
    } else if (
      zones.some(([lo, hi]) => c.low <= hi && c.high >= lo && !(prev.low <= hi && prev.high >= lo))
    ) {
      return { i, touched: true };
    }
  }
  return trade && isDayEnd(b, i) ? { i, exit: b[i].close, reason: 'End of day' } : { i };
}

export function score(b: Candle[], t: Trade, exitI: number, exit: number, reason: string): Result {
  const safeExitI = Math.max(0, Math.min(b.length - 1, exitI));
  const s = t.side === 'long' ? 1 : -1;
  const risk = Math.abs(t.entry - t.stop);
  const foundEntry = b.findIndex((c) => c.time === t.entryT);
  const entryI = foundEntry >= 0 ? foundEntry : safeExitI;

  let mfe = Math.max(0, (exit - t.entry) * s);
  let mae = Math.max(0, (t.entry - exit) * s);
  // Include the exit candle's wick so intra-bar excursions aren't undercounted
  for (let i = entryI + 1; i <= safeExitI; i++) {
    mfe = Math.max(mfe, ((s > 0 ? b[i].high : b[i].low) - t.entry) * s);
    mae = Math.max(mae, (t.entry - (s > 0 ? b[i].low : b[i].high)) * s);
  }

  let after = 0;
  let ranToTarget = false;
  for (let i = safeExitI; !isDayEnd(b, i); ) {
    const c = b[++i];
    const best = s > 0 ? c.high : c.low;
    after = Math.max(after, (best - exit) * s);
    if ((best - t.target) * s >= 0) ranToTarget = true;
  }

  const points = (exit - t.entry) * s;
  const safeDiv = (num: number) => (risk > 1e-9 ? num / risk : 0);
  return {
    exit,
    exitT: b[safeExitI]?.time ?? t.entryT,
    reason,
    points,
    r: safeDiv(points),
    mfe: safeDiv(mfe),
    mae: safeDiv(mae),
    ranToTarget,
    leftR: safeDiv(after),
  };
}

export const MIN_RR = 2;

/** Every two taps make one zone, returned as [low, high]. */
export const zonesOf = (l: number[]) =>
  Array.from({ length: Math.floor(l.length / 2) }, (_, i) => [
    Math.min(l[2 * i], l[2 * i + 1]),
    Math.max(l[2 * i], l[2 * i + 1]),
  ]);

/** Rule checks use only what was known at entry. */
export function judge(t: Trade, levels: number[], late: number[] = [], minRR = MIN_RR): Check[] {
  const s = t.side === 'long' ? 1 : -1;
  const zones = zonesOf(levels);
  const pad = Math.abs(t.entry) * 0.0002;
  const k = zones.findIndex(([lo, hi]) => t.entry >= lo - pad && t.entry <= hi + pad);
  const z = zones[k];
  const risk = Math.abs(t.entry - t.stop);
  const rr = risk > 1e-9 ? Math.abs(t.target - t.entry) / risk : 0;
  const blocked = zones.some(
    ([lo, hi], i) => i !== k && (s > 0 ? lo > t.entry && lo < t.target : hi < t.entry && hi > t.target)
  );
  return [
    { ok: !!z, good: 'Entered at your zone', bad: 'Entered away from any zone (middle of nowhere)' },
    {
      ok: !!z && !late.includes(k),
      good: 'Zone was marked before price got there',
      bad: 'No zone planned before price arrived',
    },
    {
      ok: !!z && (s > 0 ? t.stop < z[0] : t.stop > z[1]),
      good: 'Stop is beyond the zone',
      bad: 'Stop is not beyond the zone',
    },
    {
      ok: rr >= minRR - 0.01,
      good: `Reward ${rr.toFixed(1)}R`,
      bad: `Reward only ${rr.toFixed(1)}R, minimum is ${minRR}R`,
    },
    {
      ok: !blocked,
      good: 'No zone blocking the target',
      bad: 'Another of your zones sits before the target',
    },
  ];
}

/**
 * Process-first XP:
 * - Clean trades earn XP WIN OR LOSE (trains execution, not gambling).
 * - Rule-break trades earn 0 XP even if lucky!
 * - Disciplined "no trade" skips earn a small patience bonus.
 */
export function computeDrillXp(d: Pick<Drill, 'retry' | 'result' | 'trade' | 'clean'>): number {
  if (d.retry) return 0;
  if (!d.result) return 15; // Disciplined patience bonus
  if (!d.clean) return 0;
  return d.result.r > 0.05 ? 60 : 45;
}

export interface DrillStats {
  totalReps: number;
  takenCount: number;
  skippedCount: number;
  todayReps: number;
  todayClean: number;
  dayStreak: number;
  cleanStreak: number;
  xp: number;
  rank: ReturnType<typeof getRank>;
  winRate: number;
  cleanRate: number;
  expectancyR: number;
  avgMfe: number;
  avgMae: number;
  ruleBreakWins: number;
  topLeaks: Array<{ label: string; count: number }>;
  shouldCooldown: boolean;
  cooldownReason: string;
}

export function computeDrillStats(history: Drill[], nowSec = Math.floor(Date.now() / 1000)): DrillStats {
  const taken = history.filter((h) => h.result && !h.retry);
  const today = dayOf(nowSec);
  const todayItems = history.filter((h) => !h.retry && dayOf(Math.floor(h.id / 1000)) === today);

  // Consecutive active IST days
  const activeDays = new Set<number>(history.map((h) => dayOf(Math.floor(h.id / 1000))));
  let dayStreak = 0;
  let cursorDay = activeDays.has(today) ? today : today - 1;
  while (activeDays.has(cursorDay)) {
    dayStreak += 1;
    cursorDay -= 1;
  }

  let cleanStreak = 0;
  for (const h of taken) {
    if (h.clean) cleanStreak += 1;
    else break;
  }

  const wins = taken.filter((h) => h.result!.r > 0.05).length;
  const cleanCount = taken.filter((h) => h.clean).length;
  const ruleBreakWins = taken.filter((h) => !h.clean && h.result!.r > 0.05).length;
  const xp = history.reduce((sum, h) => sum + (h.xp ?? 0), 0);

  const misses: Record<string, number> = {};
  for (const h of history) {
    if (h.retry) continue;
    for (const c of h.trade?.checks ?? []) {
      if (!c.ok) {
        const key = c.bad.split(/ only| \(/)[0];
        misses[key] = (misses[key] ?? 0) + 1;
      }
    }
  }
  const topLeaks = Object.entries(misses)
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);

  // Anti-tilt cooldown: last 2 non-retry trades had broken rules OR both were losses
  let shouldCooldown = false;
  let cooldownReason = '';
  if (taken.length >= 2) {
    const [a, b] = taken;
    if (!a.clean && !b.clean) {
      shouldCooldown = true;
      cooldownReason = '2 rule-break trades in a row — take a 10s reset before your next rep.';
    } else if (a.result!.r < -0.05 && b.result!.r < -0.05) {
      shouldCooldown = true;
      cooldownReason = '2 consecutive losses — breathe, detach from PnL, focus on the next clean setup.';
    }
  }

  const avg = (nums: number[]) => (nums.length ? nums.reduce((x, y) => x + y, 0) / nums.length : 0);

  return {
    totalReps: history.length,
    takenCount: taken.length,
    skippedCount: history.length - taken.length,
    todayReps: todayItems.length,
    todayClean: todayItems.filter((h) => h.clean).length,
    dayStreak,
    cleanStreak,
    xp,
    rank: getRank(xp),
    winRate: taken.length ? (100 * wins) / taken.length : 0,
    cleanRate: taken.length ? (100 * cleanCount) / taken.length : 0,
    expectancyR: avg(taken.map((h) => h.result!.r)),
    avgMfe: avg(taken.map((h) => h.result!.mfe)),
    avgMae: avg(taken.map((h) => h.result!.mae)),
    ruleBreakWins,
    topLeaks,
    shouldCooldown,
    cooldownReason,
  };
}

/** Pick a spaced-retry drill prioritizing rule-breaks and worst losing trades. */
export function pickTargetedRetry(history: Drill[]): Drill | null {
  const pool = history
    .filter((h) => h.result && !h.retry && (!h.clean || h.result.r < 0))
    .sort((a, b) => {
      const aScore = (a.clean ? 0 : -10) + a.result!.r;
      const bScore = (b.clean ? 0 : -10) + b.result!.r;
      return aScore - bScore;
    })
    .slice(0, 8);
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}
