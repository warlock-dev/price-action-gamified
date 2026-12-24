// ============================================================
// Core Domain Types — Pure Price Action & Bar-Replay Simulator
// ============================================================

/** Supported display & resampling timeframes */
export type Timeframe = '1m' | '5m' | '15m' | '30m' | '45m' | '1H' | '4H' | '1D';

export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '45m': 2700,
  '1H': 3600,
  '4H': 14400,
  '1D': 86400,
};

export const ALL_TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '30m', '45m', '1H', '4H', '1D'];

/** Timezone display mode */
export type TimezoneMode = 'UTC' | 'LOCAL';

/** Supported paper-account currencies */
export type CurrencyCode = 'INR' | 'USD';

/** Canonical OHLCV bar (time is Unix seconds UTC) */
export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type ContractType = 'spot' | 'futures' | 'call' | 'put';

/** Dataset metadata stored alongside candles */
export interface DatasetMeta {
  id: string;
  name: string;
  symbol: string;
  source: 'demo' | 'csv' | 'library';
  baseTimeframe: Timeframe;
  barCount: number;
  startTime: number;
  endTime: number;
  tickSize: number;
  pricePrecision: number;
  currency: CurrencyCode;
  /** F&O contract lot size (e.g., NIFTY=75, BANKNIFTY=30, SENSEX=20) */
  lotSize?: number;
  contractType?: ContractType;
  exchange?: 'NSE' | 'BSE' | 'CSV';
}

/** CSV flexible column mapping */
export interface CsvColumnMapping {
  timeColumn: string;
  /** Optional separate time-of-day column when date & time are split */
  separateTimeColumn?: string;
  openColumn: string;
  highColumn: string;
  lowColumn: string;
  closeColumn: string;
  volumeColumn?: string;
  /** How to interpret naive timestamps without Z/offset */
  naiveTimezone: 'UTC' | 'IST' | 'LOCAL';
}

// ============================================================
// Synchronized Pure Price Action Drawing Objects
// ============================================================

export type DrawingTool =
  | 'cursor'
  | 'crosshair'
  | 'hline'
  | 'hray'
  | 'trendline'
  | 'rectangle'
  | 'fib'
  | 'longPosition'
  | 'shortPosition'
  | 'cut';

export type DrawingType =
  | 'hline'
  | 'hray'
  | 'trendline'
  | 'rectangle'
  | 'fib'
  | 'longPosition'
  | 'shortPosition';

/** Logical coordinate anchor locked to exact (time, price) */
export interface AnchorPoint {
  time: number; // Unix seconds UTC
  price: number;
}

/** Individual Fibonacci level configuration */
export interface FibLevel {
  ratio: number;
  color: string;
  visible: boolean;
}

export const DEFAULT_FIB_LEVELS: FibLevel[] = [
  { ratio: -0.618, color: '#ab47bc', visible: false },
  { ratio: -0.27, color: '#7e57c2', visible: true },
  { ratio: 0, color: '#787b86', visible: true },
  { ratio: 0.236, color: '#ef5350', visible: true },
  { ratio: 0.382, color: '#f59e0b', visible: true },
  { ratio: 0.5, color: '#26a69a', visible: true },
  { ratio: 0.618, color: '#2962ff', visible: true },
  { ratio: 0.786, color: '#26c6da', visible: true },
  { ratio: 1, color: '#787b86', visible: true },
  { ratio: 1.272, color: '#66bb6a', visible: false },
  { ratio: 1.618, color: '#ffa726', visible: false },
];

export type LineStyle = 'solid' | 'dashed' | 'dotted';

interface DrawingBase {
  id: string;
  type: DrawingType;
  locked: boolean;
  hidden: boolean;
  label?: string;
  createdAt: number;
  zIndex: number;
}

export interface HorizontalLineDrawing extends DrawingBase {
  type: 'hline';
  price: number;
  color: string;
  lineWidth: number;
  lineStyle: LineStyle;
}

export interface HorizontalRayDrawing extends DrawingBase {
  type: 'hray';
  anchor: AnchorPoint;
  color: string;
  lineWidth: number;
  lineStyle: LineStyle;
}

export interface TrendlineDrawing extends DrawingBase {
  type: 'trendline';
  start: AnchorPoint;
  end: AnchorPoint;
  color: string;
  lineWidth: number;
  lineStyle: LineStyle;
  extendRight: boolean;
  extendLeft: boolean;
}

export interface RectangleDrawing extends DrawingBase {
  type: 'rectangle';
  start: AnchorPoint;
  end: AnchorPoint;
  fillColor: string;
  fillOpacity: number; // 0..1
  borderColor: string;
  borderWidth: number;
  extendRight: boolean;
  labelPosition: 'top-left' | 'top-right' | 'center' | 'bottom-left';
  textColor: string;
}

export interface FibRetracementDrawing extends DrawingBase {
  type: 'fib';
  start: AnchorPoint; // 1.0 level (swing origin)
  end: AnchorPoint;   // 0.0 level (swing extreme)
  levels: FibLevel[];
  extendRight: boolean;
  showPrices: boolean;
  showFill: boolean;
  lineWidth: number;
}

export interface PositionBoxDrawing extends DrawingBase {
  type: 'longPosition' | 'shortPosition';
  entry: AnchorPoint;
  endTime: number; // horizontal width anchor
  stopLoss: number;
  takeProfit: number;
  quantity: number; // Optional override; 0 means use account risk sizing
  accountRiskPercent?: number;
}

export type DrawingObject =
  | HorizontalLineDrawing
  | HorizontalRayDrawing
  | TrendlineDrawing
  | RectangleDrawing
  | FibRetracementDrawing
  | PositionBoxDrawing;

// ============================================================
// Paper Trading, Orders, Positions & Trade Journal
// ============================================================

export type OrderSide = 'buy' | 'sell';
export type OrderType = 'market' | 'limit' | 'stop';
export type OrderStatus = 'pending' | 'filled' | 'cancelled';

export interface Order {
  id: string;
  side: OrderSide;
  type: OrderType;
  status: OrderStatus;
  quantity: number;
  limitPrice: number;       // Trigger price for limit/stop orders; execution ref for market
  stopLoss: number | null;
  takeProfit: number | null;
  note?: string;
  createdAtTime: number;    // Replay bar timestamp when submitted
  filledAtTime?: number;
  filledPrice?: number;
}

export interface Position {
  id: string;
  side: OrderSide;
  entryPrice: number;
  entryTime: number;
  quantity: number;
  initialQuantity: number;
  stopLoss: number | null;
  takeProfit: number | null;
  initialStopLoss: number | null;
  unrealizedPnL: number;
  realizedPnL: number;      // Accumulated from partial closes
  note?: string;
}

export type ExitReason =
  | 'Stop Loss'
  | 'Take Profit'
  | 'Manual Close'
  | 'Partial Close (50%)'
  | 'Close All'
  | 'Breakeven SL';

export interface ClosedTrade {
  id: string;
  positionId: string;
  side: OrderSide;
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  grossPnL: number;
  commission: number;
  netPnL: number;
  rMultiple: number | null; // Net PnL relative to initial risk
  exitReason: ExitReason;
  note?: string;
  equityAfter: number;
}

export interface EquityPoint {
  time: number;
  balance: number;
  equity: number;
  drawdownPct: number;
}

/** Intra-bar ambiguity fill rule when both SL and TP sit in same bar's [low, high] */
export type FillAssumption = 'conservative' | 'optimistic';

export interface AccountState {
  startingBalance: number;
  balance: number;           // Realized balance
  equity: number;            // Balance + unrealized PnL
  unrealizedPnL: number;
  realizedPnL: number;
  defaultRiskPercent: number;
  currency: CurrencyCode;
  commissionPerOrder: number; // Flat fee per fill (side)
  slippagePoints: number;     // Simulated slippage in price units on market/stop fills
  fillAssumption: FillAssumption;
}

// ============================================================
// Bar Replay Simulation State
// ============================================================

export type ReplaySpeed = 0.5 | 1 | 2 | 5 | 10;

export const REPLAY_SPEEDS: ReplaySpeed[] = [0.5, 1, 2, 5, 10];

export interface ReplayState {
  /** Whether replay mode is currently active (masking future candles) */
  active: boolean;
  /** Whether auto-play is running */
  isPlaying: boolean;
  /** Current cutoff timestamp (Unix seconds UTC). Candles strictly after this are hidden (plus resampled partial) */
  cursorTime: number | null;
  /** Base-timeframe candle index at the replay cursor */
  cursorIndex: number;
  /** Playback speed in steps per second */
  speed: ReplaySpeed;
  /** Advance by 1 chart timeframe candle or 1 underlying base bar */
  stepMode: 'timeframe' | 'base';
  /** Whether user is currently selecting a cut point with the scissors tool */
  selectingCut: boolean;
}

// ============================================================
// Performance Analytics Metrics
// ============================================================

export interface AnalyticsMetrics {
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  breakevenTrades: number;
  winRate: number;            // 0..100
  profitFactor: number;       // grossProfit / abs(grossLoss) (Infinity when no losses)
  netPnL: number;
  netPnLPercent: number;
  grossProfit: number;
  grossLoss: number;
  avgWin: number;
  avgLoss: number;
  averageRR: number | null;   // Average realized R-multiple across trades with SL
  payoffRatio: number | null; // avgWin / abs(avgLoss)
  maxDrawdownAbs: number;
  maxDrawdownPct: number;
  expectancy: number;         // Expected PnL per trade
  maxConsecutiveWins: number;
  maxConsecutiveLosses: number;
  currentStreak: number;      // +N wins, -N losses
  largestWin: number;
  largestLoss: number;
  totalCommission: number;
}

// ============================================================
// Order Ticket Prefill (from RR Position Box)
// ============================================================

export interface OrderDraft {
  side: OrderSide;
  type: OrderType;
  limitPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  quantity?: number;
  sourceLabel?: string;
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'danger' | 'warning';
}
