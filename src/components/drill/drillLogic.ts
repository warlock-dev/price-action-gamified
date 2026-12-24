import { Candle } from '../../types/trading';

export const IST = 19800;
export const dayOf = (t: number) => Math.floor((t + IST) / 86400);
export const minuteOf = (t: number) => Math.floor(((t + IST) % 86400) / 60);
const EOD = 915; // 15:15 square-off

export type Side = 'long' | 'short';
export interface Trade { side: Side; entry: number; stop: number; target: number; entryT: number; tag: string; note: string; checks?: Check[] }
export interface Check { ok: boolean; good: string; bad: string }
export interface Result { exit: number; exitT: number; reason: string; r: number; points: number; mfe: number; mae: number; ranToTarget: boolean; leftR: number }
export interface Drill {
  id: number; instId: string; symbol: string; blind: boolean; offset: number;
  startT: number; endT: number; levels: number[]; trade?: Trade; result?: Result; followed?: boolean;
  late?: number[]; xp?: number; clean?: boolean; retry?: boolean; fib?: number[];
}

/** Any minute from 09:30 to 14:30 of any full session with 3 earlier days of context. */
export function randomIndex(b: Candle[]): number {
  for (;;) {
    const i = 1500 + Math.floor(Math.random() * (b.length - 1900));
    const m = minuteOf(b[i].time);
    const rest = b[i + 300];
    if (m >= 570 && m <= 870 && dayOf(b[i - 1500].time) < dayOf(b[i].time) && dayOf(b[i + 30].time) === dayOf(b[i].time) && rest) return i;
  }
}

export const isDayEnd = (b: Candle[], i: number) =>
  i >= b.length - 1 || minuteOf(b[i].time) >= EOD - 1 || dayOf(b[i + 1].time) !== dayOf(b[i].time);

/** Step forward minute by minute until n bars, a marked level, an exit or 15:15. Stop wins a same-candle tie. */
export function advance(b: Candle[], from: number, n: number, levels: number[], trade?: Trade) {
  let i = from;
  while (i - from < n && !isDayEnd(b, i)) {
    const prev = b[i];
    const c = b[++i];
    if (trade) {
      const s = trade.side === 'long' ? 1 : -1;
      const worst = s > 0 ? c.low : c.high;
      const best = s > 0 ? c.high : c.low;
      if ((worst - trade.stop) * s <= 0)
        return { i, exit: (c.open - trade.stop) * s < 0 ? c.open : trade.stop, reason: 'Stop loss' };
      if ((best - trade.target) * s >= 0)
        return { i, exit: (c.open - trade.target) * s > 0 ? c.open : trade.target, reason: 'Target' };
    } else if (zonesOf(levels).some(([lo, hi]) => c.low <= hi && c.high >= lo && !(prev.low <= hi && prev.high >= lo))) {
      return { i, touched: true };
    }
  }
  return trade && isDayEnd(b, i) ? { i, exit: b[i].close, reason: 'End of day' } : { i };
}

export function score(b: Candle[], t: Trade, exitI: number, exit: number, reason: string): Result {
  const s = t.side === 'long' ? 1 : -1;
  const risk = Math.abs(t.entry - t.stop);
  const entryI = b.findIndex((c) => c.time === t.entryT);
  let mfe = Math.max(0, (exit - t.entry) * s);
  let mae = Math.max(0, (t.entry - exit) * s);
  for (let i = entryI + 1; i < exitI; i++) {
    mfe = Math.max(mfe, ((s > 0 ? b[i].high : b[i].low) - t.entry) * s);
    mae = Math.max(mae, (t.entry - (s > 0 ? b[i].low : b[i].high)) * s);
  }
  let after = 0;
  let ranToTarget = false;
  for (let i = exitI; !isDayEnd(b, i); ) {
    const c = b[++i];
    const best = s > 0 ? c.high : c.low;
    after = Math.max(after, (best - exit) * s);
    if ((best - t.target) * s >= 0) ranToTarget = true;
  }
  const points = (exit - t.entry) * s;
  return { exit, exitT: b[exitI].time, reason, points, r: points / risk, mfe: mfe / risk, mae: mae / risk, ranToTarget, leftR: after / risk };
}

export const MIN_RR = 2;
/** Every two taps make one zone, returned as [low, high]. */
export const zonesOf = (l: number[]) =>
  Array.from({ length: Math.floor(l.length / 2) }, (_, i) => [Math.min(l[2 * i], l[2 * i + 1]), Math.max(l[2 * i], l[2 * i + 1])]);

/** Rule checks use only what was known at entry. */
export function judge(t: Trade, levels: number[], late: number[] = []): Check[] {
  const s = t.side === 'long' ? 1 : -1;
  const zones = zonesOf(levels);
  const pad = t.entry * 0.0002;
  const k = zones.findIndex(([lo, hi]) => t.entry >= lo - pad && t.entry <= hi + pad);
  const z = zones[k];
  const rr = Math.abs(t.target - t.entry) / Math.abs(t.entry - t.stop);
  const blocked = zones.some(([lo, hi], i) => i !== k && (s > 0 ? lo > t.entry && lo < t.target : hi < t.entry && hi > t.target));
  return [
    { ok: !!z, good: 'Entered at your zone', bad: 'Entered away from any zone (middle of nowhere)' },
    { ok: !!z && !late.includes(k), good: 'Zone was marked before price got there', bad: 'No zone planned before price arrived' },
    { ok: !!z && (s > 0 ? t.stop < z[0] : t.stop > z[1]), good: 'Stop is beyond the zone', bad: 'Stop is not beyond the zone' },
    { ok: rr >= MIN_RR - 0.01, good: `Reward ${rr.toFixed(1)}R`, bad: `Reward only ${rr.toFixed(1)}R, minimum is ${MIN_RR}R` },
    { ok: !blocked, good: 'No zone blocking the target', bad: 'Another of your zones sits before the target' },
  ];
}
