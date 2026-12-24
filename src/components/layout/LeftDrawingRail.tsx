import React from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Eye,
  EyeOff,
  GitCommitHorizontal,
  Magnet,
  Minus,
  MousePointer2,
  MoveRight,
  Redo2,
  Scissors,
  Square,
  Trash2,
  TrendingUp,
  Undo2,
} from 'lucide-react';
import { useTradingStore } from '../../store/useTradingStore';
import { DrawingTool } from '../../types/trading';

interface ToolItem {
  id: DrawingTool;
  label: string;
  shortcut?: string;
  icon: React.FC<{ className?: string }>;
}

const TOOL_GROUPS: ToolItem[][] = [
  [
    { id: 'cursor', label: 'Select / Move', shortcut: 'Esc', icon: MousePointer2 },
    { id: 'cut', label: 'Replay Cut Tool', icon: Scissors },
  ],
  [
    { id: 'trendline', label: 'Trendline', shortcut: 'Alt+T', icon: TrendingUp },
    { id: 'hline', label: 'Horizontal Line', shortcut: 'Alt+H', icon: Minus },
    { id: 'hray', label: 'Horizontal Ray', icon: MoveRight },
  ],
  [
    { id: 'rectangle', label: 'Supply / Demand Zone', shortcut: 'Alt+R', icon: Square },
    { id: 'fib', label: 'Fibonacci Retracement', shortcut: 'Alt+F', icon: GitCommitHorizontal },
  ],
  [
    { id: 'longPosition', label: 'Long Position (R:R Box)', icon: ArrowUpRight },
    { id: 'shortPosition', label: 'Short Position (R:R Box)', icon: ArrowDownRight },
  ],
];

const FLAT_TOOLS = TOOL_GROUPS.flat();

/** Desktop vertical drawing rail */
export const LeftDrawingRail: React.FC = () => {
  const activeTool = useTradingStore((s) => s.activeTool);
  const setActiveTool = useTradingStore((s) => s.setActiveTool);
  const magnetMode = useTradingStore((s) => s.magnetMode);
  const toggleMagnet = useTradingStore((s) => s.toggleMagnet);
  const hideAllDrawings = useTradingStore((s) => s.hideAllDrawings);
  const toggleHideAllDrawings = useTradingStore((s) => s.toggleHideAllDrawings);
  const canUndo = useTradingStore((s) => s.canUndoDrawing);
  const canRedo = useTradingStore((s) => s.canRedoDrawing);
  const undoDrawing = useTradingStore((s) => s.undoDrawing);
  const redoDrawing = useTradingStore((s) => s.redoDrawing);
  const clearAllDrawings = useTradingStore((s) => s.clearAllDrawings);
  const drawingsCount = useTradingStore((s) => s.drawings.length);

  return (
    <aside className="hidden md:flex w-11 shrink-0 bg-[#1e222d] border-r border-[#2a2e39] flex-col items-center py-2 justify-between z-20">
      <div className="flex flex-col items-center gap-1 w-full">
        {TOOL_GROUPS.map((group, gi) => (
          <React.Fragment key={gi}>
            {gi > 0 && <div className="w-6 h-px bg-[#2a2e39] my-1" />}
            {group.map((item) => {
              const Icon = item.icon;
              const isActive = activeTool === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTool(item.id)}
                  title={item.shortcut ? `${item.label} (${item.shortcut})` : item.label}
                  className={`w-8 h-8 rounded flex items-center justify-center transition-colors relative ${
                    isActive
                      ? 'bg-[#2962ff]/20 text-[#5b8cff] ring-1 ring-[#2962ff]/50'
                      : 'text-[#9ca3af] hover:text-[#e2e8f0] hover:bg-[#2a2e39]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              );
            })}
          </React.Fragment>
        ))}

        <div className="w-6 h-px bg-[#2a2e39] my-1" />

        <button
          onClick={toggleMagnet}
          title="Magnet Mode — Snap to OHLC wicks/bodies (Alt+M)"
          className={`w-8 h-8 rounded flex items-center justify-center transition-colors ${
            magnetMode
              ? 'bg-[#f59e0b]/20 text-[#fbbf24] ring-1 ring-[#f59e0b]/40'
              : 'text-[#9ca3af] hover:text-[#e2e8f0] hover:bg-[#2a2e39]'
          }`}
        >
          <Magnet className="w-4 h-4" />
        </button>

        <button
          onClick={toggleHideAllDrawings}
          title={hideAllDrawings ? 'Show All Drawings' : 'Hide All Drawings'}
          className={`w-8 h-8 rounded flex items-center justify-center transition-colors ${
            hideAllDrawings
              ? 'bg-[#2a2e39] text-[#f59e0b]'
              : 'text-[#9ca3af] hover:text-[#e2e8f0] hover:bg-[#2a2e39]'
          }`}
        >
          {hideAllDrawings ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>

      <div className="flex flex-col items-center gap-1 w-full">
        <button
          onClick={undoDrawing}
          disabled={!canUndo}
          title="Undo Drawing (Ctrl+Z)"
          className="w-8 h-8 rounded flex items-center justify-center text-[#9ca3af] hover:text-[#e2e8f0] hover:bg-[#2a2e39] disabled:opacity-30 disabled:pointer-events-none transition-colors"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          onClick={redoDrawing}
          disabled={!canRedo}
          title="Redo Drawing (Ctrl+Y)"
          className="w-8 h-8 rounded flex items-center justify-center text-[#9ca3af] hover:text-[#e2e8f0] hover:bg-[#2a2e39] disabled:opacity-30 disabled:pointer-events-none transition-colors"
        >
          <Redo2 className="w-4 h-4" />
        </button>
        <div className="w-6 h-px bg-[#2a2e39] my-0.5" />
        <button
          onClick={clearAllDrawings}
          disabled={drawingsCount === 0}
          title="Remove All Drawings"
          className="w-8 h-8 rounded flex items-center justify-center text-[#9ca3af] hover:text-[#ef5350] hover:bg-[#ef5350]/10 disabled:opacity-30 disabled:pointer-events-none transition-colors"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
};

/** Compact horizontal touch drawing strip for mobile phones */
export const MobileDrawingStrip: React.FC<{ onToolPicked?: () => void }> = ({ onToolPicked }) => {
  const activeTool = useTradingStore((s) => s.activeTool);
  const setActiveTool = useTradingStore((s) => s.setActiveTool);
  const magnetMode = useTradingStore((s) => s.magnetMode);
  const toggleMagnet = useTradingStore((s) => s.toggleMagnet);
  const undoDrawing = useTradingStore((s) => s.undoDrawing);
  const canUndo = useTradingStore((s) => s.canUndoDrawing);
  const clearAllDrawings = useTradingStore((s) => s.clearAllDrawings);
  const drawingsCount = useTradingStore((s) => s.drawings.length);

  return (
    <div className="md:hidden shrink-0 bg-[#1e222d] border-t border-[#2a2e39] px-2 py-1.5 flex items-center gap-1.5 overflow-x-auto z-30">
      {FLAT_TOOLS.map((item) => {
        const Icon = item.icon;
        const isActive = activeTool === item.id;
        return (
          <button
            key={item.id}
            onClick={() => {
              setActiveTool(item.id);
              onToolPicked?.();
            }}
            className={`w-10 h-10 shrink-0 rounded-lg flex items-center justify-center transition-colors ${
              isActive
                ? 'bg-[#2962ff] text-white'
                : 'bg-[#131722] text-[#d1d4dc] border border-[#2a2e39]'
            }`}
            title={item.label}
          >
            <Icon className="w-4.5 h-4.5" />
          </button>
        );
      })}
      <div className="w-px h-7 bg-[#2a2e39] shrink-0" />
      <button
        onClick={toggleMagnet}
        className={`w-10 h-10 shrink-0 rounded-lg flex items-center justify-center ${
          magnetMode ? 'bg-[#f59e0b]/25 text-[#fbbf24] border border-[#f59e0b]/50' : 'bg-[#131722] text-[#9ca3af] border border-[#2a2e39]'
        }`}
      >
        <Magnet className="w-4 h-4" />
      </button>
      <button
        onClick={undoDrawing}
        disabled={!canUndo}
        className="w-10 h-10 shrink-0 rounded-lg bg-[#131722] text-[#9ca3af] border border-[#2a2e39] flex items-center justify-center disabled:opacity-30"
      >
        <Undo2 className="w-4 h-4" />
      </button>
      <button
        onClick={clearAllDrawings}
        disabled={drawingsCount === 0}
        className="w-10 h-10 shrink-0 rounded-lg bg-[#131722] text-[#ef5350] border border-[#2a2e39] flex items-center justify-center disabled:opacity-30"
      >
        <Trash2 className="w-4 h-4" />
      </button>
    </div>
  );
};
