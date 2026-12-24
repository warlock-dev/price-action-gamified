import React from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Pause,
  Play,
  Scissors,
  X,
} from 'lucide-react';
import { useTradingStore } from '../../store/useTradingStore';
import { REPLAY_SPEEDS, ReplaySpeed } from '../../types/trading';
import { formatTimestamp } from '../../utils/format';

export const ReplayToolbar: React.FC = () => {
  const replay = useTradingStore((s) => s.replay);
  const baseCandlesCount = useTradingStore((s) => s.baseCandles.length);
  const baseTf = useTradingStore((s) => s.datasetMeta.baseTimeframe);
  const timeframe = useTradingStore((s) => s.timeframe);
  const timezone = useTradingStore((s) => s.timezone);
  const enterCutMode = useTradingStore((s) => s.enterCutMode);
  const setGoToDateOpen = useTradingStore((s) => s.setGoToDateOpen);
  const startReplayAtIndex = useTradingStore((s) => s.startReplayAtIndex);
  const togglePlayPause = useTradingStore((s) => s.togglePlayPause);
  const stepForward = useTradingStore((s) => s.stepForward);
  const stepBackward = useTradingStore((s) => s.stepBackward);
  const setReplaySpeed = useTradingStore((s) => s.setReplaySpeed);
  const setReplayStepMode = useTradingStore((s) => s.setReplayStepMode);
  const exitReplay = useTradingStore((s) => s.exitReplay);

  if (!replay.active && !replay.selectingCut) return null;

  const maxIdx = Math.max(1, baseCandlesCount - 1);

  return (
    <div className="fixed bottom-16 md:bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col gap-1.5 px-2.5 md:px-3 py-2 rounded-lg bg-[#1e222d]/95 backdrop-blur-md border border-[#363c4e] shadow-2xl w-[calc(100vw-16px)] md:w-auto md:min-w-[380px] max-w-[96vw]">
      {/* Scrubber Slider across entire 6.5-month dataset */}
      {replay.active && (
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={0}
            max={maxIdx}
            step={1}
            value={Math.min(maxIdx, Math.max(0, replay.cursorIndex))}
            onChange={(e) => startReplayAtIndex(Number(e.target.value), false)}
            title="Drag to scrub to any past date"
            className="flex-1 h-1.5 accent-[#2962ff] bg-[#131722] rounded-lg cursor-pointer"
          />
          {replay.cursorTime !== null && (
            <span className="text-[10px] font-mono text-[#9ca3af] tabular-nums shrink-0">
              {formatTimestamp(replay.cursorTime, timezone, 'short')}
            </span>
          )}
        </div>
      )}

      {/* Main Transport Controls */}
      <div className="flex items-center justify-center gap-1.5">
        <button
          onClick={() => setGoToDateOpen(true)}
          title="Go to past date"
          className="p-1.5 rounded text-[#5b8cff] hover:text-white hover:bg-[#2962ff]/25 transition-colors"
        >
          <Calendar className="w-4 h-4" />
        </button>

        <button
          onClick={enterCutMode}
          title="Cut on chart (Pick candle)"
          className={`p-1.5 rounded transition-colors ${
            replay.selectingCut
              ? 'bg-[#2962ff] text-white'
              : 'text-[#9ca3af] hover:text-[#e2e8f0] hover:bg-[#2a2e39]'
          }`}
        >
          <Scissors className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-[#2a2e39] mx-0.5" />

        <button
          onClick={stepBackward}
          disabled={!replay.active || replay.cursorIndex <= 0}
          title="Step Back (Left Arrow)"
          className="p-1.5 rounded text-[#d1d4dc] hover:bg-[#2a2e39] disabled:opacity-30 disabled:pointer-events-none transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          onClick={togglePlayPause}
          disabled={!replay.active}
          title="Play / Pause (Space)"
          className="w-8 h-8 rounded-full bg-[#2962ff] hover:bg-[#1e53e5] disabled:opacity-40 flex items-center justify-center text-white shadow transition-colors"
        >
          {replay.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>

        <button
          onClick={() => stepForward(1)}
          disabled={!replay.active || replay.cursorIndex >= baseCandlesCount - 1}
          title="Step Forward 1 (Right Arrow)"
          className="p-1.5 rounded text-[#d1d4dc] hover:bg-[#2a2e39] disabled:opacity-30 disabled:pointer-events-none transition-colors"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <button
          onClick={() => stepForward(5)}
          disabled={!replay.active || replay.cursorIndex >= baseCandlesCount - 1}
          title="Fast-Forward 5 (Shift+Right)"
          className="p-1.5 rounded text-[#9ca3af] hover:text-[#e2e8f0] hover:bg-[#2a2e39] disabled:opacity-30 disabled:pointer-events-none transition-colors"
        >
          <FastForward className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-5 bg-[#2a2e39] mx-0.5" />

        {/* Step Size Toggle (Chart Bar vs Base Sub-Bar) */}
        {timeframe !== baseTf && (
          <button
            onClick={() =>
              setReplayStepMode(replay.stepMode === 'timeframe' ? 'base' : 'timeframe')
            }
            title={`Switch step size between 1 full ${timeframe} candle and 1 ${baseTf} sub-bar`}
            className="px-2 py-1 rounded bg-[#131722] border border-[#2a2e39] hover:border-[#2962ff]/60 text-[10.5px] font-mono text-[#d1d4dc] transition-colors"
          >
            Step: {replay.stepMode === 'timeframe' ? timeframe : baseTf}
          </button>
        )}

        {/* Speed Selector */}
        <select
          value={replay.speed}
          onChange={(e) => setReplaySpeed(Number(e.target.value) as ReplaySpeed)}
          title="Replay speed (steps per second)"
          className="bg-[#131722] border border-[#2a2e39] rounded px-1.5 py-1 text-[11px] font-mono text-[#e2e8f0] outline-none cursor-pointer"
        >
          {REPLAY_SPEEDS.map((sp) => (
            <option key={sp} value={sp}>
              {sp}x
            </option>
          ))}
        </select>

        <span className="hidden md:inline text-[10px] font-mono text-[#5d606b] pl-1 tabular-nums">
          {replay.cursorIndex + 1}/{baseCandlesCount}
        </span>

        <button
          onClick={exitReplay}
          title="Exit Bar Replay"
          className="ml-0.5 p-1 rounded text-[#787b86] hover:text-[#ef5350] hover:bg-[#ef5350]/10 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
