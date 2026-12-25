import Papa from 'papaparse';
import { Candle, CsvColumnMapping, Timeframe } from '../types/trading';

export interface ParsedCsvPreview {
  headers: string[];
  rows: Record<string, string>[];
  totalRows: number;
  suggestedMapping: CsvColumnMapping;
}

const MATCHERS = {
  date: [/^(date\/time|datetime|timestamp|time|ts|unix|epoch|date)$/i, /date.*time/i, /time/i, /date/i],
  timeOnly: [/^time$/i, /bar.*time/i],
  open: [/^open$/i, /^o$/i, /\bopen\b/i],
  high: [/^high$/i, /^h$/i, /\bhigh\b/i],
  low: [/^low$/i, /^l$/i, /\blow\b/i],
  close: [/^close$/i, /^c$/i, /^ltp$/i, /^last$/i, /\bclose\b/i],
  volume: [/^volume$/i, /^vol$/i, /^v$/i, /\bvol/i, /qty/i],
};

function findHeader(headers: string[], patterns: RegExp[], exclude?: string[]): string {
  const excluded = new Set(exclude ?? []);
  for (const pat of patterns) {
    const found = headers.find((h) => !excluded.has(h) && pat.test(h.trim()));
    if (found) return found;
  }
  return '';
}

export function autoDetectCsvMapping(headers: string[]): CsvColumnMapping {
  const lower = headers.map((h) => h.trim().toLowerCase());
  const dateIdx = lower.findIndex((h) => h === 'date');
  const timeIdx = lower.findIndex((h) => h === 'time');

  let timeColumn = '';
  let separateTimeColumn: string | undefined;

  if (dateIdx !== -1 && timeIdx !== -1) {
    timeColumn = headers[dateIdx];
    separateTimeColumn = headers[timeIdx];
  } else {
    timeColumn = findHeader(headers, MATCHERS.date) || headers[0] || '';
  }

  return {
    timeColumn,
    separateTimeColumn,
    openColumn: findHeader(headers, MATCHERS.open),
    highColumn: findHeader(headers, MATCHERS.high),
    lowColumn: findHeader(headers, MATCHERS.low),
    closeColumn: findHeader(headers, MATCHERS.close),
    volumeColumn: findHeader(headers, MATCHERS.volume) || undefined,
    naiveTimezone: 'IST',
  };
}

/**
 * Preview CSV headers and first rows for flexible column mapping modal.
 */
export function previewCsvFile(file: File): Promise<ParsedCsvPreview> {
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      dynamicTyping: false,
      preview: 50,
      complete: (results) => {
        const headers = results.meta.fields?.filter((f) => f && f.trim().length > 0) ?? [];
        if (headers.length < 4) {
          reject(new Error('CSV must contain at least Date/Time, Open, High, Low, and Close columns.'));
          return;
        }
        resolve({
          headers,
          rows: results.data.slice(0, 6),
          totalRows: results.data.length,
          suggestedMapping: autoDetectCsvMapping(headers),
        });
      },
      error: (err) => reject(new Error(err.message)),
    });
  });
}

function tzOffsetSeconds(mode: 'UTC' | 'IST' | 'LOCAL'): number {
  if (mode === 'UTC') return 0;
  if (mode === 'IST') return 5.5 * 3600;
  // JS getTimezoneOffset() returns (UTC - local) in minutes
  return -new Date().getTimezoneOffset() * 60;
}

/**
 * Robust timestamp parser supporting:
 * - Unix seconds (10 digits) and milliseconds (13 digits)
 * - ISO-8601 strings with Z or explicit ±HH:MM offset
 * - YYYY-MM-DD HH:mm(:ss) and YYYY/MM/DD HH:mm(:ss)
 * - DD-MM-YYYY HH:mm(:ss) and DD/MM/YYYY HH:mm(:ss)
 * - Separate date + time strings
 */
export function parseFlexibleTimestamp(
  rawDate: string,
  rawTime: string | undefined,
  naiveTz: 'UTC' | 'IST' | 'LOCAL',
  dateOrder: 'DMY' | 'MDY' = 'DMY'
): number | null {
  const cleanedDate = (rawDate ?? '').trim();
  if (!cleanedDate) return null;

  const combined = rawTime?.trim() ? `${cleanedDate} ${rawTime.trim()}` : cleanedDate;

  // 1. Pure numeric Unix epoch (seconds or milliseconds)
  if (/^-?\d+(\.\d+)?$/.test(combined)) {
    const num = Number(combined);
    if (!Number.isFinite(num) || num <= 0) return null;
    // > 1e11 indicates milliseconds (or microseconds if > 1e14)
    if (num > 1e14) return Math.floor(num / 1e6);
    if (num > 1e11) return Math.floor(num / 1000);
    return Math.floor(num);
  }

  // 2. Has explicit timezone designator (Z or ±HH:MM / ±HHMM at end)
  const hasExplicitTz = /Z$/i.test(combined) || /[+-]\d{2}:?\d{2}$/.test(combined);
  if (hasExplicitTz) {
    const ms = Date.parse(combined.replace(' ', 'T'));
    if (Number.isFinite(ms)) return Math.floor(ms / 1000);
  }

  // 3. Explicit YYYY[-/.]MM[-/.]DD [T ]HH:mm(:ss)?
  let match = combined.match(
    /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (match) {
    const [, y, m, d, hh = '0', mm = '0', ss = '0'] = match;
    const utcMs = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss));
    if (Number.isFinite(utcMs)) return Math.floor(utcMs / 1000) - tzOffsetSeconds(naiveTz);
  }

  // 4. DD[-/.]MM[-/.]YYYY or MM[-/.]DD[-/.]YYYY (file-wide dateOrder prevents mid-file scrambling)
  match = combined.match(
    /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (match) {
    const [, p1, p2, y, hh = '0', mm = '0', ss = '0'] = match;
    const a = Number(p1);
    const b = Number(p2);
    const day = dateOrder === 'MDY' ? b : a;
    const month = dateOrder === 'MDY' ? a : b;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const utcMs = Date.UTC(Number(y), month - 1, day, Number(hh), Number(mm), Number(ss));
    if (Number.isFinite(utcMs)) return Math.floor(utcMs / 1000) - tzOffsetSeconds(naiveTz);
  }

  // 5. Fallback Date.parse: avoid double-shifting by treating naive strings as UTC first
  const fallbackUtc = Date.parse(`${combined} UTC`);
  if (Number.isFinite(fallbackUtc)) {
    return Math.floor(fallbackUtc / 1000) - tzOffsetSeconds(naiveTz);
  }
  const fallbackLocal = Date.parse(combined);
  if (Number.isFinite(fallbackLocal)) {
    return Math.floor(fallbackLocal / 1000);
  }

  return null;
}

/** Detect whether slash/dash dates across a file use DMY (NSE default) or MDY. */
export function detectDateOrder(
  rows: Record<string, string>[],
  timeColumn: string
): 'DMY' | 'MDY' {
  for (const row of rows.slice(0, 500)) {
    const raw = (row[timeColumn] ?? '').trim();
    const m = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{4}/);
    if (!m) continue;
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (b > 12 && a <= 12) return 'MDY';
    if (a > 12 && b <= 12) return 'DMY';
  }
  return 'DMY';
}

function parseNumber(val: string | undefined): number {
  if (val == null) return NaN;
  const cleaned = String(val).replace(/,/g, '').trim();
  if (!cleaned) return NaN;
  return Number(cleaned);
}

/**
 * Infer base timeframe from the median positive gap between consecutive candles.
 */
export function inferBaseTimeframe(candles: Candle[]): Timeframe {
  if (candles.length < 2) return '1m';
  const deltas: number[] = [];
  const sampleLimit = Math.min(candles.length - 1, 200);
  for (let i = 0; i < sampleLimit; i++) {
    const diff = candles[i + 1].time - candles[i].time;
    if (diff > 0) deltas.push(diff);
  }
  if (deltas.length === 0) return '1m';
  deltas.sort((a, b) => a - b);
  const median = deltas[Math.floor(deltas.length * 0.25)];

  if (median <= 90) return '1m';
  if (median <= 450) return '5m';
  if (median <= 1200) return '15m';
  if (median <= 2100) return '30m';
  if (median <= 3000) return '45m';
  if (median <= 5400) return '1H';
  if (median <= 21600) return '4H';
  return '1D';
}

export function inferPricePrecision(candles: Candle[]): { precision: number; tickSize: number } {
  let maxDecimals = 2;
  const limit = Math.min(candles.length, 150);
  for (let i = 0; i < limit; i++) {
    const str = String(candles[i].close);
    const dot = str.indexOf('.');
    if (dot !== -1) {
      maxDecimals = Math.max(maxDecimals, Math.min(5, str.length - dot - 1));
    }
  }
  return {
    precision: maxDecimals,
    tickSize: Number((10 ** -maxDecimals).toFixed(maxDecimals)),
  };
}

export interface CsvParseResult {
  candles: Candle[];
  baseTimeframe: Timeframe;
  precision: number;
  tickSize: number;
  skippedRows: number;
}

/**
 * Full CSV parse with user-selected column mapping.
 */
export function parseCsvWithMapping(file: File, mapping: CsvColumnMapping): Promise<CsvParseResult> {
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      dynamicTyping: false,
      complete: (results) => {
        const byTime = new Map<number, Candle>();
        const dateOrder = detectDateOrder(results.data, mapping.timeColumn);
        let skippedRows = 0;

        for (const row of results.data) {
          const t = parseFlexibleTimestamp(
            row[mapping.timeColumn],
            mapping.separateTimeColumn ? row[mapping.separateTimeColumn] : undefined,
            mapping.naiveTimezone,
            dateOrder
          );
          const open = parseNumber(row[mapping.openColumn]);
          const high = parseNumber(row[mapping.highColumn]);
          const low = parseNumber(row[mapping.lowColumn]);
          const close = parseNumber(row[mapping.closeColumn]);
          const volume = mapping.volumeColumn ? parseNumber(row[mapping.volumeColumn]) : 0;

          if (
            t === null ||
            !Number.isFinite(open) ||
            !Number.isFinite(high) ||
            !Number.isFinite(low) ||
            !Number.isFinite(close)
          ) {
            skippedRows += 1;
            continue;
          }

          byTime.set(t, {
            time: t,
            open,
            high: Math.max(high, open, close),
            low: Math.min(low, open, close),
            close,
            volume: Number.isFinite(volume) && volume >= 0 ? volume : 0,
          });
        }

        const candles = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
        if (candles.length < 2) {
          reject(
            new Error(
              'Could not parse valid OHLC rows. Check your column mapping and timestamp timezone setting.'
            )
          );
          return;
        }

        const baseTimeframe = inferBaseTimeframe(candles);
        const { precision, tickSize } = inferPricePrecision(candles);

        resolve({ candles, baseTimeframe, precision, tickSize, skippedRows });
      },
      error: (err) => reject(new Error(err.message)),
    });
  });
}
