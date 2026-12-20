import type { OhlcvPoint } from '../types/market';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?(?:[+-]\d{2}:\d{2}|Z)?)?$/;

export interface SanitizeOhlcvOptions {
  /** Keep full ISO timestamps for intraday bars instead of truncating to YYYY-MM-DD. */
  intraday?: boolean;
  /** Filter isolated corrupted/split-unadjusted price spikes. Defaults to true. */
  filterOutliers?: boolean;
}

function toFinitePositive(raw: unknown): number | null {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function getMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function parseSortKey(dateStr: string, intraday: boolean): number {
  if (intraday || dateStr.includes('T')) {
    const ms = Date.parse(dateStr);
    if (Number.isFinite(ms)) return ms;
  }
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  return Date.UTC(y || 1970, (m || 1) - 1, d || 1);
}

/**
 * Validates, repairs wick bounds, deduplicates, sorts ascending, and removes
 * corrupted zero/NaN/split-unadjusted outlier candles without fabricating prices.
 */
export function sanitizeOhlcvBars(
  rawBars: Partial<OhlcvPoint>[] | undefined | null,
  options: SanitizeOhlcvOptions = {}
): OhlcvPoint[] {
  if (!Array.isArray(rawBars) || rawBars.length === 0) return [];

  const intraday = Boolean(options.intraday);
  const filterOutliers = options.filterOutliers !== false;

  const byKey = new Map<string, OhlcvPoint>();
  for (const pt of rawBars) {
    if (!pt || typeof pt !== 'object') continue;
    const rawDate = String(pt.date || '').trim();
    if (!ISO_DATE_RE.test(rawDate)) continue;

    const close = toFinitePositive(pt.close);
    const open = toFinitePositive(pt.open);
    const high = toFinitePositive(pt.high);
    const low = toFinitePositive(pt.low);

    // Strictly reject bars with missing, zero, negative, or non-finite OHLC values.
    // Never default open to previous close, which can invert candle colors.
    if (close === null || open === null || high === null || low === null) {
      continue;
    }

    const safeHigh = Math.max(high, open, close);
    const safeLow = Math.min(low, open, close);
    const rawVol = Number(pt.volume ?? 0);
    const safeVol = Number.isFinite(rawVol) && rawVol > 0 ? Math.round(rawVol) : 0;

    // Normalize date key: keep full timestamp for intraday bars, YYYY-MM-DD for daily bars.
    const key = intraday ? rawDate : rawDate.slice(0, 10);

    byKey.set(key, {
      date: key,
      open: Number(open.toFixed(2)),
      high: Number(safeHigh.toFixed(2)),
      low: Number(safeLow.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: safeVol,
    });
  }

  const sorted = Array.from(byKey.values()).sort(
    (a, b) => parseSortKey(a.date, intraday) - parseSortKey(b.date, intraday)
  );

  if (!filterOutliers || sorted.length < 7) {
    return sorted;
  }

  // Conservative outlier filter: catches corrupted decimal/tick spikes (e.g., >3x intraday range
  // or isolated >2.5x jumps) while keeping legitimate DSE/CSE moves intact.
  const filtered: OhlcvPoint[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const bar = sorted[i];

    // 1. Impossible single-session range (>200% intraday span between low and high)
    if (bar.low > 0 && bar.high / bar.low > 3.0) {
      continue;
    }

    // Gather neighboring closes (excluding current bar) for local median reference
    const neighborCloses: number[] = [];
    for (let j = Math.max(0, i - 4); j <= Math.min(sorted.length - 1, i + 4); j++) {
      if (j !== i) neighborCloses.push(sorted[j].close);
    }
    const localMed = getMedian(neighborCloses);

    if (localMed > 0) {
      // 2. Corrupted upper/lower wick-only spike
      if (bar.high > localMed * 2.2 && bar.close < localMed * 1.4) {
        continue;
      }
      if (bar.low < localMed * 0.45 && bar.close > localMed * 0.7) {
        continue;
      }

      // 3. Isolated single-bar close glitch where immediate neighbors agree closely
      if (i > 0 && i < sorted.length - 1) {
        const prevC = sorted[i - 1].close;
        const nextC = sorted[i + 1].close;
        const pairRatio = Math.max(prevC, nextC) / Math.max(Math.min(prevC, nextC), 1e-6);
        if (pairRatio <= 1.35) {
          const pairMed = (prevC + nextC) / 2;
          if (bar.close > pairMed * 2.5 || bar.close < pairMed * 0.4) {
            continue;
          }
        }
      }
    }

    filtered.push(bar);
  }

  return filtered.length > 0 ? filtered : sorted;
}
