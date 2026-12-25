import React, { useEffect, useRef, useState } from 'react';
import { LibraryInstrument, loadManifest } from '../../data/marketLibrary';
import {
  Calendar,
  ChevronDown,
  Clock,
  Cloud,
  CloudOff,
  PanelBottom,
  PanelRight,
  RefreshCw,
  RotateCcw,
  Scissors,
  Settings,
  Upload,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { useTradingStore } from '../../store/useTradingStore';
import { getAvailableTimeframes } from '../../data/resampler';
import { DEMO_INSTRUMENTS } from '../../data/sampleData';
import { formatMoney, getLocalTimezoneLabel } from '../../utils/format';

interface TopToolbarProps {
  cloudUser: User | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  onOpenCloud: () => void;
  onOpenArena?: () => void;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  cloudUser,
  syncStatus,
  onOpenCloud,
  onOpenArena,
}) => {
  const datasetMeta = useTradingStore((s) => s.datasetMeta);
  const switchDemoInstrument = useTradingStore((s) => s.switchDemoInstrument);
  const timeframe = useTradingStore((s) => s.timeframe);
  const setTimeframe = useTradingStore((s) => s.setTimeframe);
  const timezone = useTradingStore((s) => s.timezone);
  const toggleTimezone = useTradingStore((s) => s.toggleTimezone);
  const replay = useTradingStore((s) => s.replay);
  const enterCutMode = useTradingStore((s) => s.enterCutMode);
  const exitReplay = useTradingStore((s) => s.exitReplay);
  const account = useTradingStore((s) => s.account);
  const setCsvModalOpen = useTradingStore((s) => s.setCsvModalOpen);
  const setSettingsModalOpen = useTradingStore((s) => s.setSettingsModalOpen);
  const setGoToDateOpen = useTradingStore((s) => s.setGoToDateOpen);
  const orderTicketOpen = useTradingStore((s) => s.orderTicketOpen);
  const setOrderTicketOpen = useTradingStore((s) => s.setOrderTicketOpen);
  const bottomDrawerOpen = useTradingStore((s) => s.bottomDrawerOpen);
  const setBottomDrawerOpen = useTradingStore((s) => s.setBottomDrawerOpen);
  const triggerResetChart = useTradingStore((s) => s.triggerResetChart);

  const switchLibraryInstrument = useTradingStore((s) => s.switchLibraryInstrument);
  const [library, setLibrary] = useState<LibraryInstrument[]>([]);
  const [libraryError, setLibraryError] = useState(false);
  const [symOpen, setSymOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!symOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setSymOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [symOpen]);

  useEffect(() => {
    if (!symOpen) return;
    setLibraryError(false);
    loadManifest()
      .then(setLibrary)
      .catch(() => setLibraryError(true));
  }, [symOpen]);

  const availableTfs = getAvailableTimeframes(datasetMeta.baseTimeframe);
  const localTzLabel = getLocalTimezoneLabel();
  const netDelta = account.equity - account.startingBalance;
  const groups: Array<'NIFTY' | 'BANKNIFTY' | 'SENSEX'> = ['NIFTY', 'BANKNIFTY', 'SENSEX'];

  return (
    <header className="shrink-0 bg-[#1e222d] border-b border-[#2a2e39] z-30 flex flex-col md:flex-row md:h-11 md:items-center md:justify-between md:px-2.5 md:gap-2">
      {/* Row 1 (full width on mobile, left group on desktop) */}
      <div className="h-11 md:h-auto px-2 md:px-0 flex items-center justify-between md:justify-start gap-1.5 md:gap-2 min-w-0">
        <div className="flex items-center gap-1.5 md:gap-2 min-w-0">
          {/* Compact Brand / Back to Drill Arena */}
          <button
            onClick={onOpenArena}
            title="Back to Drill Arena"
            className="flex items-center gap-1.5 pr-1.5 md:pr-2 border-r border-[#2a2e39] shrink-0 hover:opacity-85 transition-opacity"
          >
            <div className="w-6 h-6 rounded bg-gradient-to-br from-[#2962ff] to-[#26a69a] flex items-center justify-center shadow-sm">
              <span className="text-[10px] font-bold text-white tracking-tighter">PA</span>
            </div>
            <span className="font-semibold text-[#e2e8f0] text-[12px] hidden lg:inline tracking-tight">
              Arena
            </span>
          </button>

          {/* Instrument Switcher Dropdown */}
          <div ref={menuRef} className="relative flex items-center gap-1 shrink-0">
            <button
              onClick={() => setSymOpen((v) => !v)}
              title="Switch Index / Derivative Instrument"
              className="flex items-center gap-1 px-2 py-1 rounded bg-[#131722] hover:bg-[#252936] border border-[#2a2e39] text-[#d1d4dc] transition-colors"
            >
              <span className="font-semibold text-[11.5px] tracking-tight truncate max-w-[105px] md:max-w-[125px]">
                {datasetMeta.symbol}
              </span>
              {datasetMeta.exchange && datasetMeta.exchange !== 'CSV' && (
                <span className="hidden md:inline text-[9px] font-mono px-1 py-0.2 rounded bg-[#2a2e39] text-[#9ca3af]">
                  {datasetMeta.exchange}
                </span>
              )}
              <ChevronDown className="w-3.5 h-3.5 text-[#787b86]" />
            </button>

            {symOpen && (
              <div className="fixed md:absolute top-12 md:top-9 left-2 right-2 md:left-0 md:right-auto md:w-72 bg-[#1e222d] border border-[#363c4e] rounded-lg shadow-2xl p-1.5 z-50 max-h-[72vh] overflow-y-auto">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#787b86]">
                  NSE Index History (real data)
                </div>
                {libraryError && (
                  <div className="px-2 py-1 text-[11px] text-[#f87171]">
                    Could not load the index list. Close and reopen this menu to retry.
                  </div>
                )}
                <div className="mt-0.5 space-y-0.5">
                  {library.map((inst) => (
                    <button
                      key={inst.id}
                      onClick={() => {
                        switchLibraryInstrument(inst.id);
                        setSymOpen(false);
                      }}
                      className={`w-full px-2 py-2 md:py-1.5 rounded flex items-center justify-between gap-2 text-left transition-colors ${
                        inst.id === datasetMeta.id ? 'bg-[#2962ff]/20 text-white' : 'hover:bg-[#252936] text-[#d1d4dc]'
                      }`}
                    >
                      <span className="text-[11.5px] font-medium truncate">{inst.symbol}</span>
                      <span className="text-[10px] font-mono text-[#787b86] shrink-0">
                        {inst.timeframes['1D']?.from.slice(0, 4)}–{inst.timeframes['1D']?.to.slice(0, 4)}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="mt-2 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#787b86]">
                  Synthetic Demo Futures &amp; Options
                </div>

                {groups.map((grp) => (
                  <div key={grp} className="mt-1">
                    <div className="px-2 py-0.5 text-[10px] font-mono text-[#5b8cff] bg-[#131722]/70 rounded">
                      {grp}
                    </div>
                    <div className="mt-0.5 space-y-0.5">
                      {DEMO_INSTRUMENTS.filter((d) => d.group === grp).map((inst) => {
                        const active = inst.id === datasetMeta.id;
                        const badgeColor =
                          inst.contractType === 'call'
                            ? 'bg-[#26a69a]/20 text-[#2bbd9e]'
                            : inst.contractType === 'put'
                              ? 'bg-[#ef5350]/20 text-[#f87171]'
                              : 'bg-[#2962ff]/20 text-[#60a5fa]';
                        const badgeText =
                          inst.contractType === 'call'
                            ? 'CE'
                            : inst.contractType === 'put'
                              ? 'PE'
                              : 'FUT';
                        return (
                          <button
                            key={inst.id}
                            onClick={() => {
                              switchDemoInstrument(inst.id);
                              setSymOpen(false);
                            }}
                            className={`w-full px-2 py-2 md:py-1.5 rounded flex items-center justify-between text-left transition-colors ${
                              active
                                ? 'bg-[#2962ff]/20 text-white'
                                : 'hover:bg-[#252936] text-[#d1d4dc]'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className={`px-1 py-0.2 rounded text-[9px] font-mono font-semibold ${badgeColor}`}>
                                {badgeText}
                              </span>
                              <span className="text-[11.5px] font-medium truncate">
                                {inst.symbol}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#787b86] shrink-0">
                              <span>Lot {inst.lotSize}</span>
                              <span className="text-[#5d606b]">{inst.exchange}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <div className="mt-2 pt-1.5 border-t border-[#2a2e39]">
                  <button
                    onClick={() => {
                      setSymOpen(false);
                      setCsvModalOpen(true);
                    }}
                    className="w-full px-2 py-2 md:py-1.5 rounded hover:bg-[#252936] flex items-center gap-2 text-[11px] text-[#5b8cff] font-medium"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Custom OHLCV CSV…</span>
                  </button>
                </div>
              </div>
            )}

            <button
              onClick={() => setCsvModalOpen(true)}
              title="Upload Historical OHLCV CSV"
              className="p-1.5 rounded bg-[#131722] hover:bg-[#252936] border border-[#2a2e39] text-[#5b8cff] transition-colors shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Desktop Timeframe Strip */}
          <div className="hidden md:flex items-center bg-[#131722] border border-[#2a2e39] rounded p-0.5">
            {availableTfs.map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`px-1.5 py-0.5 rounded text-[11px] font-mono transition-colors ${
                  timeframe === tf
                    ? 'bg-[#2962ff] text-white font-semibold'
                    : 'text-[#9ca3af] hover:text-[#e2e8f0] hover:bg-[#252936]'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          {/* Desktop Replay & Go to Date */}
          <div className="hidden md:flex pl-1.5 border-l border-[#2a2e39] items-center gap-1">
            <button
              onClick={() => setGoToDateOpen(true)}
              title="Jump to any past date & start Replay"
              className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#131722] hover:bg-[#252936] border border-[#2a2e39] text-[#d1d4dc] text-[11px] font-medium transition-colors"
            >
              <Calendar className="w-3.5 h-3.5 text-[#5b8cff]" />
              <span className="hidden xl:inline">Go to Date</span>
            </button>

            {replay.active ? (
              <button
                onClick={exitReplay}
                title="Exit Bar Replay"
                className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#ef5350]/15 hover:bg-[#ef5350]/25 border border-[#ef5350]/40 text-[#f87171] text-[11px] font-medium transition-colors"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>Exit</span>
              </button>
            ) : (
              <button
                onClick={enterCutMode}
                title="Start Bar Replay (select any candle)"
                className={`flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] font-medium transition-colors ${
                  replay.selectingCut
                    ? 'bg-[#2962ff] border-[#2962ff] text-white'
                    : 'bg-[#2962ff]/12 hover:bg-[#2962ff]/22 border-[#2962ff]/40 text-[#5b8cff]'
                }`}
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>Replay</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Right Quick Actions (Cloud + Go to Date + Settings) */}
        <div className="flex md:hidden items-center gap-1 shrink-0">
          <button
            onClick={() => setGoToDateOpen(true)}
            title="Go to past date"
            className="p-1.5 rounded bg-[#131722] border border-[#2a2e39] text-[#5b8cff]"
          >
            <Calendar className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={onOpenCloud}
            title="Firebase Cloud Sync"
            className="relative p-1.5 rounded bg-[#131722] border border-[#2a2e39] text-[#d1d4dc]"
          >
            {syncStatus === 'syncing' ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#5b8cff]" />
            ) : cloudUser ? (
              <Cloud className="w-3.5 h-3.5 text-[#26a69a]" />
            ) : (
              <CloudOff className="w-3.5 h-3.5 text-[#9ca3af]" />
            )}
          </button>

          <button
            onClick={() => setSettingsModalOpen(true)}
            title="Settings"
            className="p-1.5 rounded text-[#9ca3af] hover:text-[#e2e8f0]"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mobile Row 2: Horizontally Scrollable Timeframes + Equity Mini Pill */}
      <div className="flex md:hidden items-center justify-between gap-2 px-2 pb-1.5 border-t border-[#2a2e39]/60 pt-1 overflow-x-auto">
        <div className="flex items-center gap-0.5 shrink-0">
          {availableTfs.map((tf) => (
            <button
              key={tf}
              onClick={() => setTimeframe(tf)}
              className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                timeframe === tf
                  ? 'bg-[#2962ff] text-white font-semibold'
                  : 'text-[#9ca3af] bg-[#131722]'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
        <span
          className={`text-[10.5px] font-mono shrink-0 tabular-nums ${
            netDelta >= 0 ? 'text-[#26a69a]' : 'text-[#ef5350]'
          }`}
        >
          {formatMoney(account.equity, account.currency, { decimals: 0 })}
        </span>
      </div>

      {/* Desktop Right Group: Equity + Cloud Sync + TZ + Layout + Settings */}
      <div className="hidden md:flex items-center gap-1.5 shrink-0">
        <div className="hidden lg:flex items-center gap-2.5 px-2.5 py-1 rounded bg-[#131722] border border-[#2a2e39] text-[11px] font-mono tabular-nums">
          <div className="flex items-center gap-1">
            <span className="text-[#787b86]">Eq</span>
            <span className="text-[#e2e8f0] font-semibold">
              {formatMoney(account.equity, account.currency, { decimals: 0 })}
            </span>
          </div>
          <div className="w-px h-3 bg-[#2a2e39]" />
          <div className="flex items-center gap-1">
            <span className="text-[#787b86]">Net</span>
            <span className={netDelta >= 0 ? 'text-[#26a69a] font-medium' : 'text-[#ef5350] font-medium'}>
              {formatMoney(netDelta, account.currency, { signed: true, decimals: 0 })}
            </span>
          </div>
        </div>

        {/* Cloud Sync Pill */}
        <button
          onClick={onOpenCloud}
          title="Firebase Cloud Sync (save & access journal + drawings anywhere)"
          className={`flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] font-medium transition-colors ${
            cloudUser
              ? 'bg-[#26a69a]/12 border-[#26a69a]/40 text-[#5eead4] hover:bg-[#26a69a]/20'
              : 'bg-[#131722] border-[#2a2e39] text-[#9ca3af] hover:text-[#e2e8f0] hover:bg-[#252936]'
          }`}
        >
          {syncStatus === 'syncing' ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#5b8cff]" />
          ) : cloudUser ? (
            <Cloud className="w-3.5 h-3.5" />
          ) : (
            <CloudOff className="w-3.5 h-3.5" />
          )}
          <span className="hidden xl:inline">
            {syncStatus === 'syncing' ? 'Syncing' : cloudUser ? 'Synced' : 'Cloud'}
          </span>
        </button>

        <button
          onClick={toggleTimezone}
          title="Toggle display timezone (UTC / Local)"
          className="flex items-center gap-1 px-2 py-1 rounded bg-[#131722] hover:bg-[#252936] border border-[#2a2e39] text-[11px] font-mono text-[#9ca3af] hover:text-[#e2e8f0] transition-colors"
        >
          <Clock className="w-3.5 h-3.5 text-[#787b86]" />
          <span>{timezone === 'UTC' ? 'UTC' : localTzLabel}</span>
        </button>

        <button
          onClick={triggerResetChart}
          title="Reset Chart Scale & View"
          className="p-1.5 rounded hover:bg-[#2a2e39] text-[#9ca3af] hover:text-[#e2e8f0] transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={() => setBottomDrawerOpen(!bottomDrawerOpen)}
          title="Toggle Trade Journal & Analytics Drawer"
          className={`p-1.5 rounded transition-colors ${
            bottomDrawerOpen ? 'bg-[#2a2e39] text-[#e2e8f0]' : 'text-[#9ca3af] hover:text-[#e2e8f0] hover:bg-[#2a2e39]'
          }`}
        >
          <PanelBottom className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={() => setOrderTicketOpen(!orderTicketOpen)}
          title="Toggle Order Execution Panel"
          className={`p-1.5 rounded transition-colors ${
            orderTicketOpen ? 'bg-[#2a2e39] text-[#e2e8f0]' : 'text-[#9ca3af] hover:text-[#e2e8f0] hover:bg-[#2a2e39]'
          }`}
        >
          <PanelRight className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={() => setSettingsModalOpen(true)}
          title="Account & Simulation Settings"
          className="p-1.5 rounded hover:bg-[#2a2e39] text-[#9ca3af] hover:text-[#e2e8f0] transition-colors"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
