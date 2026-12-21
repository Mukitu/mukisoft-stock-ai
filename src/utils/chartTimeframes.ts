import type { OhlcvPoint, TerminalTimeframe } from '../types/market';
import { sanitizeOhlcvBars } from './ohlcvValidator';

/**
 * Aggregates daily DSE/CSE OHLCV bars into proper weekly candlesticks.
 * Bangladesh trading weeks run Sunday through Thursday (dayOfWeek 0..4),
 * so subtracting `getUTCDay()` groups every Sunday-Thursday session into the same week.
 */
export function aggregateWeeklyOhlcv(dailyBars: OhlcvPoint[]): OhlcvPoint[] {
  const sorted = sanitizeOhlcvBars(dailyBars, { intraday: false, filterOutliers: true });
  if (sorted.length === 0) return [];

  const buckets = new Map<string, OhlcvPoint[]>();
  for (const bar of sorted) {
    const [y, m, d] = bar.date.split('-').map(Number);
    const utcDate = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
    const weekStart = new Date(utcDate.getTime() - utcDate.getUTCDay() * 86_400_000);
    const weekKey = weekStart.toISOString().slice(0, 10);
    const group = buckets.get(weekKey);
    if (group) {
      group.push(bar);
    } else {
      buckets.set(weekKey, [bar]);
    }
  }

  const weekly: OhlcvPoint[] = [];
  for (const group of buckets.values()) {
    const first = group[0];
    const last = group[group.length - 1];
    let high = first.high;
    let low = first.low;
    let volume = 0;
    for (const item of group) {
      if (item.high > high) high = item.high;
      if (item.low < low) low = item.low;
      volume += Math.max(0, Number(item.volume || 0));
    }
    const open = first.open;
    const close = last.close;
    weekly.push({
      // Match TradingView weekly bar timestamp convention: first trading day (Sunday/start of DSE week)
      date: first.date,
      open: Number(open.toFixed(2)),
      high: Number(Math.max(high, open, close).toFixed(2)),
      low: Number(Math.min(low, open, close).toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: Math.round(volume),
    });
  }

  return sanitizeOhlcvBars(weekly, { intraday: false, filterOutliers: false });
}

/**
 * Returns ONLY real, validated 1-minute intraday ticks recorded from live DSE/CSE updates
 * for the active/latest session date. Never injects synthetic or random mock candles.
 */
export function buildIntraday1mOhlcv(
  dailyBars: OhlcvPoint[],
  liveTicks?: OhlcvPoint[]
): OhlcvPoint[] {
  const validLiveTicks = sanitizeOhlcvBars(liveTicks, { intraday: true, filterOutliers: true });
  if (validLiveTicks.length === 0) return [];

  const sortedDaily = sanitizeOhlcvBars(dailyBars, { intraday: false, filterOutliers: true });
  const latestDailyDate = sortedDaily.length > 0 ? sortedDaily[sortedDaily.length - 1].date : '';
  const sameDayTicks = latestDailyDate
    ? validLiveTicks.filter((t) => t.date.startsWith(latestDailyDate))
    : [];

  if (sameDayTicks.length > 0) {
    return sameDayTicks;
  }

  // Otherwise show the latest session date that has real recorded ticks
  const newestTickDate = validLiveTicks[validLiveTicks.length - 1].date.slice(0, 10);
  return validLiveTicks.filter((t) => t.date.startsWith(newestTickDate));
}

/**
 * Returns the validated OHLCV series transformed for the selected terminal timeframe ('1m' | '1D' | '1W').
 * Strictly uses real exchange data — never injects fabricated/random candles.
 */
export function buildTimeframeOhlcv(
  dailyBars: OhlcvPoint[],
  timeframe: TerminalTimeframe,
  _symbol?: string,
  _currentPrice?: number,
  liveTicks?: OhlcvPoint[]
): OhlcvPoint[] {
  if (!dailyBars || dailyBars.length === 0) {
    return timeframe === '1m' ? buildIntraday1mOhlcv([], liveTicks) : [];
  }
  if (timeframe === '1W') {
    return aggregateWeeklyOhlcv(dailyBars);
  }
  if (timeframe === '1m') {
    return buildIntraday1mOhlcv(dailyBars, liveTicks);
  }
  return sanitizeOhlcvBars(dailyBars, { intraday: false, filterOutliers: true });
}
