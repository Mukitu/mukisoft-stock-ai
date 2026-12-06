/**
 * Single Source of Truth for DSE & CSE Market Schedule (Asia/Dhaka, BST / UTC+6).
 * Update trading hours or buffer times here; all session checks, badges, cycle keys,
 * intraday chart ranges, and UI schedule labels derive from these constants.
 */

export const MARKET_TIMEZONE = 'Asia/Dhaka' as const;
export const MARKET_UTC_OFFSET_HOURS = 6;
export const MARKET_UTC_OFFSET_ISO = '+06:00' as const;

/** JavaScript Date.getDay() values: Sunday (0) through Thursday (4). */
export const TRADING_DAYS: readonly number[] = [0, 1, 2, 3, 4] as const;

/** DSE & CSE trading session boundaries in 24-hour HH:MM (BST) format. */
export const MARKET_OPEN_BST = '10:00' as const;
export const REGULAR_CLOSE_BST = '14:20' as const;
export const POST_CLOSE_BST = '14:30' as const;
export const POST_MARKET_READY_BST = '14:40' as const;

const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

export function toBanglaDigitsStr(value: string | number): string {
  return String(value).replace(/\d/g, (d) => BANGLA_DIGITS[Number(d)] ?? d);
}

/** Parses an "HH:MM" 24-hour string into minutes elapsed since midnight. */
export function parseBstTimeToMinutes(hhmm: string): number {
  const [rawH, rawM] = hhmm.split(':');
  const h = Number(rawH);
  const m = Number(rawM);
  if (!Number.isFinite(h) || !Number.isFinite(m)) {
    throw new Error(`Invalid BST time format: ${hhmm}`);
  }
  return h * 60 + m;
}

export const MARKET_OPEN_MINUTES = parseBstTimeToMinutes(MARKET_OPEN_BST);
export const REGULAR_CLOSE_MINUTES = parseBstTimeToMinutes(REGULAR_CLOSE_BST);
export const POST_CLOSE_MINUTES = parseBstTimeToMinutes(POST_CLOSE_BST);
export const POST_MARKET_READY_MINUTES = parseBstTimeToMinutes(POST_MARKET_READY_BST);

/** Total live market minutes including regular + post-closing session. */
export const TOTAL_TRADING_SESSION_MINUTES = Math.max(
  1,
  POST_CLOSE_MINUTES - MARKET_OPEN_MINUTES
);

/** Compact cycle suffix derived from POST_MARKET_READY_BST (e.g. "1440BST"). */
export const POST_MARKET_READY_STAMP = `${POST_MARKET_READY_BST.replace(':', '')}BST`;

/** Formats "HH:MM" (24h) as English 12-hour clock, e.g. "10:00 AM" or "2:20 PM". */
export function formatBstTime12hEn(hhmm: string): string {
  const totalMins = parseBstTimeToMinutes(hhmm);
  const h24 = Math.floor(totalMins / 60) % 24;
  const m = totalMins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

/** Formats "HH:MM" (24h) as Bengali-digit 12-hour clock, e.g. "১০:০০ AM" or "২:২০ PM". */
export function formatBstTime12hBn(hhmm: string): string {
  const totalMins = parseBstTimeToMinutes(hhmm);
  const h24 = Math.floor(totalMins / 60) % 24;
  const m = totalMins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${toBanglaDigitsStr(h12)}:${toBanglaDigitsStr(String(m).padStart(2, '0'))} ${period}`;
}

/** Formats "HH:MM" (24h) as Bengali-digit 12-hour time without AM/PM, e.g. "১০:০০" or "২:২০". */
export function formatBstClockTimeBn(hhmm: string): string {
  const totalMins = parseBstTimeToMinutes(hhmm);
  const h24 = Math.floor(totalMins / 60) % 24;
  const m = totalMins % 60;
  const h12 = h24 % 12 || 12;
  return `${toBanglaDigitsStr(h12)}:${toBanglaDigitsStr(String(m).padStart(2, '0'))}`;
}

const openEn = formatBstTime12hEn(MARKET_OPEN_BST);
const regularCloseEn = formatBstTime12hEn(REGULAR_CLOSE_BST);
const postCloseEn = formatBstTime12hEn(POST_CLOSE_BST);
const postMarketReadyEn = formatBstTime12hEn(POST_MARKET_READY_BST);

const openBn = formatBstTime12hBn(MARKET_OPEN_BST);
const regularCloseBn = formatBstTime12hBn(REGULAR_CLOSE_BST);
const postCloseBn = formatBstTime12hBn(POST_CLOSE_BST);
const postMarketReadyBn = formatBstTime12hBn(POST_MARKET_READY_BST);

const openClockBn = formatBstClockTimeBn(MARKET_OPEN_BST);
const regularCloseClockBn = formatBstClockTimeBn(REGULAR_CLOSE_BST);
const postCloseClockBn = formatBstClockTimeBn(POST_CLOSE_BST);

export const MARKET_SCHEDULE_LABELS = {
  openEn,
  regularCloseEn,
  postCloseEn,
  postMarketReadyEn,
  openBn,
  regularCloseBn,
  postCloseBn,
  postMarketReadyBn,
  openClockBn,
  regularCloseClockBn,
  postCloseClockBn,
  regularRangeEn: `${openEn} – ${regularCloseEn} BST`,
  postClosingRangeEn: `${regularCloseEn} – ${postCloseEn} BST`,
  regularRangeBn: `${openBn} – ${regularCloseBn} BST`,
  postClosingRangeBn: `${regularCloseBn} – ${postCloseBn} BST`,
  postClosingShortBn: `${regularCloseClockBn} – ${postCloseClockBn}`,
  tradingScheduleSummaryBn: `রবি–বৃহঃ · ${openBn} – ${regularCloseBn} (পোস্ট-ক্লোজিং ${regularCloseClockBn} – ${postCloseClockBn}) BST`,
  tradingScheduleSummaryEn: `Sun–Thu · ${openEn} – ${regularCloseEn} (Post-closing ${regularCloseEn} – ${postCloseEn}) BST`,
} as const;
