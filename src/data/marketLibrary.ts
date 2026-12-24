import { Candle, DatasetMeta, Timeframe } from '../types/trading';

/** Real index history packed by scripts/build_market_data.py into public/data. */
export interface LibraryInstrument {
  id: string;
  slug: string;
  symbol: string;
  timeframes: Partial<Record<Timeframe, { bars: number; from: string; to: string }>>;
}

const DATA_URL = `${import.meta.env.BASE_URL}data/`;
/** Lot sizes for indices with listed derivatives; all others trade as 1 unit per lot. */
const LOT_SIZES: Record<string, number> = { 'NIFTY 50': 65, 'NIFTY BANK': 30, 'NIFTY FIN SERVICE': 60 };

let manifestPromise: Promise<LibraryInstrument[]> | null = null;
const pending = new Map<string, Promise<Candle[]>>();
const loaded = new Map<string, Candle[]>();

export function loadManifest(): Promise<LibraryInstrument[]> {
  manifestPromise ??= fetch(`${DATA_URL}manifest.json`)
    .then((r) => {
      if (!r.ok) throw new Error(`Data manifest HTTP ${r.status}`);
      return r.json() as Promise<LibraryInstrument[]>;
    })
    .catch((e) => {
      manifestPromise = null;
      throw e;
    });
  return manifestPromise;
}

/** Already-downloaded native bars, or undefined. */
export function cachedLibraryBars(id: string, tf: Timeframe): Candle[] | undefined {
  return loaded.get(`${id}/${tf}`);
}

async function fetchBars(slug: string, tf: Timeframe): Promise<Candle[]> {
  const res = await fetch(`${DATA_URL}${slug}/${tf}.pab`);
  if (!res.ok || !res.body) throw new Error(`${slug} ${tf}: HTTP ${res.status}`);
  const buf = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(buf).getInt32(0, true);
  const a = new Int32Array(buf, 4);
  const out: Candle[] = new Array(n);
  let minute = 0;
  let prevClose = 0;
  for (let i = 0; i < n; i++) {
    minute += a[i];
    const open = prevClose + a[n + i];
    const close = open + a[4 * n + i];
    out[i] = {
      time: minute * 60,
      open: open / 100,
      high: (open + a[2 * n + i]) / 100,
      low: (open - a[3 * n + i]) / 100,
      close: close / 100,
      volume: 0,
    };
    prevClose = close;
  }
  return out;
}

export function loadLibraryBars(id: string, tf: Timeframe): Promise<Candle[]> {
  const key = `${id}/${tf}`;
  let p = pending.get(key);
  if (!p) {
    p = loadManifest()
      .then((list) => {
        const inst = list.find((i) => i.id === id);
        if (!inst) throw new Error(`Unknown instrument ${id}`);
        return fetchBars(inst.slug, tf);
      })
      .then((bars) => {
        loaded.set(key, bars);
        return bars;
      })
      .catch((e) => {
        pending.delete(key);
        throw e;
      });
    pending.set(key, p);
  }
  return p;
}

/** Free other instruments' bars (a full 1m history is over a million candles). */
export function releaseOtherInstruments(id: string): void {
  for (const map of [pending, loaded]) {
    for (const key of map.keys()) {
      if (!key.startsWith(`${id}/`)) map.delete(key);
    }
  }
}

/** 4H has no source file; it is always resampled from 1m. */
export function hasNativeFile(tf: Timeframe): boolean {
  return tf !== '4H';
}

export function libraryMeta(inst: LibraryInstrument, base: Candle[]): DatasetMeta {
  return {
    id: inst.id,
    name: inst.symbol,
    symbol: inst.symbol,
    source: 'library',
    baseTimeframe: '1m',
    barCount: base.length,
    startTime: base[0].time,
    endTime: base[base.length - 1].time,
    tickSize: 0.05,
    pricePrecision: 2,
    currency: 'INR',
    lotSize: LOT_SIZES[inst.symbol] ?? 1,
    contractType: 'spot',
    exchange: 'NSE',
  };
}
