import React, { useState } from 'react';
import {
  ArrowRightToLine,
  Eye,
  EyeOff,
  Lock,
  Send,
  Settings2,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useTradingStore } from '../../store/useTradingStore';
import {
  DrawingObject,
  FibRetracementDrawing,
  LineStyle,
  PositionBoxDrawing,
  RectangleDrawing,
} from '../../types/trading';
import { computePositionBoxMetrics } from './drawingMath';

const COLOR_SWATCHES = [
  '#26a69a',
  '#ef5350',
  '#2962ff',
  '#f59e0b',
  '#ab47bc',
  '#26c6da',
  '#787b86',
  '#d1d4dc',
];

export const DrawingPropertiesBar: React.FC = () => {
  const selectedId = useTradingStore((s) => s.selectedDrawingId);
  const drawings = useTradingStore((s) => s.drawings);
  const updateDrawing = useTradingStore((s) => s.updateDrawing);
  const deleteDrawing = useTradingStore((s) => s.deleteDrawing);
  const account = useTradingStore((s) => s.account);
  const baseCandles = useTradingStore((s) => s.baseCandles);
  const replay = useTradingStore((s) => s.replay);
  const setOrderDraft = useTradingStore((s) => s.setOrderDraft);

  const [showFibLevels, setShowFibLevels] = useState(false);

  const drawing = drawings.find((d) => d.id === selectedId);
  if (!drawing) return null;

  const update = (patch: Partial<DrawingObject>) => updateDrawing(drawing.id, patch, true);

  const handlePlaceOrderFromBox = (box: PositionBoxDrawing) => {
    const metrics = computePositionBoxMetrics(box, account.balance, account.defaultRiskPercent);
    const bar = baseCandles[replay.active ? replay.cursorIndex : baseCandles.length - 1];
    const currentClose = bar?.close ?? metrics.entry;
    const isNearMarket = Math.abs(metrics.entry - currentClose) <= Math.max(0.5, currentClose * 0.00025);
    const isLong = metrics.side === 'buy';

    // Choose smart order type: Market if at current price, Limit for pullback, Stop for breakout
    let type: 'market' | 'limit' | 'stop' = 'limit';
    if (isNearMarket) {
      type = 'market';
    } else if ((isLong && metrics.entry > currentClose) || (!isLong && metrics.entry < currentClose)) {
      type = 'stop';
    }

    setOrderDraft({
      side: metrics.side,
      type,
      limitPrice: Number(metrics.entry.toFixed(2)),
      stopLoss: Number(metrics.stopLoss.toFixed(2)),
      takeProfit: Number(metrics.takeProfit.toFixed(2)),
      quantity: metrics.quantity,
      sourceLabel: box.label || `${isLong ? 'Long' : 'Short'} RR Box (1:${metrics.rr.toFixed(2)})`,
    });
  };

  return (
    <div data-ui-overlay="true" className="absolute top-9 left-1/2 -translate-x-1/2 z-30 flex flex-wrap justify-center max-w-[94vw] items-center gap-1.5 px-2.5 py-1.5 bg-[#1e222d]/95 backdrop-blur border border-[#363c4e] rounded-md shadow-xl">
      {/* Color Swatches */}
      {'color' in drawing && (
        <div className="flex items-center gap-1 pr-1.5 border-r border-[#2a2e39]">
          {COLOR_SWATCHES.slice(0, 6).map((c) => (
            <button
              key={c}
              title={`Color ${c}`}
              onClick={() => update({ color: c } as Partial<DrawingObject>)}
              className={`w-3.5 h-3.5 rounded-full transition-transform hover:scale-110 ${
                drawing.color === c ? 'ring-1 ring-white ring-offset-1 ring-offset-[#1e222d]' : ''
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      )}

      {/* Rectangle Specific Controls */}
      {drawing.type === 'rectangle' && (
        <>
          <div className="flex items-center gap-1 pr-1.5 border-r border-[#2a2e39]">
            <span className="text-[10px] text-[#787b86]">Fill</span>
            {COLOR_SWATCHES.slice(0, 5).map((c) => (
              <button
                key={c}
                title={`Zone fill ${c}`}
                onClick={() => update({ fillColor: c, borderColor: c } as Partial<RectangleDrawing>)}
                className={`w-3.5 h-3.5 rounded-sm transition-transform hover:scale-110 ${
                  drawing.fillColor === c ? 'ring-1 ring-white' : ''
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5 pr-1.5 border-r border-[#2a2e39]">
            <span className="text-[10px] text-[#787b86]">α</span>
            <input
              type="range"
              min={0.05}
              max={0.6}
              step={0.05}
              value={drawing.fillOpacity}
              onChange={(e) =>
                update({ fillOpacity: Number(e.target.value) } as Partial<RectangleDrawing>)
              }
              className="w-14 h-1 accent-[#2962ff] cursor-pointer"
            />
          </div>

          <input
            type="text"
            placeholder="Label (e.g. OB, FVG)"
            value={drawing.label ?? ''}
            onChange={(e) => updateDrawing(drawing.id, { label: e.target.value }, false)}
            className="w-28 bg-[#131722] border border-[#2a2e39] focus:border-[#2962ff] rounded px-1.5 py-0.5 text-[11px] text-[#d1d4dc] outline-none placeholder:text-[#5d606b]"
          />

          <button
            title="Extend Right (project zone to right edge of chart)"
            onClick={() => update({ extendRight: !drawing.extendRight } as Partial<RectangleDrawing>)}
            className={`px-1.5 py-0.5 rounded flex items-center gap-1 text-[11px] transition-colors ${
              drawing.extendRight
                ? 'bg-[#2962ff]/20 text-[#5b8cff] border border-[#2962ff]/50'
                : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#2a2e39]'
            }`}
          >
            <ArrowRightToLine className="w-3.5 h-3.5" />
            <span>Extend →</span>
          </button>

          <select
            title="Label Position"
            value={drawing.labelPosition}
            onChange={(e) =>
              update({ labelPosition: e.target.value as RectangleDrawing['labelPosition'] } as Partial<RectangleDrawing>)
            }
            className="bg-[#131722] border border-[#2a2e39] rounded px-1 py-0.5 text-[10px] text-[#d1d4dc] outline-none"
          >
            <option value="top-left">Top-L</option>
            <option value="center">Center</option>
            <option value="top-right">Top-R</option>
            <option value="bottom-left">Bot-L</option>
          </select>
        </>
      )}

      {/* Line Style for Trendline / HLine / HRay */}
      {'lineStyle' in drawing && (
        <div className="flex items-center gap-1 pr-1.5 border-r border-[#2a2e39]">
          {(['solid', 'dashed', 'dotted'] as LineStyle[]).map((st) => (
            <button
              key={st}
              onClick={() => update({ lineStyle: st } as Partial<DrawingObject>)}
              className={`px-1.5 py-0.5 rounded text-[10px] capitalize ${
                drawing.lineStyle === st
                  ? 'bg-[#2962ff]/20 text-[#5b8cff]'
                  : 'text-[#787b86] hover:text-[#d1d4dc]'
              }`}
            >
              {st === 'solid' ? '—' : st === 'dashed' ? '- -' : '···'}
            </button>
          ))}
          <select
            value={drawing.lineWidth}
            onChange={(e) => update({ lineWidth: Number(e.target.value) } as Partial<DrawingObject>)}
            className="bg-[#131722] border border-[#2a2e39] rounded px-1 py-0.5 text-[10px] text-[#d1d4dc] outline-none"
          >
            <option value={1}>1px</option>
            <option value={2}>2px</option>
            <option value={3}>3px</option>
          </select>
        </div>
      )}

      {/* Trendline Extend Right */}
      {drawing.type === 'trendline' && (
        <button
          title="Extend Right"
          onClick={() => update({ extendRight: !drawing.extendRight } as Partial<DrawingObject>)}
          className={`px-1.5 py-0.5 rounded flex items-center gap-1 text-[11px] ${
            drawing.extendRight
              ? 'bg-[#2962ff]/20 text-[#5b8cff]'
              : 'text-[#787b86] hover:text-[#d1d4dc]'
          }`}
        >
          <ArrowRightToLine className="w-3.5 h-3.5" />
          <span>Ext</span>
        </button>
      )}

      {/* Fibonacci Specific Controls */}
      {drawing.type === 'fib' && (
        <div className="relative flex items-center gap-1 pr-1.5 border-r border-[#2a2e39]">
          <button
            title="Extend Right"
            onClick={() => update({ extendRight: !drawing.extendRight } as Partial<FibRetracementDrawing>)}
            className={`px-1.5 py-0.5 rounded flex items-center gap-1 text-[11px] ${
              drawing.extendRight
                ? 'bg-[#2962ff]/20 text-[#5b8cff]'
                : 'text-[#787b86] hover:text-[#d1d4dc]'
            }`}
          >
            <ArrowRightToLine className="w-3.5 h-3.5" />
            <span>Ext</span>
          </button>
          <button
            title="Toggle Level Prices"
            onClick={() => update({ showPrices: !drawing.showPrices } as Partial<FibRetracementDrawing>)}
            className={`px-1.5 py-0.5 rounded text-[10px] ${
              drawing.showPrices
                ? 'bg-[#2962ff]/20 text-[#5b8cff]'
                : 'text-[#787b86] hover:text-[#d1d4dc]'
            }`}
          >
            $
          </button>
          <button
            title="Configure Fib Levels"
            onClick={() => setShowFibLevels((v) => !v)}
            className={`px-1.5 py-0.5 rounded flex items-center gap-1 text-[11px] ${
              showFibLevels
                ? 'bg-[#2962ff]/20 text-[#5b8cff]'
                : 'text-[#787b86] hover:text-[#d1d4dc]'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>Levels</span>
          </button>

          {showFibLevels && (
            <div className="absolute top-8 left-0 w-44 bg-[#1e222d] border border-[#363c4e] rounded-md shadow-2xl p-2 grid grid-cols-2 gap-1 z-40">
              {drawing.levels.map((lvl, idx) => (
                <label
                  key={lvl.ratio}
                  className="flex items-center gap-1.5 text-[11px] font-mono cursor-pointer px-1 py-0.5 rounded hover:bg-[#2a2e39]"
                >
                  <input
                    type="checkbox"
                    checked={lvl.visible}
                    onChange={() => {
                      const next = drawing.levels.map((l, i) =>
                        i === idx ? { ...l, visible: !l.visible } : l
                      );
                      update({ levels: next } as Partial<FibRetracementDrawing>);
                    }}
                    className="accent-[#2962ff]"
                  />
                  <span style={{ color: lvl.color }}>{lvl.ratio}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Position Box (Risk:Reward) Order Trigger */}
      {(drawing.type === 'longPosition' || drawing.type === 'shortPosition') && (
        <div className="flex items-center gap-1.5 pr-1.5 border-r border-[#2a2e39]">
          <button
            onClick={() => handlePlaceOrderFromBox(drawing)}
            className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 text-white transition-colors ${
              drawing.type === 'longPosition'
                ? 'bg-[#26a69a] hover:bg-[#2bbd9e]'
                : 'bg-[#ef5350] hover:bg-[#f7525f]'
            }`}
          >
            <Send className="w-3 h-3" />
            <span>Place Order from Box</span>
          </button>
        </div>
      )}

      {/* Optional inline label for non-rectangle lines */}
      {drawing.type !== 'rectangle' && drawing.type !== 'fib' && (
        <input
          type="text"
          placeholder="Tag..."
          value={drawing.label ?? ''}
          onChange={(e) => updateDrawing(drawing.id, { label: e.target.value }, false)}
          className="w-20 bg-[#131722] border border-[#2a2e39] focus:border-[#2962ff] rounded px-1.5 py-0.5 text-[11px] text-[#d1d4dc] outline-none placeholder:text-[#5d606b]"
        />
      )}

      {/* Common Actions: Lock / Visibility / Delete */}
      <button
        title={drawing.locked ? 'Unlock Drawing' : 'Lock Drawing'}
        onClick={() => update({ locked: !drawing.locked })}
        className={`p-1 rounded transition-colors ${
          drawing.locked ? 'text-[#f59e0b] bg-[#f59e0b]/10' : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#2a2e39]'
        }`}
      >
        {drawing.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
      </button>

      <button
        title={drawing.hidden ? 'Show Drawing' : 'Hide Drawing'}
        onClick={() => update({ hidden: !drawing.hidden })}
        className="p-1 rounded text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#2a2e39] transition-colors"
      >
        {drawing.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
      </button>

      <button
        title="Delete (Del)"
        onClick={() => deleteDrawing(drawing.id)}
        className="p-1 rounded text-[#787b86] hover:text-[#ef5350] hover:bg-[#ef5350]/10 transition-colors"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
