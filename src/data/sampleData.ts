import { Candle, ContractType, DatasetMeta } from '../types/trading';

/**
 * Built-in Indian Index & Derivatives Catalog (6.64 months of 1-minute OHLCV bars = 54,375 bars each).
 * Generated deterministically on demand so switching instruments is instant with zero bundle bloat.
 */
export interface DemoInstrumentDef {
  id: string;
  symbol: string;
  name: string;
  group: 'NIFTY' | 'BANKNIFTY' | 'SENSEX';
  exchange: 'NSE' | 'BSE';
  contractType: ContractType;
  lotSize: number;
  seed: number;
  startPrice: number;
  sigma1m: number;
  impulseDriftMin: number;
  impulseDriftSpan: number;
  gapStd: number;
  minPrice: number;
  /** Optional synthetic option parameters (derived directly from parent index movement) */
  underlyingId?: string;
  optionSide?: 'call' | 'put';
  basePremium?: number;
  delta?: number;
  dailyTheta?: number;
}

export const DEMO_INSTRUMENTS: DemoInstrumentDef[] = [
  // --- NIFTY 50 (NSE, Lot 75) ---
  {
    id: 'demo_nifty50_1m_6m',
    symbol: 'NIFTY50',
    name: 'NIFTY 50 Futures (6.6M • 1m)',
    group: 'NIFTY',
    exchange: 'NSE',
    contractType: 'futures',
    lotSize: 75,
    seed: 20261221,
    startPrice: 23150.0,
    sigma1m: 4.9,
    impulseDriftMin: 6.2,
    impulseDriftSpan: 6.5,
    gapStd: 55,
    minPrice: 17500,
  },
  {
    id: 'demo_nifty_ce_1m_6m',
    symbol: 'NIFTY ATM CE',
    name: 'NIFTY Weekly ATM Call (6.6M • 1m)',
    group: 'NIFTY',
    exchange: 'NSE',
    contractType: 'call',
    lotSize: 75,
    seed: 20261221,
    startPrice: 185,
    sigma1m: 4.9,
    impulseDriftMin: 6.2,
    impulseDriftSpan: 6.5,
    gapStd: 55,
    minPrice: 5,
    underlyingId: 'demo_nifty50_1m_6m',
    optionSide: 'call',
    basePremium: 185,
    delta: 0.52,
    dailyTheta: 18,
  },
  {
    id: 'demo_nifty_pe_1m_6m',
    symbol: 'NIFTY ATM PE',
    name: 'NIFTY Weekly ATM Put (6.6M • 1m)',
    group: 'NIFTY',
    exchange: 'NSE',
    contractType: 'put',
    lotSize: 75,
    seed: 20261221,
    startPrice: 178,
    sigma1m: 4.9,
    impulseDriftMin: 6.2,
    impulseDriftSpan: 6.5,
    gapStd: 55,
    minPrice: 5,
    underlyingId: 'demo_nifty50_1m_6m',
    optionSide: 'put',
    basePremium: 178,
    delta: 0.52,
    dailyTheta: 18,
  },

  // --- BANK NIFTY (NSE, Lot 30) ---
  {
    id: 'demo_banknifty_1m_6m',
    symbol: 'BANKNIFTY',
    name: 'BANKNIFTY Futures (6.6M • 1m)',
    group: 'BANKNIFTY',
    exchange: 'NSE',
    contractType: 'futures',
    lotSize: 30,
    seed: 20261987,
    startPrice: 49850.0,
    sigma1m: 14.2,
    impulseDriftMin: 18.0,
    impulseDriftSpan: 17.0,
    gapStd: 145,
    minPrice: 36000,
  },
  {
    id: 'demo_banknifty_ce_1m_6m',
    symbol: 'BNF ATM CE',
    name: 'BANKNIFTY ATM Call (6.6M • 1m)',
    group: 'BANKNIFTY',
    exchange: 'NSE',
    contractType: 'call',
    lotSize: 30,
    seed: 20261987,
    startPrice: 390,
    sigma1m: 14.2,
    impulseDriftMin: 18.0,
    impulseDriftSpan: 17.0,
    gapStd: 145,
    minPrice: 8,
    underlyingId: 'demo_banknifty_1m_6m',
    optionSide: 'call',
    basePremium: 390,
    delta: 0.51,
    dailyTheta: 38,
  },
  {
    id: 'demo_banknifty_pe_1m_6m',
    symbol: 'BNF ATM PE',
    name: 'BANKNIFTY ATM Put (6.6M • 1m)',
    group: 'BANKNIFTY',
    exchange: 'NSE',
    contractType: 'put',
    lotSize: 30,
    seed: 20261987,
    startPrice: 375,
    sigma1m: 14.2,
    impulseDriftMin: 18.0,
    impulseDriftSpan: 17.0,
    gapStd: 145,
    minPrice: 8,
    underlyingId: 'demo_banknifty_1m_6m',
    optionSide: 'put',
    basePremium: 375,
    delta: 0.51,
    dailyTheta: 38,
  },

  // --- BSE SENSEX (BSE, Lot 20) ---
  {
    id: 'demo_sensex_1m_6m',
    symbol: 'SENSEX',
    name: 'BSE SENSEX Futures (6.6M • 1m)',
    group: 'SENSEX',
    exchange: 'BSE',
    contractType: 'futures',
    lotSize: 20,
    seed: 20263344,
    startPrice: 76200.0,
    sigma1m: 17.8,
    impulseDriftMin: 22.0,
    impulseDriftSpan: 22.0,
    gapStd: 185,
    minPrice: 55000,
  },
  {
    id: 'demo_sensex_ce_1m_6m',
    symbol: 'SENSEX ATM CE',
    name: 'SENSEX Weekly ATM Call (6.6M • 1m)',
    group: 'SENSEX',
    exchange: 'BSE',
    contractType: 'call',
    lotSize: 20,
    seed: 20263344,
    startPrice: 460,
    sigma1m: 17.8,
    impulseDriftMin: 22.0,
    impulseDriftSpan: 22.0,
    gapStd: 185,
    minPrice: 10,
    underlyingId: 'demo_sensex_1m_6m',
    optionSide: 'call',
    basePremium: 460,
    delta: 0.50,
    dailyTheta: 45,
  },
  {
    id: 'demo_sensex_pe_1m_6m',
    symbol: 'SENSEX ATM PE',
    name: 'SENSEX Weekly ATM Put (6.6M • 1m)',
    group: 'SENSEX',
    exchange: 'BSE',
    contractType: 'put',
    lotSize: 20,
    seed: 20263344,
    startPrice: 445,
    sigma1m: 17.8,
    impulseDriftMin: 22.0,
    impulseDriftSpan: 22.0,
    gapStd: 185,
    minPrice: 10,
    underlyingId: 'demo_sensex_1m_6m',
    optionSide: 'put',
    basePremium: 445,
    delta: 0.50,
    dailyTheta: 45,
  },
];

export const DEMO_INSTRUMENT_IDS = new Set(DEMO_INSTRUMENTS.map((d) => d.id));

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: () => number): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function roundToTick(price: number, tick = 0.05): number {
  return Math.round(price / tick) * tick;
}

/**
 * Returns the last `count` weekday trading dates (UTC midnight timestamps)
 * ending on the most recent completed weekday on or before today.
 */
function getRecentTradingDays(count: number): number[] {
  const now = new Date();
  const cursor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (now.getUTCHours() < 10) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  const days: number[] = [];
  while (days.length < count) {
    const dow = cursor.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      days.push(cursor.getTime());
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return days.reverse();
}

function generateIndex1mSeries(def: DemoInstrumentDef): Candle[] {
  const rng = createRng(def.seed);
  const tradingDays = getRecentTradingDays(145); // ~6.64 months
  const barsPerDay = 375; // 1m bars from 09:15 to 15:29 IST
  const totalBars = tradingDays.length * barsPerDay;
  const candles: Candle[] = new Array(totalBars);

  // Balanced multi-month swing regimes so indices oscillate realistically over 6.6 months
  const macroRegimes = [
    { trend: 0.045, vol: 1.0 },
    { trend: 0.055, vol: 1.12 },
    { trend: -0.068, vol: 1.28 },
    { trend: -0.015, vol: 0.92 },
    { trend: 0.062, vol: 1.22 },
    { trend: -0.052, vol: 1.15 },
    { trend: 0.042, vol: 1.1 },
  ];

  let price = def.startPrice;
  let outIdx = 0;

  for (let d = 0; d < tradingDays.length; d++) {
    // 09:15 IST = 03:45 UTC
    const dayStartSec = Math.floor(tradingDays[d] / 1000) + (3 * 60 + 45) * 60;
    const regimeIdx = Math.min(
      macroRegimes.length - 1,
      Math.floor((d / tradingDays.length) * macroRegimes.length)
    );
    const regime = macroRegimes[regimeIdx];

    const gapPoints = roundToTick(regime.trend * def.gapStd * 1.1 + gaussian(rng) * def.gapStd * regime.vol);
    price = roundToTick(Math.max(def.minPrice, price + gapPoints));

    const sweepHighFirst = rng() < 0.5;
    const dailyBias = regime.trend * (def.sigma1m / 4.9) + gaussian(rng) * (def.sigma1m * 0.018);
    let impulseRemaining = 0;
    let impulseDrift = 0;
    let sessionAnchor = price;

    for (let m = 0; m < barsPerDay; m++) {
      const timeSec = dayStartSec + m * 60;
      const norm = m / (barsPerDay - 1);

      const uShape =
        m < 45
          ? 1.5 - (m / 45) * 0.5
          : m > 300
            ? 0.95 + ((m - 300) / 75) * 0.58
            : 0.64 + 0.22 * Math.sin(norm * Math.PI * 2);

      const sigma = def.sigma1m * regime.vol * uShape;

      // Occasional 4–9 bar displacement legs (clean OBs & FVGs)
      if (impulseRemaining === 0 && rng() < 0.025) {
        impulseRemaining = 4 + Math.floor(rng() * 6);
        const dirProb = 0.5 + Math.max(-0.32, Math.min(0.32, regime.trend * 1.4));
        const dir = rng() < dirProb ? 1 : -1;
        impulseDrift = dir * (def.impulseDriftMin + rng() * def.impulseDriftSpan) * regime.vol;
      }

      // Opening liquidity sweep fake-out
      let sweepDrift = 0;
      if (m >= 4 && m <= 14) {
        sweepDrift = (sweepHighFirst ? 1 : -1) * def.sigma1m * 0.72 * regime.vol;
      } else if (m >= 15 && m <= 27) {
        sweepDrift = (sweepHighFirst ? -1 : 1) * def.sigma1m * 0.85 * regime.vol;
      }

      const pullToMean = m >= 115 && m <= 245 ? (sessionAnchor - price) * 0.012 : 0;

      const open = price;
      let move = dailyBias + pullToMean + sweepDrift + gaussian(rng) * sigma;
      if (impulseRemaining > 0) {
        move = impulseDrift + gaussian(rng) * (sigma * 0.52);
        impulseRemaining -= 1;
      }

      const close = roundToTick(Math.max(def.minPrice, open + move));
      const wickA = Math.abs(gaussian(rng)) * sigma * (impulseRemaining > 0 ? 0.32 : 0.72);
      const wickB = Math.abs(gaussian(rng)) * sigma * (impulseRemaining > 0 ? 0.32 : 0.72);
      const high = roundToTick(Math.max(open, close) + wickA);
      const low = roundToTick(Math.min(open, close) - wickB);

      const range = Math.max(0.5, high - low);
      const volMult = (impulseRemaining > 0 ? 1.85 : 1.0) * uShape;
      const volume = Math.round((850 + range * (def.sigma1m > 10 ? 48 : 135)) * volMult * (0.7 + rng() * 0.65));

      candles[outIdx++] = { time: timeSec, open, high, low, close, volume };
      price = close;

      if (m < 115 || m > 245) {
        sessionAnchor = sessionAnchor * 0.96 + close * 0.04;
      }
    }
  }

  return candles;
}

/**
 * Derives realistic weekly ATM Option premium candles (CE or PE) from the underlying
 * 1m index series using dynamic delta + gamma expansion + intraday theta decay + weekly roll.
 */
function deriveOptionSeries(def: DemoInstrumentDef, underlying: Candle[]): Candle[] {
  const isCall = def.optionSide === 'call';
  const sign = isCall ? 1 : -1;
  const basePrem = def.basePremium ?? 200;
  const baseDelta = def.delta ?? 0.51;
  const dailyTheta = def.dailyTheta ?? 20;
  const rng = createRng(def.seed + (isCall ? 101 : 202));

  const out: Candle[] = new Array(underlying.length);
  const barsPerDay = 375;
  let prem = basePrem;
  let lastDayIndex = -1;

  for (let i = 0; i < underlying.length; i++) {
    const u = underlying[i];
    const dayIndex = Math.floor(i / barsPerDay);
    const barInDay = i % barsPerDay;

    // Weekly expiry roll every 5 trading sessions back toward ATM premium
    if (dayIndex !== lastDayIndex) {
      lastDayIndex = dayIndex;
      if (dayIndex % 5 === 0 || prem < basePrem * 0.22 || prem > basePrem * 2.9) {
        prem = roundToTick(basePrem * (0.88 + rng() * 0.24));
      } else {
        prem = roundToTick(Math.max(def.minPrice, prem - dailyTheta * 0.28));
      }
    }

    const uDeltaOpenClose = u.close - u.open;
    const uHighMove = sign > 0 ? u.high - u.open : u.open - u.low;
    const uLowMove = sign > 0 ? u.low - u.open : u.open - u.high;

    // Slightly higher gamma on sharper moves + gentle intraday theta bleed
    const effectiveDelta = baseDelta * (0.75 + Math.min(0.65, prem / (basePrem * 2.2)));
    const thetaPerBar = (dailyTheta * 0.72) / barsPerDay;
    const ivJitter = gaussian(rng) * (basePrem * 0.0022);

    const open = prem;
    const close = roundToTick(
      Math.max(def.minPrice, open + sign * uDeltaOpenClose * effectiveDelta - thetaPerBar + ivJitter)
    );
    const rawHigh = open + uHighMove * effectiveDelta * 1.06 + Math.abs(ivJitter);
    const rawLow = open + uLowMove * effectiveDelta * 0.94 - Math.abs(ivJitter);

    const high = roundToTick(Math.max(open, close, Math.max(def.minPrice, rawHigh)));
    const low = roundToTick(Math.max(def.minPrice, Math.min(open, close, rawLow)));

    // Option volume surges on sharp premium breakouts and expiry afternoons
    const expiryBoost = dayIndex % 5 === 4 && barInDay > 210 ? 1.7 : 1.0;
    const volume = Math.round(u.volume * (1.2 + Math.abs(uDeltaOpenClose) / Math.max(1, def.sigma1m) * 0.45) * expiryBoost);

    out[i] = { time: u.time, open, high, low, close, volume };
    prem = close;
  }

  return out;
}

// Lightweight in-memory cache so switching between NIFTY/BANKNIFTY/SENSEX & their options is instant
const seriesCache = new Map<string, Candle[]>();

export function generateDemoDataset(instrumentId: string): { meta: DatasetMeta; candles: Candle[] } {
  const def = DEMO_INSTRUMENTS.find((d) => d.id === instrumentId) ?? DEMO_INSTRUMENTS[0];

  let candles = seriesCache.get(def.id);
  if (!candles) {
    if (def.underlyingId) {
      const parentDef = DEMO_INSTRUMENTS.find((d) => d.id === def.underlyingId)!;
      let parentCandles = seriesCache.get(parentDef.id);
      if (!parentCandles) {
        parentCandles = generateIndex1mSeries(parentDef);
        seriesCache.set(parentDef.id, parentCandles);
      }
      candles = deriveOptionSeries(def, parentCandles);
    } else {
      candles = generateIndex1mSeries(def);
    }
    seriesCache.set(def.id, candles);
  }

  const meta: DatasetMeta = {
    id: def.id,
    name: def.name,
    symbol: def.symbol,
    source: 'demo',
    baseTimeframe: '1m',
    barCount: candles.length,
    startTime: candles[0].time,
    endTime: candles[candles.length - 1].time,
    tickSize: 0.05,
    pricePrecision: 2,
    currency: 'INR',
    lotSize: def.lotSize,
    contractType: def.contractType,
    exchange: def.exchange,
  };

  return { meta, candles };
}

export function generateSampleNiftyDataset(): { meta: DatasetMeta; candles: Candle[] } {
  return generateDemoDataset('demo_nifty50_1m_6m');
}
