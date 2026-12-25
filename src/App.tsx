import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { TopToolbar } from './components/layout/TopToolbar';
import { LeftDrawingRail, MobileDrawingStrip } from './components/layout/LeftDrawingRail';
import { TradingChart } from './components/chart/TradingChart';
import { OrderTicketPanel } from './components/layout/OrderTicketPanel';
import { BottomDrawer } from './components/layout/BottomDrawer';
import { ReplayToolbar } from './components/layout/ReplayToolbar';
import { MobileNavBar, MobilePanel } from './components/layout/MobileNavBar';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useReplayLoop } from './hooks/useReplayLoop';
import { useCloudSync } from './hooks/useCloudSync';
import { useTradingStore } from './store/useTradingStore';
import { DrillArena } from './components/drill/DrillArena';
import { Drill, DrillPreset } from './components/drill/drillLogic';
import {
  SavedOpenDrill,
  loadChallengeStart,
  loadDailyGoal,
  loadDrillHistory,
  loadOpenDrill,
  saveChallengeStart,
  saveDailyGoal,
  saveDrillHistory,
} from './components/drill/drillStorage';

const DrillMode = lazy(() =>
  import('./components/drill/DrillMode').then((m) => ({ default: m.DrillMode }))
);
const CsvUploadModal = lazy(() =>
  import('./components/modals/CsvUploadModal').then((m) => ({ default: m.CsvUploadModal }))
);
const SettingsModal = lazy(() =>
  import('./components/modals/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const GoToDateModal = lazy(() =>
  import('./components/modals/GoToDateModal').then((m) => ({ default: m.GoToDateModal }))
);
const CloudSyncModal = lazy(() =>
  import('./components/modals/CloudSyncModal').then((m) => ({ default: m.CloudSyncModal }))
);

type AppMode = 'arena' | 'drill' | 'terminal';

const ToastStack: React.FC = () => {
  const toasts = useTradingStore((s) => s.toasts);
  const dismissToast = useTradingStore((s) => s.dismissToast);
  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-16 md:top-14 right-2 md:right-4 z-[60] flex flex-col gap-1.5 pointer-events-none max-w-[90vw]">
      {toasts.map((t) => {
        const colors =
          t.tone === 'success'
            ? 'border-[#26a69a]/60 bg-[#142a28]/95 text-[#5eead4]'
            : t.tone === 'danger'
              ? 'border-[#ef5350]/60 bg-[#2f1719]/95 text-[#fca5a5]'
              : t.tone === 'warning'
                ? 'border-[#f59e0b]/60 bg-[#2c2212]/95 text-[#fcd34d]'
                : 'border-[#363c4e] bg-[#1e222d]/95 text-[#e2e8f0]';
        return (
          <button
            key={t.id}
            onClick={() => dismissToast(t.id)}
            className={`pointer-events-auto px-3 py-1.5 rounded border shadow-xl text-[11px] font-medium backdrop-blur text-left ${colors}`}
          >
            {t.message}
          </button>
        );
      })}
    </div>
  );
};

export function App() {
  useReplayLoop();

  const [savedOpen] = useState<SavedOpenDrill | null>(() => loadOpenDrill());
  const [mode, setMode] = useState<AppMode>(() => (savedOpen ? 'drill' : 'arena'));
  useKeyboardShortcuts(mode === 'terminal');
  const [drillHistory, setDrillHistory] = useState<Drill[]>(loadDrillHistory);
  const [dailyGoal, setDailyGoal] = useState<number>(loadDailyGoal);
  const [challengeSince, setChallengeSince] = useState<number>(loadChallengeStart);
  const [activePreset, setActivePreset] = useState<DrillPreset | null>(null);
  const [activeReview, setActiveReview] = useState<Drill | null>(null);
  const [activeOpen, setActiveOpen] = useState<SavedOpenDrill | null>(savedOpen);
  const [drillSessionKey, setDrillSessionKey] = useState(0);

  const [mobilePanel, setMobilePanel] = useState<MobilePanel>('chart');
  const [cloudModalOpen, setCloudModalOpen] = useState(false);
  const [configVersion, setConfigVersion] = useState(0);
  const terminalHydratedRef = useRef(false);

  const cloud = useCloudSync(configVersion);
  const hydratePersistedDataset = useTradingStore((s) => s.hydratePersistedDataset);
  const pushToast = useTradingStore((s) => s.pushToast);

  // Lazy-hydrate full Replay Terminal dataset only when entering Terminal mode
  useEffect(() => {
    if (mode === 'terminal' && !terminalHydratedRef.current) {
      terminalHydratedRef.current = true;
      hydratePersistedDataset();
    }
  }, [mode, hydratePersistedDataset]);

  const handleSaveDrill = useCallback(
    (d: Drill) => {
      setDrillHistory((prev) => {
        const next = (
          prev.some((h) => h.id === d.id)
            ? prev.map((h) => (h.id === d.id ? d : h))
            : [d, ...prev]
        ).slice(0, 5000);
        if (!saveDrillHistory(next)) {
          pushToast('Could not save drill: browser storage is full or blocked.', 'warning');
        }
        return next;
      });
    },
    [pushToast]
  );

  const handleImportHistory = useCallback(
    (imported: Drill[]) => {
      setDrillHistory((prev) => {
        const byId = new Map<number, Drill>();
        for (const item of prev) byId.set(item.id, item);
        for (const item of imported) byId.set(item.id, item);
        const merged = Array.from(byId.values())
          .sort((a, b) => b.id - a.id)
          .slice(0, 5000);
        saveDrillHistory(merged);
        return merged;
      });
      pushToast(`Restored ${imported.length} drill record(s)`, 'success');
    },
    [pushToast]
  );

  const handleChangeDailyGoal = useCallback((goal: number) => {
    setDailyGoal(goal);
    saveDailyGoal(goal);
  }, []);

  const handleStartChallenge = useCallback(() => {
    const now = Date.now();
    setChallengeSince(now);
    saveChallengeStart(now);
    pushToast('Funded Eval started: hit +8R before -4R!', 'info');
  }, [pushToast]);

  const handleStartPreset = useCallback((preset: DrillPreset) => {
    setActivePreset(preset);
    setActiveReview(null);
    setActiveOpen(null);
    setDrillSessionKey((k) => k + 1);
    setMode('drill');
  }, []);

  const handleReviewDrill = useCallback((drill: Drill) => {
    setActivePreset(null);
    setActiveReview(drill);
    setActiveOpen(null);
    setDrillSessionKey((k) => k + 1);
    setMode('drill');
  }, []);

  return (
    <>
      {mode === 'arena' && (
        <DrillArena
          history={drillHistory}
          dailyGoal={dailyGoal}
          challengeSince={challengeSince}
          onChangeDailyGoal={handleChangeDailyGoal}
          onStartPreset={handleStartPreset}
          onReviewDrill={handleReviewDrill}
          onStartChallenge={handleStartChallenge}
          onImportHistory={handleImportHistory}
          onOpenTerminal={() => setMode('terminal')}
          onOpenCloud={() => setCloudModalOpen(true)}
          cloudConnected={!!cloud.user}
        />
      )}

      {mode === 'drill' && (
        <Suspense
          fallback={
            <div className="h-[100dvh] w-screen bg-[#0f131d] flex items-center justify-center text-[#9ca3af] text-[13px]">
              Opening Drill Lab…
            </div>
          }
        >
          <DrillMode
            key={drillSessionKey}
            history={drillHistory}
            dailyGoal={dailyGoal}
            challengeSince={challengeSince}
            initialPreset={activePreset}
            initialReview={activeReview}
            initialOpen={activeOpen}
            onSaveDrill={handleSaveDrill}
            onExitToArena={() => {
              setActiveOpen(null);
              setMode('arena');
            }}
            onOpenTerminal={() => {
              setActiveOpen(null);
              setMode('terminal');
            }}
          />
        </Suspense>
      )}

      {mode === 'terminal' && (
        <div className="h-[100dvh] w-screen flex flex-col bg-[#131722] text-[#d1d4dc] overflow-hidden">
          <TopToolbar
            cloudUser={cloud.user}
            syncStatus={cloud.syncStatus}
            onOpenCloud={() => setCloudModalOpen(true)}
            onOpenArena={() => setMode('arena')}
          />

          <div className="flex-1 flex min-h-0 min-w-0 overflow-hidden relative">
            <LeftDrawingRail />
            <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
              <TradingChart />
              <BottomDrawer
                mobileOpen={mobilePanel === 'journal'}
                onMobileClose={() => setMobilePanel('chart')}
              />
            </div>
            <OrderTicketPanel
              mobileOpen={mobilePanel === 'trade'}
              onMobileClose={() => setMobilePanel('chart')}
            />
          </div>

          {mobilePanel === 'draw' && (
            <MobileDrawingStrip onToolPicked={() => setMobilePanel('chart')} />
          )}
          <MobileNavBar activePanel={mobilePanel} onSelectPanel={setMobilePanel} />
          <ReplayToolbar />

          <Suspense fallback={null}>
            <GoToDateModal />
            <CsvUploadModal />
            <SettingsModal />
          </Suspense>
        </div>
      )}

      {cloudModalOpen && (
        <Suspense fallback={null}>
          <CloudSyncModal
            open={cloudModalOpen}
            onClose={() => setCloudModalOpen(false)}
            user={cloud.user}
            syncStatus={cloud.syncStatus}
            lastSyncedAt={cloud.lastSyncedAt}
            autoSync={cloud.autoSync}
            onToggleAutoSync={cloud.toggleAutoSync}
            onConfigChanged={() => setConfigVersion((v) => v + 1)}
            onSyncComplete={(st) => cloud.markSynced(st)}
          />
        </Suspense>
      )}

      <ToastStack />
    </>
  );
}

export default App;
