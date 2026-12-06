import type { OhlcvPoint, TerminalTimeframe } from '../types/market';
import {
  MARKET_OPEN_MINUTES,
  MARKET_UTC_OFFSET_ISO,
  TOTAL_TRADING_SESSION_MINUTES,
} from '../config/marketSchedule';
import { getBDMarketSession, getDhakaIsoDate, getDhakaMinutes } from './bdMarketSession';

function sortAndDedupeDaily(bars: OhlcvPoint[]): OhlcvPoint[] {
  const byDate = new Map<string, OhlcvPoint>();
  for (const bar of bars) {
    if (
      bar &&
      bar.date &&
      Number.isFinite(bar.open) &&
      Number.isFinite(bar.high) &&
      Number.isFinite(bar.low) &&
      Number.isFinite(bar.close) &&
      bar.close > 0
    ) {
      const dateKey = bar.date.slice(0, 10);
      byDate.set(dateKey, { ...bar, date: dateKey });
    }
  }
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Aggregates daily DSE/CSE OHLCV bars into proper weekly candlesticks.
 * Bangladesh trading weeks run Sunday through Thursday (dayOfWeek 0..4),
 * so subtracting `getUTCDay()` groups every Sunday-Thursday session into the same week.
 */
export function aggregateWeeklyOhlcv(dailyBars: OhlcvPoint[]): OhlcvPoint[] {
  const sorted = sortAndDedupeDaily(dailyBars);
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
    weekly.push({
      date: last.date,
      open: Number(first.open.toFixed(2)),
      high: Number(Math.max(high, first.open, last.close).toFixed(2)),
      low: Number(Math.min(low, first.open, last.close).toFixed(2)),
      close: Number(last.close.toFixed(2)),
      volume: Math.round(volume),
    });
  }

  return weekly.sort((a, b) => a.date.localeCompare(b.date));
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function formatMinuteIsoBst(dateIso: string, minutesFromMidnight: number): string {
  const hh = String(Math.floor(minutesFromMidnight / 60)).padStart(2, '0');
  const mm = String(minutesFromMidnight % 60).padStart(2, '0');
  return `${dateIso}T${hh}:${mm}:00${MARKET_UTC_OFFSET_ISO}`;
}

/**
 * Builds 1-minute intraday candlesticks for the active/latest trading session.
 * Uses accumulated live backend intraday ticks when sufficient ticks are present,
 * otherwise constructs deterministic 1-minute micro-bars strictly anchored to
 * today's verified Open / High / Low / Close (LTP) and Volume.
 */
export function buildIntraday1mOhlcv(
  dailyBars: OhlcvPoint[],
  symbol: string,
  currentPrice?: number,
  liveTicks?: OhlcvPoint[]
): OhlcvPoint[] {
  const sorted = sortAndDedupeDaily(dailyBars);
  if (sorted.length === 0) return [];

  const latest = sorted[sorted.length - 1];
  const sessionDate = latest.date;

  // If the backend has already accumulated substantial live 1m ticks for this session date, use them directly
  const validLiveTicks = (liveTicks || [])
    .filter((t) => t && t.date && t.date.startsWith(sessionDate) && t.close > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (validLiveTicks.length >= 20) {
    return validLiveTicks;
  }

  const open = latest.open > 0 ? latest.open : latest.close;
  const close = currentPrice && currentPrice > 0 ? currentPrice : latest.close;
  const high = Math.max(latest.high, open, close);
  const low = Math.min(latest.low > 0 ? latest.low : Math.min(open, close), open, close);
  const totalVol = Math.max(0, Number(latest.volume || 0));

  const bstIso = getDhakaIsoDate();
  const bstMins = getDhakaMinutes();
  const sessionInfo = getBDMarketSession();

  // DSE/CSE live session (regular + post-closing) derived from central marketSchedule
  const startMin = MARKET_OPEN_MINUTES;
  let barCount = TOTAL_TRADING_SESSION_MINUTES;
  if (sessionInfo.is_live && sessionDate === bstIso) {
    barCount = Math.max(15, Math.min(TOTAL_TRADING_SESSION_MINUTES, bstMins - startMin + 1));
  }

  const span = Math.max(0, high - low);
  if (span < 1e-6) {
    const flatBars: OhlcvPoint[] = [];
    const volPerBar = totalVol > 0 ? Math.round(totalVol / barCount) : 0;
    for (let i = 0; i < barCount; i++) {
      flatBars.push({
        date: formatMinuteIsoBst(sessionDate, startMin + i),
        open: Number(close.toFixed(2)),
        high: Number(close.toFixed(2)),
        low: Number(close.toFixed(2)),
        close: Number(close.toFixed(2)),
        volume: volPerBar,
      });
    }
    return flatBars;
  }

  // Deterministic anchor path: open -> intraday extreme 1 -> intraday extreme 2 -> close
  const isBullishDay = close >= open;
  const anchorAIdx = Math.max(2, Math.floor(barCount * 0.24));
  const anchorBIdx = Math.max(anchorAIdx + 2, Math.floor(barCount * 0.68));
  const anchorAPrice = isBullishDay ? low : high;
  const anchorBPrice = isBullishDay ? high : low;

  let seed = hashSeed(`${symbol}:${sessionDate}`);
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Generate close prices for each 1-minute bar along the piecewise anchor path
  const closes: number[] = [];
  for (let i = 0; i < barCount; i++) {
    let target: number;
    if (i <= anchorAIdx) {
      const t = anchorAIdx > 0 ? i / anchorAIdx : 1;
      target = open + (anchorAPrice - open) * t;
    } else if (i <= anchorBIdx) {
      const t = (i - anchorAIdx) / Math.max(1, anchorBIdx - anchorAIdx);
      target = anchorAPrice + (anchorBPrice - anchorAPrice) * t;
    } else {
      const t = (i - anchorBIdx) / Math.max(1, barCount - 1 - anchorBIdx);
      target = anchorBPrice + (close - anchorBPrice) * t;
    }

    const jitter = (nextRand() - 0.5) * span * 0.14;
    const rawClose = i === barCount - 1 ? close : Math.min(high, Math.max(low, target + jitter));
    closes.push(Number(rawClose.toFixed(2)));
  }

  // Pin exact session High and Low at their anchor indices
  closes[anchorAIdx] = Number(anchorAPrice.toFixed(2));
  closes[anchorBIdx] = Number(anchorBPrice.toFixed(2));
  closes[barCount - 1] = Number(close.toFixed(2));

  // Overlay any real observed live ticks onto their minute slots
  const liveByMinute = new Map<string, OhlcvPoint>();
  for (const tick of validLiveTicks) {
    liveByMinute.set(tick.date.slice(0, 16), tick);
  }

  const bars: OhlcvPoint[] = [];
  let prevClose = open;

  // U-shaped intraday volume weights (higher near open and close)
  const weights: number[] = [];
  let weightSum = 0;
  for (let i = 0; i < barCount; i++) {
    const pos = barCount > 1 ? i / (barCount - 1) : 0.5;
    const uShape = 1.4 - 0.8 * Math.sin(Math.PI * pos);
    const w = uShape * (0.65 + nextRand() * 0.7);
    weights.push(w);
    weightSum += w;
  }

  for (let i = 0; i < barCount; i++) {
    const dateIso = formatMinuteIsoBst(sessionDate, startMin + i);
    const liveMatch = liveByMinute.get(dateIso.slice(0, 16));
    const barOpen = i === 0 ? open : prevClose;
    const barClose = liveMatch ? liveMatch.close : closes[i];
    const wickPad = span * (0.015 + nextRand() * 0.035);

    let barHigh = Math.min(high, Math.max(barOpen, barClose) + wickPad);
    let barLow = Math.max(low, Math.min(barOpen, barClose) - wickPad);
    if (i === anchorAIdx) {
      if (isBullishDay) barLow = low;
      else barHigh = high;
    }
    if (i === anchorBIdx) {
      if (isBullishDay) barHigh = high;
      else barLow = low;
    }
    if (liveMatch) {
      barHigh = Math.min(high, Math.max(barHigh, liveMatch.high));
      barLow = Math.max(low, Math.min(barLow, liveMatch.low));
    }

    const barVol =
      liveMatch && liveMatch.volume > 0
        ? liveMatch.volume
        : totalVol > 0
          ? Math.max(0, Math.round((totalVol * weights[i]) / (weightSum || 1)))
          : 0;

    bars.push({
      date: dateIso,
      open: Number(barOpen.toFixed(2)),
      high: Number(Math.max(barHigh, barOpen, barClose).toFixed(2)),
      low: Number(Math.min(barLow, barOpen, barClose).toFixed(2)),
      close: Number(barClose.toFixed(2)),
      volume: barVol,
    });
    prevClose = barClose;
  }

  return bars;
}

/**
 * Returns the OHLCV series transformed for the selected terminal timeframe ('1m' | '1D' | '1W').
 */
export function buildTimeframeOhlcv(
  dailyBars: OhlcvPoint[],
  timeframe: TerminalTimeframe,
  symbol: string,
  currentPrice?: number,
  liveTicks?: OhlcvPoint[]
): OhlcvPoint[] {
  if (!dailyBars || dailyBars.length === 0) return [];
  if (timeframe === '1W') {
    return aggregateWeeklyOhlcv(dailyBars);
  }
  if (timeframe === '1m') {
    return buildIntraday1mOhlcv(dailyBars, symbol, currentPrice, liveTicks);
  }
  return sortAndDedupeDaily(dailyBars);
}
