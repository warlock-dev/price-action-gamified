import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Play, Scissors, X } from 'lucide-react';
import { useTradingStore } from '../../store/useTradingStore';
import { TIMEFRAME_SECONDS } from '../../types/trading';
import { formatTimestamp } from '../../utils/format';

function toDateInputValue(unixSec: number, timezone: 'UTC' | 'LOCAL'): string {
  const d = new Date(unixSec * 1000);
  const y = timezone === 'UTC' ? d.getUTCFullYear() : d.getFullYear();
  const m = String((timezone === 'UTC' ? d.getUTCMonth() : d.getMonth()) + 1).padStart(2, '0');
  const day = String(timezone === 'UTC' ? d.getUTCDate() : d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const GoToDateModal: React.FC = () => {
  const open = useTradingStore((s) => s.goToDateOpen);
  const setOpen = useTradingStore((s) => s.setGoToDateOpen);
  const baseCandles = useTradingStore((s) => s.baseCandles);
  const baseTimeframe = useTradingStore((s) => s.datasetMeta.baseTimeframe);
  const timezone = useTradingStore((s) => s.timezone);
  const startReplayAtTime = useTradingStore((s) => s.startReplayAtTime);
  const enterCutMode = useTradingStore((s) => s.enterCutMode);

  const bounds = useMemo(() => {
    if (baseCandles.length === 0) return null;
    const first = baseCandles[0].time;
    const last = baseCandles[baseCandles.length - 1].time;
    return {
      first,
      last,
      minDate: toDateInputValue(first, timezone),
      maxDate: toDateInputValue(last, timezone),
    };
  }, [baseCandles, timezone]);

  const [dateStr, setDateStr] = useState('');
  const [timeStr, setTimeStr] = useState('09:15');

  useEffect(() => {
    if (!open || !bounds) return;
    // Default to 1 month before latest bar so jumping immediately shows rich past price action
    const oneMonthAgo = Math.max(bounds.first, bounds.last - 30 * 86400);
    setDateStr(toDateInputValue(oneMonthAgo, timezone));
    setTimeStr('09:15');
  }, [open, bounds, timezone]);

  if (!open || !bounds) return null;

  const parseSelectedUnix = (dStr: string, tStr: string): number => {
    const [y, m, d] = dStr.split('-').map(Number);
    const [hh = 9, mm = 15] = tStr.split(':').map(Number);
    const ms =
      timezone === 'UTC'
        ? Date.UTC(y, (m || 1) - 1, d || 1, hh, mm, 0)
        : new Date(y, (m || 1) - 1, d || 1, hh, mm, 0).getTime();
    return Math.floor(ms / 1000);
  };

  const jumpOffsetDays = (daysBack: number, autoPlay = false) => {
    const target = Math.max(bounds.first, bounds.last - daysBack * 86400);
    startReplayAtTime(target, autoPlay);
  };

  const handleJump = (autoPlay: boolean) => {
    if (!dateStr) return;
    const ts = parseSelectedUnix(dateStr, timeStr);
    const clamped = Math.max(bounds.first, Math.min(bounds.last, ts));
    startReplayAtTime(clamped, autoPlay);
  };

  const quickPresets = [
    { label: '-1 Day', days: 1 },
    { label: '-1 Week', days: 7 },
    { label: '-1 Month', days: 30 },
    { label: '-3 Months', days: 90 },
    { label: '-6 Months', days: 180 },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-md bg-[#1e222d] border border-[#363c4e] rounded-lg shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#2a2e39] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#5b8cff]" />
            <h2 className="text-[13px] font-semibold text-[#e2e8f0]">
              Go to Past Date & Start Replay
            </h2>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="p-1 rounded text-[#787b86] hover:text-[#e2e8f0] hover:bg-[#2a2e39]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4">
          <div className="text-[11px] text-[#9ca3af] bg-[#131722] border border-[#2a2e39] rounded px-3 py-2 flex items-center justify-between">
            <span>Available Range</span>
            <span className="font-mono text-[#e2e8f0]">
              {formatTimestamp(bounds.first, timezone, 'dateOnly')} →{' '}
              {formatTimestamp(bounds.last, timezone, 'dateOnly')}
            </span>
          </div>

          {/* Date + Time Pickers */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2">
              <label className="block text-[11px] text-[#9ca3af] mb-1">Start Date</label>
              <input
                type="date"
                min={bounds.minDate}
                max={bounds.maxDate}
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-[#131722] border border-[#2a2e39] focus:border-[#2962ff] text-[12px] font-mono text-[#e2e8f0] outline-none [color-scheme:dark]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#9ca3af] mb-1">Session Time</label>
              <input
                type="time"
                value={timeStr}
                onChange={(e) => setTimeStr(e.target.value)}
                className="w-full px-2 py-1.5 rounded bg-[#131722] border border-[#2a2e39] focus:border-[#2962ff] text-[12px] font-mono text-[#e2e8f0] outline-none [color-scheme:dark]"
              />
            </div>
          </div>

          {/* Quick Jump Buttons */}
          <div>
            <div className="text-[10.5px] text-[#787b86] uppercase tracking-wide mb-1.5">
              Quick Jump Back
            </div>
            <div className="flex flex-wrap gap-1.5">
              {quickPresets.map((p) => (
                <button
                  key={p.label}
                  onClick={() => jumpOffsetDays(p.days, false)}
                  className="px-2.5 py-1 rounded bg-[#131722] hover:bg-[#2962ff]/20 border border-[#2a2e39] hover:border-[#2962ff]/60 text-[11px] font-mono text-[#d1d4dc] hover:text-[#93c5fd] transition-colors"
                >
                  {p.label}
                </button>
              ))}
              <button
                onClick={() => startReplayAtTime(bounds.first + 50 * TIMEFRAME_SECONDS[baseTimeframe], false)}
                className="px-2.5 py-1 rounded bg-[#131722] hover:bg-[#2962ff]/20 border border-[#2a2e39] hover:border-[#2962ff]/60 text-[11px] font-mono text-[#d1d4dc] hover:text-[#93c5fd] transition-colors"
              >
                Beginning
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-[#2a2e39] flex items-center justify-between gap-2">
            <button
              onClick={() => {
                setOpen(false);
                enterCutMode();
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] text-[#9ca3af] hover:text-[#e2e8f0] hover:bg-[#2a2e39]"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Pick on Chart Instead</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                onClick={() => handleJump(false)}
                className="px-3 py-1.5 rounded bg-[#2a2e39] hover:bg-[#363c4e] text-[#e2e8f0] text-[11.5px] font-medium transition-colors"
              >
                Jump Here
              </button>
              <button
                onClick={() => handleJump(true)}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white text-[11.5px] font-medium transition-colors"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Jump & Play</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
