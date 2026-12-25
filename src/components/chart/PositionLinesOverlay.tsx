import React, { useEffect, useState } from 'react';
import { IChartApi, ISeriesApi } from 'lightweight-charts';
import { X } from 'lucide-react';
import { useTradingStore } from '../../store/useTradingStore';
import { formatMoney, formatPrice } from '../../utils/format';

interface PositionLinesOverlayProps {
  chart: IChartApi | null;
  series: ISeriesApi<'Candlestick'> | null;
  chartWidth: number;
  chartHeight: number;
}

interface LineDrag {
  kind: 'pos-sl' | 'pos-tp' | 'ord-trigger';
  id: string;
}

/**
 * Renders live horizontal price lines for Open Positions (Entry, draggable SL & TP)
 * and Pending Orders directly over the chart canvas, with crisp one-click actions.
 */
export const PositionLinesOverlay: React.FC<PositionLinesOverlayProps> = ({
  chart,
  series,
  chartWidth,
  chartHeight,
}) => {
  const positions = useTradingStore((s) => s.positions);
  const orders = useTradingStore((s) => s.orders);
  const account = useTradingStore((s) => s.account);
  const precision = useTradingStore((s) => s.datasetMeta.pricePrecision);
  const updatePositionLevels = useTradingStore((s) => s.updatePositionLevels);
  const modifyOrder = useTradingStore((s) => s.modifyOrder);
  const cancelOrder = useTradingStore((s) => s.cancelOrder);
  const moveSlToBreakeven = useTradingStore((s) => s.moveSlToBreakeven);
  const partialClosePosition = useTradingStore((s) => s.partialClosePosition);
  const closePosition = useTradingStore((s) => s.closePosition);

  const [, forceTick] = useState(0);
  const [dragging, setDragging] = useState<LineDrag | null>(null);

  // Sync line vertical positions smoothly whenever chart pans/zooms/updates
  useEffect(() => {
    if (!chart) return;
    let rafId: number | null = null;
    const schedule = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        forceTick((t) => t + 1);
      });
    };
    const ts = chart.timeScale();
    ts.subscribeVisibleLogicalRangeChange(schedule);
    return () => {
      ts.unsubscribeVisibleLogicalRangeChange(schedule);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [chart]);

  // Also force tick on global pointer move over chart (catches manual price-axis drag!)
  useEffect(() => {
    if (!chart || !dragging || !series) return;
    let rafId: number | null = null;
    let lastClientY = 0;

    const applyDrag = () => {
      rafId = null;
      const stage = document.getElementById('pa-chart-stage');
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const localY = Math.max(0, Math.min(chart.paneSize().height || rect.height, lastClientY - rect.top));
      const price = series.coordinateToPrice(localY);
      if (price === null || !Number.isFinite(price)) return;
      const rounded = Number(price.toFixed(precision));
      const state = useTradingStore.getState();

      if (dragging.kind === 'pos-sl' || dragging.kind === 'pos-tp') {
        const p = state.positions.find((x) => x.id === dragging.id);
        if (!p) return;
        const bar = state.baseCandles[state.replay.active ? state.replay.cursorIndex : state.baseCandles.length - 1];
        const ref = bar?.close ?? p.entryPrice;
        const dir = p.side === 'buy' ? 1 : -1;
        if (dragging.kind === 'pos-sl') {
          if ((ref - rounded) * dir <= 0) return; // Prevent dragging SL past market price into instant stop-out
          updatePositionLevels(p.id, rounded, p.takeProfit);
        } else {
          if ((rounded - ref) * dir <= 0) return; // Prevent dragging TP past market price
          updatePositionLevels(p.id, p.stopLoss, rounded);
        }
      } else if (dragging.kind === 'ord-trigger') {
        modifyOrder(dragging.id, { limitPrice: rounded });
      }
    };

    const onMove = (e: PointerEvent) => {
      lastClientY = e.clientY;
      if (rafId === null) rafId = requestAnimationFrame(applyDrag);
    };
    const onUp = () => setDragging(null);

    window.addEventListener('pointermove', onMove as EventListener);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove as EventListener);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [chart, series, dragging, precision, updatePositionLevels, modifyOrder]);

  if (!chart || !series || (positions.length === 0 && orders.every((o) => o.status !== 'pending'))) {
    return null;
  }

  const pane = chart.paneSize();
  const lineRight = Math.max(0, pane.width || chartWidth - 74);
  const plotH = Math.max(0, pane.height || chartHeight - 28);

  const pendingOrders = orders.filter((o) => o.status === 'pending');

  const getY = (price: number): number | null => {
    const y = series.priceToCoordinate(price);
    if (y === null || !Number.isFinite(y) || y < 0 || y > plotH) return null;
    return y;
  };

  return (
    <div
      data-ui-overlay="true"
      className="absolute inset-0 pointer-events-none z-20 overflow-hidden"
    >
      {/* Active Positions */}
      {positions.map((pos) => {
        const isBuy = pos.side === 'buy';
        const entryY = getY(pos.entryPrice);
        const slY = pos.stopLoss !== null ? getY(pos.stopLoss) : null;
        const tpY = pos.takeProfit !== null ? getY(pos.takeProfit) : null;
        const pnlPos = pos.unrealizedPnL >= 0;

        return (
          <React.Fragment key={pos.id}>
            {/* Entry line */}
            {entryY !== null && (
              <div
                className="absolute left-0 flex items-center"
                style={{ top: entryY, width: lineRight, transform: 'translateY(-50%)' }}
              >
                <div
                  className={`w-full border-t ${
                    isBuy ? 'border-[#26a69a]/80' : 'border-[#ef5350]/80'
                  }`}
                />
                <div className="absolute right-2 flex items-center gap-0.5 pointer-events-auto shadow-md rounded overflow-hidden border border-[#363c4e] text-[10px] font-mono">
                  <span
                    className={`px-1.5 py-0.5 font-semibold text-white ${
                      isBuy ? 'bg-[#26a69a]' : 'bg-[#ef5350]'
                    }`}
                  >
                    {isBuy ? 'LONG' : 'SHORT'} {pos.quantity}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 bg-[#1e222d] font-medium ${
                      pnlPos ? 'text-[#26a69a]' : 'text-[#ef5350]'
                    }`}
                  >
                    {formatMoney(pos.unrealizedPnL, account.currency, { signed: true })}
                  </span>
                  <button
                    title="Move SL to Breakeven"
                    onClick={() => moveSlToBreakeven(pos.id)}
                    className="px-1.5 py-0.5 bg-[#252936] hover:bg-[#363c4e] text-[#d1d4dc] transition-colors"
                  >
                    BE
                  </button>
                  <button
                    title="Partial Close (50%)"
                    onClick={() => partialClosePosition(pos.id)}
                    className="px-1.5 py-0.5 bg-[#252936] hover:bg-[#363c4e] text-[#d1d4dc] transition-colors"
                  >
                    50%
                  </button>
                  <button
                    title="Close Position"
                    onClick={() => closePosition(pos.id)}
                    className="px-1 py-0.5 bg-[#252936] hover:bg-[#ef5350] text-[#d1d4dc] hover:text-white transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}

            {/* Draggable Stop Loss line */}
            {pos.stopLoss !== null && slY !== null && (() => {
              const projected =
                (isBuy ? pos.stopLoss - pos.entryPrice : pos.entryPrice - pos.stopLoss) * pos.quantity;
              return (
                <div
                  className="absolute left-0 flex items-center cursor-ns-resize pointer-events-auto group"
                  style={{ top: slY, width: lineRight, height: 14, transform: 'translateY(-50%)' }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDragging({ kind: 'pos-sl', id: pos.id });
                  }}
                >
                  <div className="w-full border-t border-dashed border-[#ef5350]/90 group-hover:border-[#f7525f]" />
                  <div className="absolute right-2 flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#ef5350]/90 text-white text-[10px] font-mono shadow">
                    <span>SL</span>
                    <span>{formatPrice(pos.stopLoss, precision)}</span>
                    <span className="opacity-85">
                      ({formatMoney(projected, account.currency, { signed: true, decimals: 0 })})
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Draggable Take Profit line */}
            {pos.takeProfit !== null && tpY !== null && (() => {
              const projected =
                (isBuy ? pos.takeProfit - pos.entryPrice : pos.entryPrice - pos.takeProfit) * pos.quantity;
              return (
                <div
                  className="absolute left-0 flex items-center cursor-ns-resize pointer-events-auto group"
                  style={{ top: tpY, width: lineRight, height: 14, transform: 'translateY(-50%)' }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDragging({ kind: 'pos-tp', id: pos.id });
                  }}
                >
                  <div className="w-full border-t border-dashed border-[#26a69a]/90 group-hover:border-[#2bbd9e]" />
                  <div className="absolute right-2 flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#26a69a]/90 text-white text-[10px] font-mono shadow">
                    <span>TP</span>
                    <span>{formatPrice(pos.takeProfit, precision)}</span>
                    <span className="opacity-85">
                      ({formatMoney(projected, account.currency, { signed: true, decimals: 0 })})
                    </span>
                  </div>
                </div>
              );
            })()}
          </React.Fragment>
        );
      })}

      {/* Pending Limit / Stop Orders */}
      {pendingOrders.map((ord) => {
        const y = getY(ord.limitPrice);
        if (y === null) return null;
        const isBuy = ord.side === 'buy';
        return (
          <div
            key={ord.id}
            className="absolute left-0 flex items-center cursor-ns-resize pointer-events-auto"
            style={{ top: y, width: lineRight, height: 14, transform: 'translateY(-50%)' }}
            onPointerDown={(e) => {
              e.stopPropagation();
              setDragging({ kind: 'ord-trigger', id: ord.id });
            }}
          >
            <div
              className={`w-full border-t border-dotted ${
                isBuy ? 'border-[#2962ff]' : 'border-[#f59e0b]'
              }`}
            />
            <div className="absolute right-2 flex items-center gap-0.5 rounded overflow-hidden border border-[#363c4e] text-[10px] font-mono shadow">
              <span
                className={`px-1.5 py-0.5 font-medium text-white ${
                  isBuy ? 'bg-[#2962ff]' : 'bg-[#f59e0b]'
                }`}
              >
                {ord.side.toUpperCase()} {ord.type.toUpperCase()} {ord.quantity}
              </span>
              <span className="px-1.5 py-0.5 bg-[#1e222d] text-[#d1d4dc]">
                @ {formatPrice(ord.limitPrice, precision)}
              </span>
              <button
                title="Cancel Order"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => cancelOrder(ord.id)}
                className="px-1 py-0.5 bg-[#252936] hover:bg-[#ef5350] text-[#d1d4dc] hover:text-white"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
