import { useTradingStore } from '../../store/useTradingStore';
import { IChartApi, ISeriesApi, Logical, Time } from 'lightweight-charts';
import {
  AnchorPoint,
  Candle,
  DrawingObject,
  PositionBoxDrawing,
  TIMEFRAME_SECONDS,
  Timeframe,
} from '../../types/trading';
import { findLastIndexAtOrBefore, findNearestCandleIndex } from '../../data/resampler';
import { calculateRiskQuantity } from '../../engine/matchingEngine';

export interface ChartCoordContext {
  chart: IChartApi;
  series: ISeriesApi<'Candlestick'>;
  candles: Candle[];
  timeframe: Timeframe;
  /** Exact candlestick plot width excluding right price scale */
  plotW: number;
  /** Exact candlestick plot height excluding bottom time scale */
  plotH: number;
  /** Full canvas container width including right price scale */
  totalW: number;
  /** Full canvas container height including bottom time scale */
  totalH: number;
}

export interface HandleDescriptor {
  id: string;
  x: number;
  y: number;
  cursor: string;
}

/**
 * ============================================================================
 * TradingView-Style Unified Logical Bar Space Coordinate Math
 * ============================================================================
 * Why logical indices matter:
 *   On intraday markets (NSE/BSE 09:15–15:29 IST), consecutive bars across an
 *   overnight close are 17h46m apart (63,960s) and across a weekend are
 *   65h45m apart (236,700s) — yet visually they are EXACTLY 1 logical bar apart!
 *
 *   Computing move/resize deltas in raw timestamp seconds (`dt = t2 - t1`)
 *   causes shapes to explode/teleport across gaps ("another dimension").
 *
 *   By converting strictly through continuous logical bar indices:
 *     time  <->  logicalIndex (float)  <->  pixel X
 *     price <->  pixel Y
 *   every drag, resize, zoom, pan, gap, and timeframe switch stays 100% locked!
 */

/** Exact candle bar spacing in pixels (safe fallback if options unset) */
function getBarSpacing(ctx: ChartCoordContext): number {
  const opt = ctx.chart.timeScale().options().barSpacing;
  if (typeof opt === 'number' && Number.isFinite(opt) && opt > 0.1) return opt;
  return 8;
}

/**
 * Convert a Unix timestamp (seconds UTC) into a continuous logical bar index.
 * - Matches exact candle timestamps to integer index `i`
 * - Interpolates between surrounding candles when switching timeframes
 * - Extrapolates cleanly before bar 0 and after bar N-1 using `timeframe` seconds
 */
export function timeToLogical(ctx: ChartCoordContext, time: number): number | null {
  const { candles, timeframe } = ctx;
  if (candles.length === 0 || !Number.isFinite(time)) return null;

  const first = candles[0];
  const lastIdx = candles.length - 1;
  const last = candles[lastIdx];
  const tfSec = TIMEFRAME_SECONDS[timeframe];

  if (time <= first.time) {
    return (time - first.time) / tfSec;
  }
  if (time >= last.time) {
    return lastIdx + (time - last.time) / tfSec;
  }

  const idx = findLastIndexAtOrBefore(candles, time);
  if (idx < 0) return 0;
  if (idx >= lastIdx) return lastIdx;

  const c0 = candles[idx];
  if (c0.time === time) return idx;
  const c1 = candles[idx + 1];
  const span = c1.time - c0.time;
  if (span <= 0) return idx;
  return idx + (time - c0.time) / span;
}

/**
 * Convert a continuous (or rounded) logical bar index into a Unix timestamp (seconds UTC).
 * Preserves exact bar alignment inside the loaded dataset and projects uniformly
 * into future/past empty space without jumping across session gaps.
 */
export function logicalToTime(ctx: ChartCoordContext, logical: number): number | null {
  const { candles, timeframe } = ctx;
  if (candles.length === 0 || !Number.isFinite(logical)) return null;

  const lastIdx = candles.length - 1;
  const tfSec = TIMEFRAME_SECONDS[timeframe];
  const rounded = Math.round(logical);

  if (rounded < 0) {
    return candles[0].time + rounded * tfSec;
  }
  if (rounded > lastIdx) {
    return candles[lastIdx].time + (rounded - lastIdx) * tfSec;
  }
  return candles[rounded].time;
}

/**
 * Convert plot X pixel coordinate to continuous logical bar index.
 * Uses `lightweight-charts`'s native `coordinateToLogical`, with safe barSpacing fallback.
 */
export function xToLogical(ctx: ChartCoordContext, x: number): number | null {
  if (ctx.candles.length === 0 || !Number.isFinite(x)) return null;
  const ts = ctx.chart.timeScale();
  const logical = ts.coordinateToLogical(x);
  if (logical !== null && Number.isFinite(logical)) return logical;

  // Fallback extrapolate from the rightmost candle
  const lastIdx = ctx.candles.length - 1;
  const xLast = ts.logicalToCoordinate(lastIdx as Logical);
  if (xLast === null) return lastIdx;
  return lastIdx + (x - xLast) / getBarSpacing(ctx);
}

/**
 * Convert logical bar index directly to plot X pixel coordinate.
 */
export function logicalToX(ctx: ChartCoordContext, logical: number): number | null {
  if (ctx.candles.length === 0 || !Number.isFinite(logical)) return null;
  const ts = ctx.chart.timeScale();
  const coord = ts.logicalToCoordinate(logical as Logical);
  if (coord !== null && Number.isFinite(coord)) return coord;

  const lastIdx = ctx.candles.length - 1;
  const xLast = ts.logicalToCoordinate(lastIdx as Logical);
  if (xLast === null) return null;
  return xLast + (logical - lastIdx) * getBarSpacing(ctx);
}

/**
 * Pixel-accurate mapping from Unix timestamp (seconds UTC) to plot X coordinate.
 */
export function timeToX(ctx: ChartCoordContext, time: number): number | null {
  const { candles, chart } = ctx;
  if (candles.length === 0 || !Number.isFinite(time)) return null;

  // Fast path: exact match inside loaded dataset
  const direct = chart.timeScale().timeToCoordinate(time as Time);
  if (direct !== null && Number.isFinite(direct)) return direct;

  const logical = timeToLogical(ctx, time);
  if (logical === null) return null;
  return logicalToX(ctx, logical);
}

/**
 * Pixel-accurate mapping from plot X coordinate to Unix timestamp (seconds UTC).
 */
export function xToTime(ctx: ChartCoordContext, x: number): number | null {
  const logical = xToLogical(ctx, x);
  if (logical === null) return null;
  return logicalToTime(ctx, logical);
}

export function priceToY(ctx: ChartCoordContext, price: number): number | null {
  if (!Number.isFinite(price)) return null;
  const y = ctx.series.priceToCoordinate(price);
  return y !== null && Number.isFinite(y) ? y : null;
}

export function yToPrice(ctx: ChartCoordContext, y: number): number | null {
  if (!Number.isFinite(y)) return null;
  const clampedY = Math.max(0, Math.min(ctx.plotH, y));
  const p = ctx.series.coordinateToPrice(clampedY);
  return p !== null && Number.isFinite(p) ? p : null;
}

/**
 * Unclamped price conversion used during whole-drawing vertical translation
 * so dragging a box slightly past the top/bottom doesn't distort its height.
 */
export function yToPriceRaw(ctx: ChartCoordContext, y: number): number | null {
  if (!Number.isFinite(y)) return null;
  const p = ctx.series.coordinateToPrice(y);
  return p !== null && Number.isFinite(p) ? p : null;
}

/**
 * Pure TradingView-style translation helper:
 * Moves ANY drawing by exact `(deltaBars, deltaY)` in logical bar space + pixel Y space.
 *
 * Guarantees:
 *   - Moving a zone across overnight/weekend gaps preserves exact candle width!
 *   - Zero drift or distortion on repeated mousemove frames (always computed from `orig`)!
 *   - Works identically on mouse and touch!
 */
export function translateDrawing(
  ctx: ChartCoordContext,
  orig: DrawingObject,
  deltaBars: number,
  deltaY: number
): DrawingObject {
  const shiftAnchor = (a: AnchorPoint): AnchorPoint => {
    const baseLog = timeToLogical(ctx, a.time);
    const baseY = priceToY(ctx, a.price);
    const nextTime = baseLog !== null ? logicalToTime(ctx, baseLog + deltaBars) : a.time;
    const nextPrice = baseY !== null ? yToPriceRaw(ctx, baseY + deltaY) : a.price;
    return {
      time: nextTime !== null && Number.isFinite(nextTime) ? nextTime : a.time,
      price: nextPrice !== null && Number.isFinite(nextPrice) ? nextPrice : a.price,
    };
  };

  const shiftPriceOnly = (price: number): number => {
    const baseY = priceToY(ctx, price);
    if (baseY === null) return price;
    const nextP = yToPriceRaw(ctx, baseY + deltaY);
    return nextP !== null && Number.isFinite(nextP) ? nextP : price;
  };

  const shiftTimeOnly = (time: number): number => {
    const baseLog = timeToLogical(ctx, time);
    if (baseLog === null) return time;
    const nextT = logicalToTime(ctx, baseLog + deltaBars);
    return nextT !== null && Number.isFinite(nextT) ? nextT : time;
  };

  switch (orig.type) {
    case 'hline':
      return { ...orig, price: shiftPriceOnly(orig.price) };
    case 'hray':
      return { ...orig, anchor: shiftAnchor(orig.anchor) };
    case 'trendline':
    case 'fib':
    case 'rectangle':
      return {
        ...orig,
        start: shiftAnchor(orig.start),
        end: shiftAnchor(orig.end),
      };
    case 'longPosition':
    case 'shortPosition':
      return {
        ...orig,
        entry: shiftAnchor(orig.entry),
        endTime: shiftTimeOnly(orig.endTime),
        stopLoss: shiftPriceOnly(orig.stopLoss),
        takeProfit: shiftPriceOnly(orig.takeProfit),
      };
  }
}

/**
 * Ensures rectangles always store normalized `start = (minTime, maxPrice)` (Top-Left)
 * and `end = (maxTime, minPrice)` (Bottom-Right) so handles & labels never invert.
 */
export function normalizeDrawing(d: DrawingObject): DrawingObject {
  if (d.type === 'rectangle') {
    return {
      ...d,
      start: {
        time: Math.min(d.start.time, d.end.time),
        price: Math.max(d.start.price, d.end.price),
      },
      end: {
        time: Math.max(d.start.time, d.end.time),
        price: Math.min(d.start.price, d.end.price),
      },
    };
  }
  return d;
}

export interface SnapResult {
  anchor: AnchorPoint;
  snapped: boolean;
  label?: string;
}

/**
 * Magnet Mode: snap anchor point to nearest OHLC wick or body within `thresholdPx`.
 */
export function snapAnchorToOhlc(
  ctx: ChartCoordContext,
  x: number,
  y: number,
  enabled: boolean,
  thresholdPx = 15
): SnapResult | null {
  const clampedX = Math.max(0, Math.min(ctx.plotW, x));
  const clampedY = Math.max(0, Math.min(ctx.plotH, y));
  const rawTime = xToTime(ctx, clampedX);
  const rawPrice = yToPrice(ctx, clampedY);
  if (rawTime === null || rawPrice === null) return null;

  if (!enabled || ctx.candles.length === 0) {
    return { anchor: { time: rawTime, price: rawPrice }, snapped: false };
  }

  const idx = findNearestCandleIndex(ctx.candles, rawTime);
  if (idx < 0) return { anchor: { time: rawTime, price: rawPrice }, snapped: false };

  const candle = ctx.candles[idx];
  const candleX = timeToX(ctx, candle.time);
  if (candleX === null || Math.abs(candleX - clampedX) > Math.max(18, getBarSpacing(ctx) * 1.6)) {
    return { anchor: { time: rawTime, price: rawPrice }, snapped: false };
  }

  const candidates: Array<{ price: number; label: string }> = [
    { price: candle.high, label: 'H' },
    { price: candle.low, label: 'L' },
    { price: candle.open, label: 'O' },
    { price: candle.close, label: 'C' },
  ];

  let best: { price: number; label: string; dist: number } | null = null;
  for (const c of candidates) {
    const cy = priceToY(ctx, c.price);
    if (cy === null) continue;
    const dist = Math.abs(cy - clampedY);
    if (dist <= thresholdPx && (!best || dist < best.dist)) {
      best = { price: c.price, label: c.label, dist };
    }
  }

  if (best) {
    return {
      anchor: { time: candle.time, price: best.price },
      snapped: true,
      label: best.label,
    };
  }

  return { anchor: { time: rawTime, price: rawPrice }, snapped: false };
}

/**
 * Returns draggable anchor handles in pixel coordinates strictly inside the plot area.
 */
export function getDrawingHandles(ctx: ChartCoordContext, d: DrawingObject): HandleDescriptor[] {
  switch (d.type) {
    case 'hline': {
      const y = priceToY(ctx, d.price);
      if (y === null || y < 0 || y > ctx.plotH) return [];
      return [{ id: 'price', x: ctx.plotW * 0.5, y, cursor: 'ns-resize' }];
    }
    case 'hray': {
      const x = timeToX(ctx, d.anchor.time);
      const y = priceToY(ctx, d.anchor.price);
      if (x === null || y === null) return [];
      return [{ id: 'anchor', x, y, cursor: 'move' }];
    }
    case 'trendline':
    case 'fib': {
      const x1 = timeToX(ctx, d.start.time);
      const y1 = priceToY(ctx, d.start.price);
      const x2 = timeToX(ctx, d.end.time);
      const y2 = priceToY(ctx, d.end.price);
      const out: HandleDescriptor[] = [];
      if (x1 !== null && y1 !== null) out.push({ id: 'start', x: x1, y: y1, cursor: 'move' });
      if (x2 !== null && y2 !== null) out.push({ id: 'end', x: x2, y: y2, cursor: 'move' });
      return out;
    }
    case 'rectangle': {
      const x1 = timeToX(ctx, d.start.time);
      const y1 = priceToY(ctx, d.start.price);
      const x2 = timeToX(ctx, d.end.time);
      const y2 = priceToY(ctx, d.end.price);
      if (x1 === null || y1 === null || x2 === null || y2 === null) return [];
      const left = Math.min(x1, x2);
      const right = d.extendRight ? Math.max(left + 20, ctx.plotW - 12) : Math.max(x1, x2);
      const top = Math.min(y1, y2);
      const bottom = Math.max(y1, y2);
      const handleRight = Math.max(x1, x2);
      const midX = (left + handleRight) / 2;
      const midY = (top + bottom) / 2;
      const handles: HandleDescriptor[] = [
        { id: 'nw', x: left, y: top, cursor: 'nwse-resize' },
        { id: 'ne', x: handleRight, y: top, cursor: 'nesw-resize' },
        { id: 'sw', x: left, y: bottom, cursor: 'nesw-resize' },
        { id: 'se', x: handleRight, y: bottom, cursor: 'nwse-resize' },
      ];
      if (Math.abs(right - left) > 36) {
        handles.push(
          { id: 'n', x: midX, y: top, cursor: 'ns-resize' },
          { id: 's', x: midX, y: bottom, cursor: 'ns-resize' }
        );
      }
      if (bottom - top > 24) {
        handles.push(
          { id: 'w', x: left, y: midY, cursor: 'ew-resize' },
          { id: 'e', x: handleRight, y: midY, cursor: 'ew-resize' }
        );
      }
      return handles;
    }
    case 'longPosition':
    case 'shortPosition': {
      const x1 = timeToX(ctx, d.entry.time);
      const x2 = timeToX(ctx, d.endTime);
      const yE = priceToY(ctx, d.entry.price);
      const ySL = priceToY(ctx, d.stopLoss);
      const yTP = priceToY(ctx, d.takeProfit);
      if (x1 === null || x2 === null || yE === null || ySL === null || yTP === null) return [];
      const left = Math.min(x1, x2);
      const right = Math.max(x1, x2);
      const midX = (left + right) / 2;
      return [
        { id: 'entry', x: x1, y: yE, cursor: 'move' },
        { id: 'width', x: x2, y: yE, cursor: 'ew-resize' },
        { id: 'sl', x: midX, y: ySL, cursor: 'ns-resize' },
        { id: 'tp', x: midX, y: yTP, cursor: 'ns-resize' },
      ];
    }
  }
}

export function hitTestHandle(
  handles: HandleDescriptor[],
  x: number,
  y: number,
  radius = 10
): HandleDescriptor | null {
  let closest: { h: HandleDescriptor; dist: number } | null = null;
  for (const h of handles) {
    const dist = Math.hypot(h.x - x, h.y - y);
    if (dist <= radius && (!closest || dist < closest.dist)) {
      closest = { h, dist };
    }
  }
  return closest?.h ?? null;
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/**
 * Hit-test drawing strictly inside the candlestick plot pane (excludes axes).
 */
export function hitTestDrawing(
  ctx: ChartCoordContext,
  d: DrawingObject,
  x: number,
  y: number,
  isTouch = false
): boolean {
  if (d.hidden) return false;
  if (x < 0 || y < 0 || x > ctx.plotW || y > ctx.plotH) return false;
  const pad = isTouch ? 12 : 6;

  switch (d.type) {
    case 'hline': {
      const py = priceToY(ctx, d.price);
      return py !== null && Math.abs(y - py) <= pad;
    }
    case 'hray': {
      const ax = timeToX(ctx, d.anchor.time);
      const ay = priceToY(ctx, d.anchor.price);
      return ax !== null && ay !== null && x >= ax - pad && Math.abs(y - ay) <= pad;
    }
    case 'trendline': {
      let x1 = timeToX(ctx, d.start.time);
      let y1 = priceToY(ctx, d.start.price);
      let x2 = timeToX(ctx, d.end.time);
      let y2 = priceToY(ctx, d.end.price);
      if (x1 === null || y1 === null || x2 === null || y2 === null) return false;

      if (d.extendRight || d.extendLeft) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        if (Math.abs(dx) > 0.001) {
          const slope = dy / dx;
          if (d.extendRight) {
            if (x2 >= x1) {
              y2 = y1 + slope * (ctx.plotW - x1);
              x2 = ctx.plotW;
            } else {
              y1 = y2 + slope * (ctx.plotW - x2);
              x1 = ctx.plotW;
            }
          }
          if (d.extendLeft) {
            if (x1 <= x2) {
              y1 = y2 + slope * (0 - x2);
              x1 = 0;
            } else {
              y2 = y1 + slope * (0 - x1);
              x2 = 0;
            }
          }
        }
      }
      return distToSegment(x, y, x1, y1, x2, y2) <= pad + 2;
    }
    case 'rectangle': {
      const x1 = timeToX(ctx, d.start.time);
      const y1 = priceToY(ctx, d.start.price);
      const x2 = timeToX(ctx, d.end.time);
      const y2 = priceToY(ctx, d.end.price);
      if (x1 === null || y1 === null || x2 === null || y2 === null) return false;
      const left = Math.min(x1, x2);
      const right = d.extendRight ? ctx.plotW : Math.max(x1, x2);
      const top = Math.min(y1, y2);
      const bottom = Math.max(y1, y2);
      return x >= left - pad && x <= right + pad && y >= top - pad && y <= bottom + pad;
    }
    case 'fib': {
      const x1 = timeToX(ctx, d.start.time);
      const x2 = timeToX(ctx, d.end.time);
      if (x1 === null || x2 === null) return false;
      const left = Math.min(x1, x2);
      const right = d.extendRight ? ctx.plotW : Math.max(x1, x2);
      if (x < left - pad || x > right + pad) return false;
      const diff = d.start.price - d.end.price;
      for (const lvl of d.levels) {
        if (!lvl.visible) continue;
        const p = d.end.price + diff * lvl.ratio;
        const ly = priceToY(ctx, p);
        if (ly !== null && Math.abs(y - ly) <= pad) return true;
      }
      return false;
    }
    case 'longPosition':
    case 'shortPosition': {
      const x1 = timeToX(ctx, d.entry.time);
      const x2 = timeToX(ctx, d.endTime);
      const ySL = priceToY(ctx, d.stopLoss);
      const yTP = priceToY(ctx, d.takeProfit);
      if (x1 === null || x2 === null || ySL === null || yTP === null) return false;
      const left = Math.min(x1, x2);
      const right = Math.max(x1, x2);
      const top = Math.min(ySL, yTP);
      const bottom = Math.max(ySL, yTP);
      return x >= left - pad && x <= right + pad && y >= top - pad && y <= bottom + pad;
    }
  }
}

export interface PositionBoxMetrics {
  side: 'buy' | 'sell';
  entry: number;
  stopLoss: number;
  takeProfit: number;
  riskPoints: number;
  rewardPoints: number;
  rr: number;
  quantity: number;
  riskAmount: number;
  rewardAmount: number;
}

export function computePositionBoxMetrics(
  d: PositionBoxDrawing,
  accountBalance: number,
  defaultRiskPercent: number
): PositionBoxMetrics {
  const isLong = d.type === 'longPosition';
  const riskPoints = Math.abs(d.entry.price - d.stopLoss);
  const rewardPoints = Math.abs(d.takeProfit - d.entry.price);
  const rr = riskPoints > 1e-6 ? rewardPoints / riskPoints : 0;
  const qty =
    d.quantity > 0
      ? d.quantity
      : calculateRiskQuantity(
          accountBalance,
          d.accountRiskPercent ?? defaultRiskPercent,
          d.entry.price,
          d.stopLoss, useTradingStore.getState().datasetMeta.lotSize);
  return {
    side: isLong ? 'buy' : 'sell',
    entry: d.entry.price,
    stopLoss: d.stopLoss,
    takeProfit: d.takeProfit,
    riskPoints,
    rewardPoints,
    rr,
    quantity: qty,
    riskAmount: riskPoints * qty,
    rewardAmount: rewardPoints * qty,
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace('#', '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return `rgba(41, 98, 255, ${alpha})`;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
