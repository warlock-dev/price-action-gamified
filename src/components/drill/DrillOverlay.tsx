import React, { useEffect, useState } from 'react';
import { IChartApi, ISeriesApi } from 'lightweight-charts';
import { Drill, Side, zonesOf } from './drillLogic';

interface DrillOverlayProps {
  chart: IChartApi | null;
  series: ISeriesApi<'Candlestick'> | null;
  drill: Drill;
  offset: number;
  side: Side;
  livePrice: number;
  stop?: number;
  target?: number;
  lateIndices: number[];
}

/**
 * Lightweight synchronized visual overlay for Drill Lab:
 * - Shaded amber/red Supply & Demand zone bands with 50% equilibrium midline
 * - Shaded Risk (red) & Reward (green) box with live R:R pill
 * - Subtle pending first-tap horizontal guide
 */
export const DrillOverlay: React.FC<DrillOverlayProps> = ({
  chart,
  series,
  drill,
  offset,
  side,
  livePrice,
  stop,
  target,
  lateIndices,
}) => {
  const [, forceTick] = useState(0);

  useEffect(() => {
    if (!chart) return;
    let raf: number | null = null;
    const bump = () => {
      if (raf !== null) return;
      raf = requestAnimationFrame(() => {
        raf = null;
        forceTick((t) => t + 1);
      });
    };
    const ts = chart.timeScale();
    ts.subscribeVisibleLogicalRangeChange(bump);
    const id = window.setInterval(bump, 250);
    return () => {
      ts.unsubscribeVisibleLogicalRangeChange(bump);
      window.clearInterval(id);
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, [chart]);

  if (!chart || !series) return null;

  const pane = chart.paneSize();
  const plotW = pane.width || 0;
  const plotH = pane.height || 0;
  if (plotW <= 0 || plotH <= 0) return null;

  const yOf = (price: number) => {
    const y = series.priceToCoordinate(price - offset);
    return y !== null && Number.isFinite(y) ? y : null;
  };

  const zones = zonesOf(drill.levels);
  const trade = drill.trade;
  const entryP = trade?.entry ?? livePrice;
  const slP = trade?.stop ?? stop;
  const tpP = trade?.target ?? target;
  const activeSide = trade?.side ?? side;
  const dir = activeSide === 'long' ? 1 : -1;

  const yEntry = entryP > 0 ? yOf(entryP) : null;
  const yStop = slP !== undefined ? yOf(slP) : null;
  const yTarget = tpP !== undefined ? yOf(tpP) : null;

  const risk = slP !== undefined ? Math.abs(entryP - slP) : 0;
  const reward = tpP !== undefined ? Math.abs(tpP - entryP) : 0;
  const rr = risk > 1e-6 && reward > 0 ? reward / risk : null;
  const validSl = slP !== undefined && (entryP - slP) * dir > 0;
  const validTp = tpP !== undefined && (tpP - entryP) * dir > 0;

  // Box covers rightmost 38% of visible plot so earlier candles stay crystal clear
  const boxLeft = Math.max(0, Math.round(plotW * 0.56));
  const boxWidth = Math.max(80, plotW - boxLeft - 6);

  return (
    <div
      className="absolute top-0 left-0 pointer-events-none overflow-hidden z-[5]"
      style={{ width: plotW, height: plotH }}
    >
      {/* Marked Zones (shaded bands + 50% equilibrium line) */}
      {zones.map(([lo, hi], idx) => {
        const yHi = yOf(hi);
        const yLo = yOf(lo);
        if (yHi === null || yLo === null) return null;
        const top = Math.min(yHi, yLo);
        const h = Math.max(2, Math.abs(yLo - yHi));
        const isLate = lateIndices.includes(idx);
        const borderColor = isLate ? 'rgba(239,83,80,0.65)' : 'rgba(245,158,11,0.7)';
        const fillColor = isLate ? 'rgba(239,83,80,0.12)' : 'rgba(245,158,11,0.14)';
        return (
          <div
            key={`${idx}-${lo}-${hi}`}
            style={{
              position: 'absolute',
              left: 0,
              width: plotW,
              top,
              height: h,
              backgroundColor: fillColor,
              borderTop: `1px solid ${borderColor}`,
              borderBottom: `1px solid ${borderColor}`,
            }}
          >
            {h >= 12 && (
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: '50%',
                  borderTop: `1px dashed ${isLate ? 'rgba(239,83,80,0.35)' : 'rgba(245,158,11,0.4)'}`,
                }}
              />
            )}
            <span
              className="absolute left-2 top-0.5 text-[9.5px] font-mono font-semibold px-1 rounded"
              style={{
                color: isLate ? '#fca5a5' : '#fcd34d',
                backgroundColor: 'rgba(19,23,34,0.65)',
              }}
            >
              {isLate ? `Z${idx + 1} (Late)` : `Zone ${idx + 1}`}
            </span>
          </div>
        );
      })}

      {/* Unpaired first zone tap */}
      {drill.levels.length % 2 === 1 && (() => {
        const p = drill.levels[drill.levels.length - 1];
        const y = yOf(p);
        if (y === null) return null;
        return (
          <div
            style={{
              position: 'absolute',
              left: 0,
              width: plotW,
              top: y,
              borderTop: '1px dashed #f59e0b',
            }}
          >
            <span className="absolute left-2 -top-4 text-[9.5px] font-mono px-1 rounded bg-[#f59e0b]/20 text-[#fcd34d]">
              Tap 2nd edge for zone
            </span>
          </div>
        );
      })()}

      {/* Risk (Red) & Reward (Green) Position Box */}
      {yEntry !== null && yStop !== null && validSl && (
        <div
          style={{
            position: 'absolute',
            left: boxLeft,
            width: boxWidth,
            top: Math.min(yEntry, yStop),
            height: Math.max(2, Math.abs(yStop - yEntry)),
            backgroundColor: 'rgba(239, 83, 80, 0.16)',
            border: '1px solid rgba(239, 83, 80, 0.45)',
          }}
        />
      )}

      {yEntry !== null && yTarget !== null && validTp && (
        <div
          style={{
            position: 'absolute',
            left: boxLeft,
            width: boxWidth,
            top: Math.min(yEntry, yTarget),
            height: Math.max(2, Math.abs(yTarget - yEntry)),
            backgroundColor: 'rgba(38, 166, 154, 0.16)',
            border: '1px solid rgba(38, 166, 154, 0.45)',
          }}
        >
          {rr !== null && (
            <span className="absolute right-1.5 top-1 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#131722]/85 text-[#5eead4] border border-[#26a69a]/40">
              {activeSide.toUpperCase()} {rr.toFixed(2)}R
            </span>
          )}
        </div>
      )}
    </div>
  );
};
