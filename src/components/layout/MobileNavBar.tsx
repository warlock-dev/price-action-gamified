import React from 'react';
import {
  BarChart2,
  Briefcase,
  CandlestickChart,
  Pencil,
  Play,
} from 'lucide-react';
import { useTradingStore } from '../../store/useTradingStore';

export type MobilePanel = 'chart' | 'draw' | 'trade' | 'journal';

interface MobileNavBarProps {
  activePanel: MobilePanel;
  onSelectPanel: (panel: MobilePanel) => void;
}

export const MobileNavBar: React.FC<MobileNavBarProps> = ({ activePanel, onSelectPanel }) => {
  const replayActive = useTradingStore((s) => s.replay.active);
  const setGoToDateOpen = useTradingStore((s) => s.setGoToDateOpen);
  const positionsCount = useTradingStore((s) => s.positions.length);

  return (
    <nav
      className="md:hidden shrink-0 h-14 bg-[#1e222d] border-t border-[#2a2e39] grid grid-cols-5 items-center z-40"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <button
        onClick={() => onSelectPanel('chart')}
        className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
          activePanel === 'chart' ? 'text-[#5b8cff]' : 'text-[#9ca3af]'
        }`}
      >
        <CandlestickChart className="w-5 h-5" />
        <span>Chart</span>
      </button>

      <button
        onClick={() => onSelectPanel(activePanel === 'draw' ? 'chart' : 'draw')}
        className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
          activePanel === 'draw' ? 'text-[#5b8cff]' : 'text-[#9ca3af]'
        }`}
      >
        <Pencil className="w-5 h-5" />
        <span>Draw</span>
      </button>

      <button
        onClick={() => {
          onSelectPanel('chart');
          if (!replayActive) {
            setGoToDateOpen(true);
          }
        }}
        className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
          replayActive ? 'text-[#26a69a]' : 'text-[#9ca3af]'
        }`}
      >
        <Play className="w-5 h-5" />
        <span>Replay</span>
      </button>

      <button
        onClick={() => onSelectPanel(activePanel === 'trade' ? 'chart' : 'trade')}
        className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium relative transition-colors ${
          activePanel === 'trade' ? 'text-[#5b8cff]' : 'text-[#9ca3af]'
        }`}
      >
        <Briefcase className="w-5 h-5" />
        <span>Trade</span>
        {positionsCount > 0 && (
          <span className="absolute top-2 right-3 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#26a69a] text-white text-[9px] font-mono flex items-center justify-center">
            {positionsCount}
          </span>
        )}
      </button>

      <button
        onClick={() => onSelectPanel(activePanel === 'journal' ? 'chart' : 'journal')}
        className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
          activePanel === 'journal' ? 'text-[#5b8cff]' : 'text-[#9ca3af]'
        }`}
      >
        <BarChart2 className="w-5 h-5" />
        <span>Journal</span>
      </button>
    </nav>
  );
};
