import { CurrencyCode, TimezoneMode } from '../types/trading';

export function getCurrencySymbol(currency: CurrencyCode): string {
  return currency === 'INR' ? '₹' : '$';
}

export function formatMoney(
  value: number,
  currency: CurrencyCode,
  options?: { signed?: boolean; decimals?: number }
): string {
  const decimals = options?.decimals ?? 2;
  const abs = Math.abs(value);
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  const formatted = abs.toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const sym = getCurrencySymbol(currency);
  if (value < 0) return `-${sym}${formatted}`;
  if (options?.signed && value > 0) return `+${sym}${formatted}`;
  return `${sym}${formatted}`;
}

export function formatPrice(price: number, precision = 2): string {
  if (!Number.isFinite(price)) return '—';
  return price.toFixed(precision);
}

export function formatSignedPoints(points: number, precision = 2): string {
  if (!Number.isFinite(points)) return '—';
  const prefix = points > 0 ? '+' : '';
  return `${prefix}${points.toFixed(precision)}`;
}

export function formatRatio(rr: number | null | undefined): string {
  if (rr == null || !Number.isFinite(rr)) return '—';
  return `1:${rr.toFixed(2)}`;
}

export function formatPercent(val: number, options?: { signed?: boolean; decimals?: number }): string {
  if (!Number.isFinite(val)) return '—';
  const decimals = options?.decimals ?? 2;
  const prefix = options?.signed && val > 0 ? '+' : '';
  return `${prefix}${val.toFixed(decimals)}%`;
}

export function formatVolume(vol: number): string {
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)}K`;
  return Math.round(vol).toString();
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

/**
 * Format Unix seconds timestamp in UTC or Local browser timezone (e.g., IST).
 */
export function formatTimestamp(
  unixSec: number,
  tz: TimezoneMode,
  mode: 'full' | 'short' | 'axis' | 'timeOnly' | 'dateOnly' = 'full'
): string {
  if (!Number.isFinite(unixSec)) return '';
  const d = new Date(unixSec * 1000);
  const year = tz === 'UTC' ? d.getUTCFullYear() : d.getFullYear();
  const month = tz === 'UTC' ? d.getUTCMonth() : d.getMonth();
  const day = tz === 'UTC' ? d.getUTCDate() : d.getDate();
  const hours = tz === 'UTC' ? d.getUTCHours() : d.getHours();
  const mins = tz === 'UTC' ? d.getUTCMinutes() : d.getMinutes();

  const datePart = `${pad2(day)} ${MONTH_NAMES[month]}`;
  const fullDatePart = `${pad2(day)} ${MONTH_NAMES[month]} '${String(year).slice(-2)}`;
  const timePart = `${pad2(hours)}:${pad2(mins)}`;

  switch (mode) {
    case 'timeOnly':
      return timePart;
    case 'dateOnly':
      return fullDatePart;
    case 'short':
      return `${datePart} ${timePart}`;
    case 'axis':
      return hours === 0 && mins === 0 ? datePart : timePart;
    case 'full':
    default:
      return `${fullDatePart} ${timePart}`;
  }
}

export function getLocalTimezoneLabel(): string {
  const offsetMin = -new Date().getTimezoneOffset();
  if (offsetMin === 330) return 'IST';
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${h}${m > 0 ? `:${pad2(m)}` : ''}`;
}
