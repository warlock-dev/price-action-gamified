import { ALL_TIMEFRAMES, Candle, TIMEFRAME_SECONDS, Timeframe } from '../types/trading';

/**
 * Returns timeframes valid for a dataset with given baseTimeframe
 * (never down-samples below the source resolution).
 */
export function getAvailableTimeframes(baseTimeframe: Timeframe): Timeframe[] {
  const baseSec = TIMEFRAME_SECONDS[baseTimeframe];
  return ALL_TIMEFRAMES.filter(
    (tf) => TIMEFRAME_SECONDS[tf] >= baseSec && TIMEFRAME_SECONDS[tf] % baseSec === 0
  );
}

const IST_OFFSET = 19800;
const OPEN_UTC = 13500; // 09:15 IST as seconds after UTC midnight
const EVENING_UTC = 41400; // 17:00 IST: later bars are Muhurat evening sessions

/**
 * Bucket start (Unix seconds UTC) of base candle `i`.
 * With `session` (NSE/BSE data) intraday buckets start at 09:15 IST (09:15, 10:00, 10:45 … for 45m);
 * an evening session starts its buckets at its first bar. Otherwise buckets align to the Unix epoch.
 */
export function getBucketStart(candles: Candle[], i: number, tfSec: number, session = false): number {
  const t = candles[i].time;
  if (!session) return Math.floor(t / tfSec) * tfSec;
  const day = Math.floor((t + IST_OFFSET) / 86400) * 86400;
  if (tfSec >= 86400) return day;
  let anchor = day + OPEN_UTC;
  if (t >= day + EVENING_UTC) {
    anchor = candles[findLastIndexAtOrBefore(candles, day + EVENING_UTC - 1) + 1].time;
  }
  return anchor + Math.floor((t - anchor) / tfSec) * tfSec;
}

/**
 * Aggregates lower-timeframe OHLCV candles into a higher timeframe on the fly
 * using canonical rules: First Open, Max High, Min Low, Last Close, Sum Volume.
 *
 * When `cutoffTime` is supplied (during Bar Replay), only base candles with
 * `candle.time <= cutoffTime` are aggregated — automatically building the live
 * developing higher-timeframe candle without leaking future price action!
 */
export function resampleCandles(
  baseCandles: Candle[],
  baseTimeframe: Timeframe,
  targetTimeframe: Timeframe,
  cutoffTime: number | null = null,
  session = false
): Candle[] {
  if (baseCandles.length === 0) return [];

  const baseSec = TIMEFRAME_SECONDS[baseTimeframe];
  const targetSec = TIMEFRAME_SECONDS[targetTimeframe];

  // Fast path: slice only if no resampling needed
  if (targetSec <= baseSec) {
    if (cutoffTime === null) return baseCandles;
    const endIdx = findLastIndexAtOrBefore(baseCandles, cutoffTime);
    return endIdx < 0 ? [] : baseCandles.slice(0, endIdx + 1);
  }

  const endIdx = cutoffTime === null ? baseCandles.length - 1 : findLastIndexAtOrBefore(baseCandles, cutoffTime);
  if (endIdx < 0) return [];

  const out: Candle[] = [];
  let currentBucket = -1;
  let agg: Candle | null = null;

  for (let i = 0; i <= endIdx; i++) {
    const c = baseCandles[i];
    const bucket = getBucketStart(baseCandles, i, targetSec, session);

    if (bucket !== currentBucket) {
      if (agg) out.push(agg);
      currentBucket = bucket;
      agg = {
        time: bucket,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      };
    } else if (agg) {
      if (c.high > agg.high) agg.high = c.high;
      if (c.low < agg.low) agg.low = c.low;
      agg.close = c.close;
      agg.volume += c.volume;
    }
  }

  if (agg) out.push(agg);
  return out;
}

/**
 * O(1) incremental resampler for silky-smooth 60fps Bar Replay stepping
 * over huge 1-minute datasets (54,000+ bars) without re-scanning from index 0.
 */
export function resampleCandlesIncremental(
  prevDisplay: Candle[],
  baseCandles: Candle[],
  prevCursorIndex: number,
  nextCursorIndex: number,
  baseTimeframe: Timeframe,
  targetTimeframe: Timeframe,
  session = false
): Candle[] {
  if (
    prevDisplay.length === 0 ||
    nextCursorIndex < prevCursorIndex ||
    nextCursorIndex >= baseCandles.length
  ) {
    return resampleCandles(
      baseCandles,
      baseTimeframe,
      targetTimeframe,
      baseCandles[nextCursorIndex]?.time ?? null,
      session
    );
  }

  const baseSec = TIMEFRAME_SECONDS[baseTimeframe];
  const targetSec = TIMEFRAME_SECONDS[targetTimeframe];

  if (targetSec <= baseSec) {
    const out = prevDisplay.slice();
    for (let i = prevCursorIndex + 1; i <= nextCursorIndex; i++) {
      out.push(baseCandles[i]);
    }
    return out;
  }

  const out = prevDisplay.slice();
  let agg: Candle = { ...out[out.length - 1] };
  let currentBucket = getBucketStart(baseCandles, prevCursorIndex, targetSec, session);

  for (let i = prevCursorIndex + 1; i <= nextCursorIndex; i++) {
    const c = baseCandles[i];
    const bucket = getBucketStart(baseCandles, i, targetSec, session);
    if (bucket !== currentBucket) {
      out[out.length - 1] = agg;
      currentBucket = bucket;
      agg = {
        time: bucket,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      };
      out.push(agg);
    } else {
      if (c.high > agg.high) agg.high = c.high;
      if (c.low < agg.low) agg.low = c.low;
      agg.close = c.close;
      agg.volume += c.volume;
    }
  }
  out[out.length - 1] = agg;
  return out;
}

/**
 * Chart series for a timeframe. With `native` bars (library data) the source file for that timeframe
 * is shown as-is; during replay only its finished bars are used and the forming bar is built from
 * the base candles up to the cursor, so nothing from the future leaks.
 */
export function buildDisplay(
  base: Candle[],
  baseTimeframe: Timeframe,
  targetTimeframe: Timeframe,
  cutoffTime: number | null,
  session: boolean,
  native?: Candle[]
): Candle[] {
  if (!native || targetTimeframe === baseTimeframe) {
    return resampleCandles(base, baseTimeframe, targetTimeframe, cutoffTime, session);
  }
  if (cutoffTime === null) return native;
  const end = findLastIndexAtOrBefore(base, cutoffTime);
  if (end < 0) return [];
  const tfSec = TIMEFRAME_SECONDS[targetTimeframe];
  const key = getBucketStart(base, end, tfSec, session);
  let start = end;
  while (start > 0 && getBucketStart(base, start - 1, tfSec, session) === key) start -= 1;
  const forming: Candle = { ...base[start], time: key };
  for (let i = start + 1; i <= end; i++) {
    const c = base[i];
    forming.high = Math.max(forming.high, c.high);
    forming.low = Math.min(forming.low, c.low);
    forming.close = c.close;
    forming.volume += c.volume;
  }
  const out = native.slice(0, findLastIndexAtOrBefore(native, key - tfSec) + 1);
  out.push(forming);
  return out;
}

/**
 * Binary search returning the largest index i where candles[i].time <= time.
 * Returns -1 if all candles are strictly after `time`.
 */
export function findLastIndexAtOrBefore(candles: Candle[], time: number): number {
  let lo = 0;
  let hi = candles.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (candles[mid].time <= time) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/**
 * Binary search returning the index of the nearest candle by timestamp.
 */
export function findNearestCandleIndex(candles: Candle[], time: number): number {
  if (candles.length === 0) return -1;
  const idx = findLastIndexAtOrBefore(candles, time);
  if (idx < 0) return 0;
  if (idx >= candles.length - 1) return candles.length - 1;
  const d0 = Math.abs(candles[idx].time - time);
  const d1 = Math.abs(candles[idx + 1].time - time);
  return d0 <= d1 ? idx : idx + 1;
}
