import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import {
  AccountState,
  Candle,
  ClosedTrade,
  CurrencyCode,
  DatasetMeta,
  DrawingObject,
  DrawingTool,
  EquityPoint,
  FillAssumption,
  Order,
  OrderDraft,
  OrderSide,
  OrderType,
  Position,
  ReplaySpeed,
  ReplayState,
  TIMEFRAME_SECONDS,
  Timeframe,
  TimezoneMode,
  ToastMessage,
} from '../types/trading';
import {
  DEMO_INSTRUMENT_IDS,
  generateDemoDataset,
  generateSampleNiftyDataset,
} from '../data/sampleData';
import {
  buildDisplay,
  findLastIndexAtOrBefore,
  getAvailableTimeframes,
  getBucketStart,
  resampleCandlesIncremental,
} from '../data/resampler';
import {
  cachedLibraryBars,
  hasNativeFile,
  libraryMeta,
  loadLibraryBars,
  loadManifest,
  releaseOtherInstruments,
} from '../data/marketLibrary';
import {
  areLevelsValidForSide,
  closePositionInternal,
  markToMarket,
  openMarketPosition,
  processBarExecution,
} from '../engine/matchingEngine';
import { loadCandlesFromIdb, saveCandlesToIdb } from './persistence';
import { createId } from '../utils/id';

interface ReplaySnapshot {
  cursorIndex: number;
  cursorTime: number | null;
  account: AccountState;
  positions: Position[];
  orders: Order[];
  closedTrades: ClosedTrade[];
  equityCurve: EquityPoint[];
}

export type BottomTab = 'positions' | 'orders' | 'history' | 'analytics';

const DEFAULT_ACCOUNT: AccountState = {
  startingBalance: 100000,
  balance: 100000,
  equity: 100000,
  unrealizedPnL: 0,
  realizedPnL: 0,
  defaultRiskPercent: 1.0,
  currency: 'INR',
  commissionPerOrder: 20,
  slippagePoints: 0,
  fillAssumption: 'conservative',
};

const MAX_DRAWING_HISTORY = 60;
const MAX_REPLAY_UNDO = 250;

const STORAGE_KEY = 'pa-replay-state-v2';
const DEFAULT_LIBRARY_ID = 'lib_nifty-50';
// Read before the store is created: only brand-new visitors are started on real NIFTY 50 data
let firstVisit = false;
try {
  firstVisit = localStorage.getItem(STORAGE_KEY) === null;
} catch {
  // Storage blocked: keep the built-in demo start
}
// Latest instrument requested; a slower earlier download must not override it
let libraryRequest = '';

const isSession = (meta: DatasetMeta) => meta.exchange === 'NSE' || meta.exchange === 'BSE';

/** Chart series for the current dataset, using native library files when downloaded. */
function view(base: Candle[], meta: DatasetMeta, tf: Timeframe, cutoff: number | null): Candle[] {
  const native = meta.source === 'library' ? cachedLibraryBars(meta.id, tf) : undefined;
  return buildDisplay(base, meta.baseTimeframe, tf, cutoff, isSession(meta), native);
}

const initialDemo = generateSampleNiftyDataset();

// Non-persisted ephemeral history stacks (kept in module scope for speed & clean serialization)
let drawingPast: DrawingObject[][] = [];
let drawingFuture: DrawingObject[][] = [];
let replayUndoStack: ReplaySnapshot[] = [];

function cloneDrawings(drawings: DrawingObject[]): DrawingObject[] {
  return JSON.parse(JSON.stringify(drawings)) as DrawingObject[];
}

function createInitialReplayState(candles: Candle[]): ReplayState {
  const lastIdx = Math.max(0, candles.length - 1);
  return {
    active: false,
    isPlaying: false,
    cursorTime: candles[lastIdx]?.time ?? null,
    cursorIndex: lastIdx,
    speed: 2,
    stepMode: 'timeframe',
    selectingCut: false,
  };
}

export interface TradingStore {
  // --- Dataset & View ---
  datasetMeta: DatasetMeta;
  baseCandles: Candle[];
  displayCandles: Candle[];
  timeframe: Timeframe;
  timezone: TimezoneMode;
  hydratingDataset: boolean;

  // --- Drawing Suite ---
  activeTool: DrawingTool;
  magnetMode: boolean;
  hideAllDrawings: boolean;
  drawings: DrawingObject[];
  selectedDrawingId: string | null;
  canUndoDrawing: boolean;
  canRedoDrawing: boolean;

  // --- Replay ---
  replay: ReplayState;

  // --- Paper Account & Orders ---
  account: AccountState;
  positions: Position[];
  orders: Order[];
  closedTrades: ClosedTrade[];
  equityCurve: EquityPoint[];
  orderDraft: OrderDraft | null;

  // --- UI Chrome ---
  bottomDrawerOpen: boolean;
  bottomTab: BottomTab;
  orderTicketOpen: boolean;
  csvModalOpen: boolean;
  settingsModalOpen: boolean;
  goToDateOpen: boolean;
  toasts: ToastMessage[];
  resetChartToken: number;
  jumpChartToken: number;

  // --- Actions ---
  hydratePersistedDataset: () => Promise<void>;
  loadDataset: (meta: DatasetMeta, candles: Candle[]) => void;
  switchDemoInstrument: (instrumentId: string) => void;
  switchLibraryInstrument: (id: string) => Promise<void>;
  resetToDemoDataset: () => void;
  setTimeframe: (tf: Timeframe) => void;
  toggleTimezone: () => void;
  triggerResetChart: () => void;

  // Drawing actions
  setActiveTool: (tool: DrawingTool) => void;
  toggleMagnet: () => void;
  toggleHideAllDrawings: () => void;
  addDrawing: (drawing: DrawingObject) => void;
  updateDrawing: (id: string, patch: Partial<DrawingObject>, recordHistory?: boolean) => void;
  replaceDrawingSilent: (id: string, drawing: DrawingObject) => void;
  commitDrawingSnapshot: (snapshot: DrawingObject[]) => void;
  deleteDrawing: (id: string) => void;
  clearAllDrawings: () => void;
  selectDrawing: (id: string | null) => void;
  undoDrawing: () => void;
  redoDrawing: () => void;

  // Replay actions
  enterCutMode: () => void;
  cancelCutMode: () => void;
  startReplayAtTime: (time: number, autoPlay?: boolean) => void;
  startReplayAtIndex: (index: number, autoPlay?: boolean) => void;
  exitReplay: () => void;
  togglePlayPause: () => void;
  setReplayPlaying: (playing: boolean) => void;
  setReplaySpeed: (speed: ReplaySpeed) => void;
  setReplayStepMode: (mode: 'timeframe' | 'base') => void;
  stepForward: (steps?: number) => void;
  stepBackward: () => void;

  // Trading actions
  placeOrder: (params: {
    side: OrderSide;
    type: OrderType;
    quantity: number;
    limitPrice?: number;
    stopLoss: number | null;
    takeProfit: number | null;
    note?: string;
  }) => void;
  cancelOrder: (orderId: string) => void;
  modifyOrder: (orderId: string, patch: Partial<Pick<Order, 'limitPrice' | 'stopLoss' | 'takeProfit'>>) => void;
  updatePositionLevels: (positionId: string, stopLoss: number | null, takeProfit: number | null) => void;
  moveSlToBreakeven: (positionId: string) => void;
  partialClosePosition: (positionId: string) => void;
  closePosition: (positionId: string) => void;
  closeAllPositions: () => void;
  setOrderDraft: (draft: OrderDraft | null) => void;
  resetAccount: (options?: Partial<{ startingBalance: number; currency: CurrencyCode }>) => void;
  updateAccountSettings: (patch: Partial<{
    startingBalance: number;
    defaultRiskPercent: number;
    currency: CurrencyCode;
    commissionPerOrder: number;
    slippagePoints: number;
    fillAssumption: FillAssumption;
  }>) => void;

  // UI actions
  setBottomDrawerOpen: (open: boolean) => void;
  setBottomTab: (tab: BottomTab) => void;
  setOrderTicketOpen: (open: boolean) => void;
  setCsvModalOpen: (open: boolean) => void;
  setSettingsModalOpen: (open: boolean) => void;
  setGoToDateOpen: (open: boolean) => void;
  applyCloudSnapshot: (snap: Partial<{
    account: AccountState;
    positions: Position[];
    orders: Order[];
    closedTrades: ClosedTrade[];
    equityCurve: EquityPoint[];
    drawings: DrawingObject[];
    timeframe: Timeframe;
  }>) => void;
  pushToast: (message: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
}

function swapDrawings<T>(from: string, current: T[], to: string): T[] {
  if (from === to) return current;
  try {
    localStorage.setItem(`pa-drawings-${from}`, JSON.stringify(current));
  } catch {
    // Storage full/blocked: keep going rather than crashing
  }
  try {
    const raw = localStorage.getItem(`pa-drawings-${to}`);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

/** Refund entry commissions when switching instruments discards open positions. */
function refundDiscardedPositions(account: AccountState, positions: Position[]): AccountState {
  if (positions.length === 0) {
    return { ...account, equity: account.balance, unrealizedPnL: 0 };
  }
  const refund = positions.reduce((sum, p) => {
    const ratio = p.initialQuantity > 0 ? p.quantity / p.initialQuantity : 1;
    return sum + account.commissionPerOrder * ratio;
  }, 0);
  const balance = account.balance + refund;
  const realizedPnL = account.realizedPnL + refund;
  return { ...account, balance, realizedPnL, unrealizedPnL: 0, equity: balance };
}

/** Roll back replay ledger cleanly when scrubbing or jumping to an earlier timestamp. */
function rollbackLedgerToTime(
  cutoff: number,
  account: AccountState,
  positions: Position[],
  orders: Order[],
  closedTrades: ClosedTrade[],
  equityCurve: EquityPoint[]
) {
  const keptTrades = closedTrades.filter((tr) => tr.exitTime <= cutoff);
  const keptOrders = orders.filter((o) => o.createdAtTime <= cutoff);
  const droppedPositions = positions.filter((p) => p.entryTime > cutoff);
  const keptPositions = positions.filter((p) => p.entryTime <= cutoff);
  const keptCurve = equityCurve.filter((pt) => pt.time <= cutoff);

  const nothingDropped =
    keptTrades.length === closedTrades.length &&
    keptOrders.length === orders.length &&
    droppedPositions.length === 0 &&
    keptCurve.length === equityCurve.length;

  if (nothingDropped) {
    return { account, positions, orders, closedTrades, equityCurve };
  }

  // Recompute realized balance accurately from surviving trades & remaining open positions' entry fees
  const realizedFromTrades = keptTrades.reduce((sum, tr) => sum + tr.netPnL, 0);
  const openEntryFees = keptPositions.reduce((sum, p) => {
    const ratio = p.initialQuantity > 0 ? p.quantity / p.initialQuantity : 1;
    return sum + account.commissionPerOrder * ratio;
  }, 0);
  const realizedPnL = realizedFromTrades - openEntryFees;
  const balance = account.startingBalance + realizedPnL;
  const unrealizedPnL = keptPositions.reduce((sum, p) => sum + p.unrealizedPnL, 0);
  const nextCurve =
    keptCurve.length > 0
      ? keptCurve
      : [{ time: cutoff, balance, equity: balance + unrealizedPnL, drawdownPct: 0 }];

  return {
    account: { ...account, balance, realizedPnL, unrealizedPnL, equity: balance + unrealizedPnL },
    positions: keptPositions,
    orders: keptOrders,
    closedTrades: keptTrades,
    equityCurve: nextCurve,
  };
}

// Batch writes so replay does not serialise the journal on every change.
const pending = new Map<string, string>();
let storageWarned = false;
const flush = () => {
  for (const [k, v] of Array.from(pending.entries())) {
    try {
      localStorage.setItem(k, v);
      pending.delete(k);
    } catch {
      if (!storageWarned) {
        storageWarned = true;
        console.error('Journal not saved: browser storage is full or blocked.');
      }
    }
  }
};
const lazyStorage = {
  getItem: (k: string) => {
    if (pending.has(k)) return pending.get(k) ?? null;
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k: string, v: string) => {
    if (!pending.size) setTimeout(flush, 500);
    pending.set(k, v);
  },
  removeItem: (k: string) => {
    pending.delete(k);
    try {
      localStorage.removeItem(k);
    } catch {
      // Ignore
    }
  },
};
if (typeof window !== 'undefined') window.addEventListener('pagehide', flush);

export const useTradingStore = create<TradingStore>()(
  persist(
    (set, get) => ({
      datasetMeta: initialDemo.meta,
      baseCandles: initialDemo.candles,
      displayCandles: view(initialDemo.candles, initialDemo.meta, '15m', null),
      timeframe: '15m',
      timezone: 'LOCAL',
      hydratingDataset: false,

      activeTool: 'cursor',
      magnetMode: true,
      hideAllDrawings: false,
      drawings: [],
      selectedDrawingId: null,
      canUndoDrawing: false,
      canRedoDrawing: false,

      replay: createInitialReplayState(initialDemo.candles),

      account: { ...DEFAULT_ACCOUNT },
      positions: [],
      orders: [],
      closedTrades: [],
      equityCurve: [
        {
          time: initialDemo.candles[0].time,
          balance: DEFAULT_ACCOUNT.startingBalance,
          equity: DEFAULT_ACCOUNT.startingBalance,
          drawdownPct: 0,
        },
      ],
      orderDraft: null,

      bottomDrawerOpen: true,
      bottomTab: 'positions',
      orderTicketOpen: true,
      csvModalOpen: false,
      settingsModalOpen: false,
      goToDateOpen: false,
      toasts: [],
      resetChartToken: 0,
      jumpChartToken: 0,

      hydratePersistedDataset: async () => {
        const state = get();
        if (firstVisit) {
          firstVisit = false;
          await get().switchLibraryInstrument(DEFAULT_LIBRARY_ID);
          return;
        }
        if (state.datasetMeta.source === 'library') {
          const { id } = state.datasetMeta;
          libraryRequest = id;
          set({ hydratingDataset: true, baseCandles: [], displayCandles: [] });
          try {
            const tf = state.timeframe;
            const [base] = await Promise.all([
              loadLibraryBars(id, '1m'),
              hasNativeFile(tf) ? loadLibraryBars(id, tf) : null,
            ]);
            if (libraryRequest !== id) return;
            const { replay, datasetMeta } = get();
            const idx =
              replay.active && replay.cursorTime !== null
                ? Math.max(0, findLastIndexAtOrBefore(base, replay.cursorTime))
                : base.length - 1;
            set({
              baseCandles: base,
              displayCandles: view(base, datasetMeta, tf, replay.active ? base[idx].time : null),
              replay: { ...replay, isPlaying: false, cursorIndex: idx, cursorTime: base[idx].time },
              hydratingDataset: false,
              resetChartToken: get().resetChartToken + 1,
            });
          } catch {
            // Keep saved trades and drawings; a reload retries the download
            set({ hydratingDataset: false });
            get().pushToast('Could not download market data. Check your connection and reload.', 'danger');
          }
          return;
        }
        if (state.datasetMeta.source === 'demo') {
          // Ensure stale cached demo IDs upgrade cleanly to the latest 1m 6.6M dataset
          const targetId = DEMO_INSTRUMENT_IDS.has(state.datasetMeta.id)
            ? state.datasetMeta.id
            : initialDemo.meta.id;
          const fresh = targetId === initialDemo.meta.id ? initialDemo : generateDemoDataset(targetId);
          const validTfs = getAvailableTimeframes(fresh.meta.baseTimeframe);
          const tf = validTfs.includes(state.timeframe) ? state.timeframe : '15m';
          const isSameId = targetId === state.datasetMeta.id;
          const idx =
            isSameId && state.replay.active && state.replay.cursorTime !== null
              ? Math.max(0, findLastIndexAtOrBefore(fresh.candles, state.replay.cursorTime))
              : fresh.candles.length - 1;
          const cutoff = isSameId && state.replay.active ? fresh.candles[idx].time : null;
          set({
            datasetMeta: fresh.meta,
            baseCandles: fresh.candles,
            timeframe: tf,
            displayCandles: view(fresh.candles, fresh.meta, tf, cutoff),
            replay: isSameId
              ? {
                  ...state.replay,
                  stepMode: state.replay.stepMode ?? 'timeframe',
                  isPlaying: false,
                  cursorIndex: idx,
                  cursorTime: fresh.candles[idx].time,
                }
              : createInitialReplayState(fresh.candles),
          });
          return;
        }
        set({ hydratingDataset: true });
        const saved = await loadCandlesFromIdb(state.datasetMeta.id);
        if (saved && saved.length > 0) {
          const validTfs = getAvailableTimeframes(state.datasetMeta.baseTimeframe);
          const tf = validTfs.includes(state.timeframe) ? state.timeframe : state.datasetMeta.baseTimeframe;
          const idx = state.replay.active && state.replay.cursorTime !== null
            ? Math.max(0, findLastIndexAtOrBefore(saved, state.replay.cursorTime))
            : saved.length - 1;
          const cutoff = state.replay.active ? saved[idx].time : null;
          set({
            baseCandles: saved,
            timeframe: tf,
            displayCandles: view(saved, state.datasetMeta, tf, cutoff),
            replay: {
              ...state.replay,
              isPlaying: false,
              cursorIndex: idx,
              cursorTime: saved[idx].time,
            },
            hydratingDataset: false,
          });
        } else {
          // Fallback to demo if IndexedDB was cleared externally
          get().resetToDemoDataset();
          set({ hydratingDataset: false });
        }
      },

      switchLibraryInstrument: async (id) => {
        libraryRequest = id;
        const tf = get().timeframe;
        set({ hydratingDataset: true });
        try {
          const [list, base] = await Promise.all([
            loadManifest(),
            loadLibraryBars(id, '1m'),
            hasNativeFile(tf) ? loadLibraryBars(id, tf) : null,
          ]);
          const inst = list.find((i) => i.id === id);
          if (libraryRequest !== id || !inst) return;
          const meta = libraryMeta(inst, base);
          replayUndoStack = [];
          drawingPast = [];
          drawingFuture = [];
          const nowTf = get().timeframe;
          set((s) => ({
            datasetMeta: meta,
            baseCandles: base,
            displayCandles: view(base, meta, nowTf, null),
            drawings: swapDrawings(s.datasetMeta.id, s.drawings, meta.id),
            selectedDrawingId: null,
            canUndoDrawing: false,
            canRedoDrawing: false,
            replay: createInitialReplayState(base),
            account: { ...refundDiscardedPositions(s.account, s.positions), currency: meta.currency },
            positions: [],
            orders: [],
            hydratingDataset: false,
            resetChartToken: s.resetChartToken + 1,
          }));
          releaseOtherInstruments(id);
          if (hasNativeFile(nowTf) && !cachedLibraryBars(id, nowTf)) {
            get().setTimeframe(nowTf);
          }
          get().pushToast(`Loaded ${meta.symbol} (${base.length.toLocaleString()} 1m bars)`, 'success');
        } catch {
          if (libraryRequest !== id) return;
          set({ hydratingDataset: false });
          get().pushToast('Could not download market data. Check your connection and retry.', 'danger');
        }
      },

      loadDataset: (meta, candles) => {
        libraryRequest = '';
        set({ hydratingDataset: false });
        saveCandlesToIdb(meta.id, candles);
        replayUndoStack = [];
        drawingPast = [];
        drawingFuture = [];
        const available = getAvailableTimeframes(meta.baseTimeframe);
        const preferredTf: Timeframe = available.includes('5m') ? '5m' : available[0];
        const display = view(candles, meta, preferredTf, null);
        set((s) => ({
          datasetMeta: meta,
          baseCandles: candles,
          displayCandles: display,
          timeframe: preferredTf,
          drawings: swapDrawings(s.datasetMeta.id, s.drawings, meta.id),
          selectedDrawingId: null,
          canUndoDrawing: false,
          canRedoDrawing: false,
          replay: createInitialReplayState(candles),
          account: { ...refundDiscardedPositions(s.account, s.positions), currency: meta.currency },
          positions: [],
          orders: [],
          resetChartToken: s.resetChartToken + 1,
        }));
        get().pushToast(`Loaded ${meta.name} (${candles.length.toLocaleString()} bars)`, 'success');
      },

      switchDemoInstrument: (instrumentId) => {
        libraryRequest = '';
        set({ hydratingDataset: false });
        const state = get();
        const { meta, candles } = generateDemoDataset(instrumentId);
        replayUndoStack = [];
        drawingPast = [];
        drawingFuture = [];
        const available = getAvailableTimeframes(meta.baseTimeframe);
        const tf = available.includes(state.timeframe) ? state.timeframe : '15m';
        const display = view(candles, meta, tf, null);
        set((s) => ({
          datasetMeta: meta,
          baseCandles: candles,
          displayCandles: display,
          timeframe: tf,
          drawings: swapDrawings(s.datasetMeta.id, s.drawings, meta.id),
          selectedDrawingId: null,
          canUndoDrawing: false,
          canRedoDrawing: false,
          replay: createInitialReplayState(candles),
          account: { ...refundDiscardedPositions(s.account, s.positions), currency: meta.currency },
          positions: [],
          orders: [],
          resetChartToken: s.resetChartToken + 1,
        }));
        get().pushToast(
          `Switched to ${meta.symbol} (${meta.exchange ?? 'NSE'} • Lot ${meta.lotSize ?? 1} • 1m)`,
          'success'
        );
      },

      resetToDemoDataset: () => {
        get().switchDemoInstrument('demo_nifty50_1m_6m');
      },

      setTimeframe: (tf) => {
        const state = get();
        const available = getAvailableTimeframes(state.datasetMeta.baseTimeframe);
        if (!available.includes(tf)) {
          state.pushToast(`Cannot downsample ${state.datasetMeta.baseTimeframe} source data to ${tf}`, 'warning');
          return;
        }
        const { id, source } = state.datasetMeta;
        if (source === 'library' && hasNativeFile(tf) && !cachedLibraryBars(id, tf)) {
          // Fetch this timeframe's own file first, unless the user switches again meanwhile
          set({ timeframe: tf, displayCandles: view(state.baseCandles, state.datasetMeta, tf, state.replay.active ? state.replay.cursorTime : null) });
          loadLibraryBars(id, tf)
            .then(() => {
              const now = get();
              if (now.datasetMeta.id === id && now.timeframe === tf && now.baseCandles.length) {
                now.setTimeframe(tf);
                now.triggerResetChart();
              }
            })
            .catch(() => get().pushToast(`Could not download ${tf} history; showing bars built from 1m`, 'warning'));
          return;
        }
        const cutoff = state.replay.active ? state.replay.cursorTime : null;
        set({ timeframe: tf, displayCandles: view(state.baseCandles, state.datasetMeta, tf, cutoff) });
      },

      toggleTimezone: () => set((s) => ({ timezone: s.timezone === 'UTC' ? 'LOCAL' : 'UTC' })),
      triggerResetChart: () => set((s) => ({ resetChartToken: s.resetChartToken + 1 })),

      // --- Drawing Actions ---
      setActiveTool: (tool) =>
        set((s) => ({
          activeTool: tool,
          replay: {
            ...s.replay,
            selectingCut: tool === 'cut',
          },
        })),

      toggleMagnet: () => set((s) => ({ magnetMode: !s.magnetMode })),
      toggleHideAllDrawings: () => set((s) => ({ hideAllDrawings: !s.hideAllDrawings })),

      addDrawing: (drawing) => {
        const state = get();
        drawingPast = [...drawingPast.slice(-(MAX_DRAWING_HISTORY - 1)), cloneDrawings(state.drawings)];
        drawingFuture = [];
        set({
          drawings: [...state.drawings, drawing],
          selectedDrawingId: drawing.id,
          activeTool: 'cursor',
          canUndoDrawing: true,
          canRedoDrawing: false,
        });
      },

      updateDrawing: (id, patch, recordHistory = true) => {
        const state = get();
        if (recordHistory) {
          drawingPast = [...drawingPast.slice(-(MAX_DRAWING_HISTORY - 1)), cloneDrawings(state.drawings)];
          drawingFuture = [];
        }
        set({
          drawings: state.drawings.map((d) => (d.id === id ? ({ ...d, ...patch } as DrawingObject) : d)),
          canUndoDrawing: drawingPast.length > 0,
          canRedoDrawing: drawingFuture.length > 0,
        });
      },

      replaceDrawingSilent: (id, drawing) => {
        set((s) => ({
          drawings: s.drawings.map((d) => (d.id === id ? drawing : d)),
        }));
      },

      commitDrawingSnapshot: (snapshot) => {
        drawingPast = [...drawingPast.slice(-(MAX_DRAWING_HISTORY - 1)), cloneDrawings(snapshot)];
        drawingFuture = [];
        set({ canUndoDrawing: drawingPast.length > 0, canRedoDrawing: false });
      },

      deleteDrawing: (id) => {
        const state = get();
        if (!state.drawings.some((d) => d.id === id)) return;
        drawingPast = [...drawingPast.slice(-(MAX_DRAWING_HISTORY - 1)), cloneDrawings(state.drawings)];
        drawingFuture = [];
        set({
          drawings: state.drawings.filter((d) => d.id !== id),
          selectedDrawingId: state.selectedDrawingId === id ? null : state.selectedDrawingId,
          canUndoDrawing: true,
          canRedoDrawing: false,
        });
      },

      clearAllDrawings: () => {
        const state = get();
        if (state.drawings.length === 0) return;
        drawingPast = [...drawingPast.slice(-(MAX_DRAWING_HISTORY - 1)), cloneDrawings(state.drawings)];
        drawingFuture = [];
        set({
          drawings: [],
          selectedDrawingId: null,
          canUndoDrawing: true,
          canRedoDrawing: false,
        });
        state.pushToast('Cleared all drawings', 'info');
      },

      selectDrawing: (id) => set({ selectedDrawingId: id }),

      undoDrawing: () => {
        if (drawingPast.length === 0) return;
        const state = get();
        const prev = drawingPast[drawingPast.length - 1];
        drawingPast = drawingPast.slice(0, -1);
        drawingFuture = [...drawingFuture, cloneDrawings(state.drawings)];
        set({
          drawings: prev,
          selectedDrawingId: null,
          canUndoDrawing: drawingPast.length > 0,
          canRedoDrawing: true,
        });
      },

      redoDrawing: () => {
        if (drawingFuture.length === 0) return;
        const state = get();
        const next = drawingFuture[drawingFuture.length - 1];
        drawingFuture = drawingFuture.slice(0, -1);
        drawingPast = [...drawingPast, cloneDrawings(state.drawings)];
        set({
          drawings: next,
          selectedDrawingId: null,
          canUndoDrawing: true,
          canRedoDrawing: drawingFuture.length > 0,
        });
      },

      // --- Replay Actions ---
      enterCutMode: () =>
        set((s) => ({
          activeTool: 'cut',
          replay: { ...s.replay, isPlaying: false, selectingCut: true },
        })),

      cancelCutMode: () =>
        set((s) => ({
          activeTool: s.activeTool === 'cut' ? 'cursor' : s.activeTool,
          replay: { ...s.replay, selectingCut: false },
        })),

      startReplayAtTime: (time, autoPlay = false) => {
        const state = get();
        const idx = Math.max(0, findLastIndexAtOrBefore(state.baseCandles, time));
        state.startReplayAtIndex(idx, autoPlay);
      },

      startReplayAtIndex: (rawIdx, autoPlay = false) => {
        const state = get();
        if (state.baseCandles.length === 0) return;
        const maxIdx = Math.max(0, state.baseCandles.length - 1);
        const idx = Math.max(0, Math.min(maxIdx, rawIdx));
        const cutoff = state.baseCandles[idx].time;
        const display = view(state.baseCandles, state.datasetMeta, state.timeframe, cutoff);
        replayUndoStack = [];
        const rolled =
          state.replay.cursorTime !== null && cutoff < state.replay.cursorTime
            ? rollbackLedgerToTime(
                cutoff,
                state.account,
                state.positions,
                state.orders,
                state.closedTrades,
                state.equityCurve
              )
            : {
                account: state.account,
                positions: state.positions,
                orders: state.orders,
                closedTrades: state.closedTrades,
                equityCurve: state.equityCurve,
              };
        const marked = markToMarket(rolled.account, rolled.positions, state.baseCandles[idx].close);
        set((s) => ({
          activeTool: 'cursor',
          displayCandles: display,
          account: marked.account,
          positions: marked.positions,
          orders: rolled.orders,
          closedTrades: rolled.closedTrades,
          equityCurve: rolled.equityCurve,
          goToDateOpen: false,
          jumpChartToken: s.jumpChartToken + 1,
          replay: {
            ...state.replay,
            active: true,
            isPlaying: autoPlay && idx < maxIdx,
            selectingCut: false,
            cursorIndex: idx,
            cursorTime: cutoff,
          },
        }));
        const d = new Date(cutoff * 1000);
        state.pushToast(
          `Replay set to ${d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })}`,
          'info'
        );
      },

      exitReplay: () => {
        const state = get();
        replayUndoStack = [];
        const lastIdx = Math.max(0, state.baseCandles.length - 1);
        const display = view(state.baseCandles, state.datasetMeta, state.timeframe, null);
        const lastClose = state.baseCandles[lastIdx]?.close ?? 0;
        const marked = markToMarket(state.account, state.positions, lastClose);
        set((s) => ({
          displayCandles: display,
          account: marked.account,
          positions: marked.positions,
          activeTool: state.activeTool === 'cut' ? 'cursor' : state.activeTool,
          jumpChartToken: s.jumpChartToken + 1,
          replay: {
            ...state.replay,
            active: false,
            isPlaying: false,
            selectingCut: false,
            cursorIndex: lastIdx,
            cursorTime: state.baseCandles[lastIdx]?.time ?? null,
          },
        }));
        state.pushToast('Exited Bar Replay mode', 'info');
      },

      togglePlayPause: () => {
        const state = get();
        if (!state.replay.active) {
          state.pushToast('Click the Replay scissors icon to pick a starting candle first', 'warning');
          return;
        }
        if (state.replay.cursorIndex >= state.baseCandles.length - 1) {
          state.pushToast('Reached end of dataset', 'info');
          set({ replay: { ...state.replay, isPlaying: false } });
          return;
        }
        set({ replay: { ...state.replay, isPlaying: !state.replay.isPlaying } });
      },

      setReplayPlaying: (playing) => set((s) => ({ replay: { ...s.replay, isPlaying: playing } })),
      setReplaySpeed: (speed) => set((s) => ({ replay: { ...s.replay, speed } })),
      setReplayStepMode: (stepMode) => set((s) => ({ replay: { ...s.replay, stepMode } })),

      stepForward: (steps = 1) => {
        const state = get();
        if (!state.replay.active) return;
        const maxIdx = state.baseCandles.length - 1;
        if (state.replay.cursorIndex >= maxIdx) {
          set({ replay: { ...state.replay, isPlaying: false } });
          state.pushToast('Reached end of historical data', 'info');
          return;
        }

        let curIdx = state.replay.cursorIndex;
        let account = state.account;
        let positions = state.positions;
        let orders = state.orders;
        let closedTrades = state.closedTrades;
        let equityCurve = state.equityCurve;
        const collectedEvents: string[] = [];
        const collectedTones: ToastMessage['tone'][] = [];

        // In 'timeframe' step mode, advance to the end of the next chart candle
        // while STILL executing SL/TP/Limit checks on every underlying base candle!
        const baseSec = TIMEFRAME_SECONDS[state.datasetMeta.baseTimeframe];
        const tfSec = TIMEFRAME_SECONDS[state.timeframe];
        const useTfStep = state.replay.stepMode === 'timeframe' && tfSec > baseSec;

        let baseStepsToRun = Math.min(steps, maxIdx - curIdx);
        if (useTfStep) {
          // Record single undo snapshot for the whole timeframe candle step
          replayUndoStack.push({
            cursorIndex: curIdx,
            cursorTime: state.baseCandles[curIdx].time,
            account,
            positions,
            orders,
            closedTrades,
            equityCurve,
          });
          if (replayUndoStack.length > MAX_REPLAY_UNDO) replayUndoStack.shift();

          const session = isSession(state.datasetMeta);
          const bucketAt = (i: number) => getBucketStart(state.baseCandles, i, tfSec, session);
          let tfCompleted = 0;
          let probe = curIdx;
          while (probe < maxIdx && tfCompleted < steps) {
            const curBucket = bucketAt(probe);
            probe += 1;
            const nextBucket = bucketAt(probe);
            if (nextBucket !== curBucket) {
              // Advance through this newly started candle until its last sub-bar or next bucket
              while (probe + 1 <= maxIdx && bucketAt(probe + 1) === nextBucket) {
                probe += 1;
              }
              tfCompleted += 1;
            }
          }
          baseStepsToRun = probe - curIdx;
        }

        for (let s = 0; s < baseStepsToRun; s++) {
          if (!useTfStep) {
            replayUndoStack.push({
              cursorIndex: curIdx,
              cursorTime: state.baseCandles[curIdx].time,
              account,
              positions,
              orders,
              closedTrades,
              equityCurve,
            });
            if (replayUndoStack.length > MAX_REPLAY_UNDO) replayUndoStack.shift();
          }

          curIdx += 1;
          const nextBar = state.baseCandles[curIdx];
          const res = processBarExecution(
            nextBar,
            account,
            positions,
            orders,
            closedTrades,
            equityCurve,
            state.datasetMeta.tickSize
          );
          account = res.account;
          positions = res.positions;
          orders = res.orders;
          closedTrades = res.closedTrades;
          equityCurve = res.equityCurve;

          for (const ev of res.events) {
            collectedEvents.push(ev.label);
            collectedTones.push(ev.type === 'tp' ? 'success' : ev.type === 'sl' ? 'danger' : 'info');
          }
        }

        // Record new open-position drawdown peaks without spamming >2000 Firestore points
        if (positions.length > 0 && equityCurve.length < 1950) {
          const peak = equityCurve.reduce(
            (m, p) => Math.max(m, p.balance, p.equity),
            account.startingBalance
          );
          if (peak > 0) {
            const dd = ((peak - account.equity) / peak) * 100;
            const prevMaxDd = equityCurve.reduce((m, p) => Math.max(m, p.drawdownPct), 0);
            if (dd > prevMaxDd + 0.15) {
              equityCurve = [
                ...equityCurve,
                {
                  time: state.baseCandles[curIdx].time,
                  balance: account.balance,
                  equity: account.equity,
                  drawdownPct: dd,
                },
              ];
            }
          }
        }

        const cutoff = state.baseCandles[curIdx].time;
        const display = resampleCandlesIncremental(
          state.displayCandles,
          state.baseCandles,
          state.replay.cursorIndex,
          curIdx,
          state.datasetMeta.baseTimeframe,
          state.timeframe,
          isSession(state.datasetMeta)
        );
        const reachedEnd = curIdx >= maxIdx;

        set({
          displayCandles: display,
          account,
          positions,
          orders,
          closedTrades,
          equityCurve,
          replay: {
            ...state.replay,
            cursorIndex: curIdx,
            cursorTime: cutoff,
            isPlaying: reachedEnd ? false : state.replay.isPlaying,
          },
        });

        for (let i = 0; i < Math.min(collectedEvents.length, 3); i++) {
          state.pushToast(collectedEvents[i], collectedTones[i]);
        }
        if (reachedEnd) {
          state.pushToast('Replay reached final candle', 'info');
        }
      },

      stepBackward: () => {
        const state = get();
        if (!state.replay.active) return;
        const prev = replayUndoStack.pop();
        if (prev) {
          const display = view(state.baseCandles, state.datasetMeta, state.timeframe, prev.cursorTime);
          set({
            displayCandles: display,
            account: prev.account,
            positions: prev.positions,
            orders: prev.orders,
            closedTrades: prev.closedTrades,
            equityCurve: prev.equityCurve,
            replay: {
              ...state.replay,
              isPlaying: false,
              cursorIndex: prev.cursorIndex,
              cursorTime: prev.cursorTime,
            },
          });
        } else if (state.replay.cursorIndex > 0) {
          const prevIdx = state.replay.cursorIndex - 1;
          const cutoff = state.baseCandles[prevIdx].time;
          const display = view(state.baseCandles, state.datasetMeta, state.timeframe, cutoff);
          const marked = markToMarket(state.account, state.positions, state.baseCandles[prevIdx].close);
          set({
            displayCandles: display,
            account: marked.account,
            positions: marked.positions,
            replay: {
              ...state.replay,
              isPlaying: false,
              cursorIndex: prevIdx,
              cursorTime: cutoff,
            },
          });
        }
      },

      // --- Paper Trading Actions ---
      placeOrder: ({ side, type, quantity, limitPrice, stopLoss, takeProfit, note }) => {
        const state = get();
        const activeBar = state.baseCandles[state.replay.active ? state.replay.cursorIndex : state.baseCandles.length - 1];
        if (!activeBar) return;
        const slip = side === 'buy' ? state.account.slippagePoints : -state.account.slippagePoints;
        const ref = type === 'market' ? activeBar.close + slip : (limitPrice ?? activeBar.close);
        if (!areLevelsValidForSide(side, ref, stopLoss, takeProfit)) {
          get().pushToast('Stop or target is on the wrong side of the entry (including slippage)', 'warning');
          return;
        }
        const qty = Math.max(1, Math.round(quantity));

        if (type === 'market') {
          const res = openMarketPosition(
            side,
            qty,
            activeBar.close,
            activeBar.time,
            stopLoss,
            takeProfit,
            note,
            state.account,
            state.positions,
            state.orders,
            state.equityCurve
          );
          set({
            account: res.account,
            positions: res.positions,
            orders: res.orders,
            equityCurve: res.equityCurve,
            orderDraft: null,
          });
          state.pushToast(
            `Opened ${side.toUpperCase()} ${qty} @ ${res.position.entryPrice.toFixed(2)}`,
            side === 'buy' ? 'success' : 'danger'
          );
          return;
        }

        // Pending Limit / Stop Order
        const trigger = limitPrice ?? activeBar.close;
        const newOrder: Order = {
          id: createId('ord'),
          side,
          type,
          status: 'pending',
          quantity: qty,
          limitPrice: trigger,
          stopLoss,
          takeProfit,
          note,
          createdAtTime: activeBar.time,
        };
        set({
          orders: [newOrder, ...state.orders],
          bottomTab: 'orders',
          bottomDrawerOpen: true,
          orderDraft: null,
        });
        state.pushToast(
          `Placed ${side.toUpperCase()} ${type.toUpperCase()} @ ${trigger.toFixed(2)}`,
          'info'
        );
      },

      cancelOrder: (orderId) => {
        set((s) => ({
          orders: s.orders.map((o) => (o.id === orderId ? { ...o, status: 'cancelled' as const } : o)),
        }));
        get().pushToast('Order cancelled', 'info');
      },

      modifyOrder: (orderId, patch) => {
        set((s) => ({
          orders: s.orders.map((o) => (o.id === orderId ? { ...o, ...patch } : o)),
        }));
      },

      updatePositionLevels: (positionId, stopLoss, takeProfit) => {
        set((s) => ({
          positions: s.positions.map((p) => (p.id === positionId ? { ...p, stopLoss, takeProfit } : p)),
        }));
      },

      moveSlToBreakeven: (positionId) => {
        const state = get();
        const pos = state.positions.find((p) => p.id === positionId);
        if (!pos) return;
        set({
          positions: state.positions.map((p) =>
            p.id === positionId ? { ...p, stopLoss: p.entryPrice } : p
          ),
        });
        state.pushToast(`SL moved to breakeven @ ${pos.entryPrice.toFixed(2)}`, 'info');
      },

      partialClosePosition: (positionId) => {
        const state = get();
        const pos = state.positions.find((p) => p.id === positionId);
        if (!pos) return;
        const bar = state.baseCandles[state.replay.active ? state.replay.cursorIndex : state.baseCandles.length - 1];
        if (!bar) return;

        const closeQty = pos.quantity > 1 ? Math.floor(pos.quantity / 2) : pos.quantity;
        const res = closePositionInternal(
          pos,
          bar.close,
          bar.time,
          closeQty,
          closeQty < pos.quantity ? 'Partial Close (50%)' : 'Manual Close',
          state.account,
          state.closedTrades,
          state.equityCurve
        );
        const nextPositions = res.updatedPosition
          ? state.positions.map((p) => (p.id === positionId ? res.updatedPosition! : p))
          : state.positions.filter((p) => p.id !== positionId);
        const marked = markToMarket(res.account, nextPositions, bar.close);
        set({
          account: marked.account,
          positions: marked.positions,
          closedTrades: res.closedTrades,
          equityCurve: res.equityCurve,
        });
        state.pushToast(
          `Closed 50% (${closeQty}) @ ${bar.close.toFixed(2)} (${res.trade.netPnL >= 0 ? '+' : ''}${res.trade.netPnL.toFixed(2)})`,
          res.trade.netPnL >= 0 ? 'success' : 'danger'
        );
      },

      closePosition: (positionId) => {
        const state = get();
        const pos = state.positions.find((p) => p.id === positionId);
        if (!pos) return;
        const bar = state.baseCandles[state.replay.active ? state.replay.cursorIndex : state.baseCandles.length - 1];
        if (!bar) return;

        const res = closePositionInternal(
          pos,
          bar.close,
          bar.time,
          pos.quantity,
          'Manual Close',
          state.account,
          state.closedTrades,
          state.equityCurve
        );
        const nextPositions = state.positions.filter((p) => p.id !== positionId);
        const marked = markToMarket(res.account, nextPositions, bar.close);
        set({
          account: marked.account,
          positions: marked.positions,
          closedTrades: res.closedTrades,
          equityCurve: res.equityCurve,
        });
        state.pushToast(
          `Closed ${pos.side.toUpperCase()} @ ${bar.close.toFixed(2)} (${res.trade.netPnL >= 0 ? '+' : ''}${res.trade.netPnL.toFixed(2)})`,
          res.trade.netPnL >= 0 ? 'success' : 'danger'
        );
      },

      closeAllPositions: () => {
        const state = get();
        if (state.positions.length === 0) return;
        const bar = state.baseCandles[state.replay.active ? state.replay.cursorIndex : state.baseCandles.length - 1];
        if (!bar) return;

        let account = state.account;
        let closedTrades = state.closedTrades;
        let equityCurve = state.equityCurve;
        for (const pos of state.positions) {
          const res = closePositionInternal(
            pos,
            bar.close,
            bar.time,
            pos.quantity,
            'Close All',
            account,
            closedTrades,
            equityCurve
          );
          account = res.account;
          closedTrades = res.closedTrades;
          equityCurve = res.equityCurve;
        }
        const marked = markToMarket(account, [], bar.close);
        set({
          account: marked.account,
          positions: [],
          closedTrades,
          equityCurve,
        });
        state.pushToast(`Closed all ${state.positions.length} position(s)`, 'info');
      },

      setOrderDraft: (draft) => {
        set({ orderDraft: draft, orderTicketOpen: true });
      },

      resetAccount: (options) => {
        const state = get();
        const startBal = options?.startingBalance ?? state.account.startingBalance;
        const currency = options?.currency ?? state.account.currency;
        const bar = state.baseCandles[state.replay.active ? state.replay.cursorIndex : state.baseCandles.length - 1];
        replayUndoStack = [];
        set({
          account: {
            ...state.account,
            startingBalance: startBal,
            balance: startBal,
            equity: startBal,
            unrealizedPnL: 0,
            realizedPnL: 0,
            currency,
          },
          positions: [],
          orders: [],
          closedTrades: [],
          equityCurve: [
            {
              time: bar?.time ?? state.baseCandles[0].time,
              balance: startBal,
              equity: startBal,
              drawdownPct: 0,
            },
          ],
        });
        state.pushToast('Paper account ledger reset', 'info');
      },

      updateAccountSettings: (patch) => {
        set((s) => ({
          account: { ...s.account, ...patch },
        }));
        get().pushToast('Account settings updated', 'success');
      },

      setBottomDrawerOpen: (open) => set({ bottomDrawerOpen: open }),
      setBottomTab: (tab) => set({ bottomTab: tab, bottomDrawerOpen: true }),
      setOrderTicketOpen: (open) => set({ orderTicketOpen: open }),
      setCsvModalOpen: (open) => set({ csvModalOpen: open }),
      setSettingsModalOpen: (open) => set({ settingsModalOpen: open }),
      setGoToDateOpen: (open) => set({ goToDateOpen: open }),

      applyCloudSnapshot: (snap) => {
        const state = get();
        const validTfs = getAvailableTimeframes(state.datasetMeta.baseTimeframe);
        const nextTf =
          snap.timeframe && validTfs.includes(snap.timeframe) ? snap.timeframe : state.timeframe;
        const cutoff = state.replay.active ? state.replay.cursorTime : null;
        const nextDisplay =
          nextTf !== state.timeframe
            ? view(state.baseCandles, state.datasetMeta, nextTf, cutoff)
            : state.displayCandles;
        set({
          account: snap.account ? { ...state.account, ...snap.account } : state.account,
          positions: snap.positions ?? state.positions,
          orders: snap.orders ?? state.orders,
          closedTrades: snap.closedTrades ?? state.closedTrades,
          equityCurve: snap.equityCurve ?? state.equityCurve,
          drawings: snap.drawings ?? state.drawings,
          timeframe: nextTf,
          displayCandles: nextDisplay,
        });
        if (
          nextTf !== state.timeframe &&
          state.datasetMeta.source === 'library' &&
          hasNativeFile(nextTf) &&
          !cachedLibraryBars(state.datasetMeta.id, nextTf)
        ) {
          get().setTimeframe(nextTf);
        }
      },

      pushToast: (message, tone = 'info') => {
        const id = createId('toast');
        set((s) => ({
          toasts: [...s.toasts.slice(-3), { id, message, tone }],
        }));
        setTimeout(() => {
          get().dismissToast(id);
        }, 3200);
      },

      dismissToast: (id) =>
        set((s) => ({
          toasts: s.toasts.filter((t) => t.id !== id),
        })),
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => lazyStorage),
      partialize: (state) => ({
        datasetMeta: state.datasetMeta,
        timeframe: state.timeframe,
        timezone: state.timezone,
        magnetMode: state.magnetMode,
        drawings: state.drawings,
        account: state.account,
        positions: state.positions,
        orders: state.orders,
        closedTrades: state.closedTrades,
        equityCurve: state.equityCurve,
        replay: {
          ...state.replay,
          isPlaying: false,
          selectingCut: false,
        },
      }),
    }
  )
);
