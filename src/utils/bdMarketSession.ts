import type { MarketSessionInfo } from '../types/market';
import {
  MARKET_OPEN_MINUTES,
  MARKET_SCHEDULE_LABELS,
  MARKET_TIMEZONE,
  MARKET_UTC_OFFSET_HOURS,
  POST_CLOSE_MINUTES,
  POST_MARKET_READY_MINUTES,
  POST_MARKET_READY_STAMP,
  REGULAR_CLOSE_MINUTES,
  TRADING_DAYS,
} from '../config/marketSchedule';

const DHAKA_WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const DHAKA_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface DhakaParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  weekday: number; // 0=Sun..6=Sat
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
}

function getDhakaPartsFallback(baseDate: Date): DhakaParts {
  const shifted = new Date(baseDate.getTime() + MARKET_UTC_OFFSET_HOURS * 3_600_000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
  };
}

function getDhakaParts(baseDate: Date = new Date()): DhakaParts {
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: MARKET_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = fmt.formatToParts(baseDate);
    const map: Record<string, string> = {};
    for (const p of parts) {
      map[p.type] = p.value;
    }
    const fallback = getDhakaPartsFallback(baseDate);
    const rawHour = Number(map.hour ?? fallback.hour);
    return {
      year: Number(map.year ?? fallback.year),
      month: Number(map.month ?? fallback.month),
      day: Number(map.day ?? fallback.day),
      weekday: DHAKA_WEEKDAY_MAP[map.weekday ?? ''] ?? fallback.weekday,
      hour: rawHour === 24 ? 0 : rawHour,
      minute: Number(map.minute ?? fallback.minute),
      second: Number(map.second ?? fallback.second),
    };
  } catch {
    return getDhakaPartsFallback(baseDate);
  }
}

export function getBstDate(baseDate: Date = new Date()): Date {
  const p = getDhakaParts(baseDate);
  return new Date(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 0);
}

export function getDhakaIsoDate(baseDate: Date = new Date()): string {
  const p = getDhakaParts(baseDate);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function getDhakaMinutes(baseDate: Date = new Date()): number {
  const p = getDhakaParts(baseDate);
  return p.hour * 60 + p.minute;
}

export function formatBstTimestamp(baseDate: Date = new Date()): string {
  const p = getDhakaParts(baseDate);
  const day = String(p.day).padStart(2, '0');
  const month = DHAKA_MONTHS[p.month - 1] || 'Jan';
  const ampm = p.hour >= 12 ? 'PM' : 'AM';
  const hours = p.hour % 12 || 12;
  const minutes = String(p.minute).padStart(2, '0');
  return `${day} ${month} ${p.year}, ${String(hours).padStart(2, '0')}:${minutes} ${ampm} BST`;
}

export function formatBstClock(baseDate: Date = new Date()): string {
  const p = getDhakaParts(baseDate);
  const day = String(p.day).padStart(2, '0');
  const month = DHAKA_MONTHS[p.month - 1] || 'Jan';
  const ampm = p.hour >= 12 ? 'PM' : 'AM';
  const hours = p.hour % 12 || 12;
  const minutes = String(p.minute).padStart(2, '0');
  const seconds = String(p.second).padStart(2, '0');
  return `${day} ${month} ${p.year}, ${String(hours).padStart(2, '0')}:${minutes}:${seconds} ${ampm}`;
}

/**
 * Returns YYYY-MM-DD of the latest locked post-market closing session in Asia/Dhaka:
 * - Sun–Thu >= POST_MARKET_READY_BST (14:40): today
 * - Mon–Thu < POST_MARKET_READY_BST: previous day
 * - Fri, Sat, and Sun < POST_MARKET_READY_BST: Thursday
 */
export function getLockedTradingDateBst(baseDate: Date = new Date()): string {
  const p = getDhakaParts(baseDate);
  const mins = p.hour * 60 + p.minute;
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day));

  if (p.weekday === 5) {
    d.setUTCDate(d.getUTCDate() - 1);
  } else if (p.weekday === 6) {
    d.setUTCDate(d.getUTCDate() - 2);
  } else if (p.weekday === 0 && mins < POST_MARKET_READY_MINUTES) {
    d.setUTCDate(d.getUTCDate() - 3);
  } else if (p.weekday >= 1 && p.weekday <= 4 && mins < POST_MARKET_READY_MINUTES) {
    d.setUTCDate(d.getUTCDate() - 1);
  }

  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getBstCycleStamp(baseDate: Date = new Date()): string {
  return `${getLockedTradingDateBst(baseDate)}_${POST_MARKET_READY_STAMP}`;
}

/**
 * True during the closed-market lock window:
 * 2:40 PM BST through next trading day 10:00 AM BST (plus Fri/Sat weekends).
 * Automatically returns false at 10:00 AM BST on trading days (Sun–Thu).
 */
export function isClosedMarketLockWindow(baseDate: Date = new Date()): boolean {
  const session = getBDMarketSession(baseDate);
  return !session.is_live && session.session_phase !== 'POST_MARKET_BUFFER';
}

export function getBDMarketSession(baseDate: Date = new Date()): MarketSessionInfo {
  const p = getDhakaParts(baseDate);
  const day = p.weekday; // 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
  const mins = p.hour * 60 + p.minute;
  const isTradingDay = TRADING_DAYS.includes(day);
  const bdTime = formatBstTimestamp(baseDate);

  // Regular live trading window: Sun–Thu 10:00 AM – 2:20 PM BST
  if (isTradingDay && mins >= MARKET_OPEN_MINUTES && mins < REGULAR_CLOSE_MINUTES) {
    return {
      is_live: true,
      mode: 'LIVE',
      session_phase: 'REGULAR',
      cardTiming: 'রিয়েল-টাইম টেকনিক্যাল পর্যবেক্ষণ (Live)',
      badge: `লাইভ মার্কেট সেশন চলছে (${MARKET_SCHEDULE_LABELS.regularRangeBn} · পোস্ট-ক্লোজিং ${MARKET_SCHEDULE_LABELS.postClosingShortBn})`,
      headline: 'লাইভ কোয়ান্টিটেটিভ স্ক্রিনার: টেকনিক্যাল মোমেন্টাম ফিল্টার',
      subtext:
        'পাবলিক DSE/CSE ডেটা থেকে ১৭-ফিচার গাণিতিক মডেল ও ২০-ইন্ডিকেটর সূত্রে ফিল্টার করা শিক্ষামূলক ও নিজস্ব রিসার্চ স্ক্রিনার তালিকা',
      bd_time: bdTime,
    };
  }

  // Post-closing trading window: Sun–Thu 2:20 PM – 2:30 PM BST
  if (isTradingDay && mins >= REGULAR_CLOSE_MINUTES && mins < POST_CLOSE_MINUTES) {
    return {
      is_live: true,
      mode: 'LIVE',
      session_phase: 'POST_CLOSING',
      cardTiming: 'পোস্ট-ক্লোজিং সেশন পর্যবেক্ষণ (Post-Closing)',
      badge: `পোস্ট-ক্লোজিং সেশন চলছে (${MARKET_SCHEDULE_LABELS.postClosingRangeBn} · মূল সেশন ${MARKET_SCHEDULE_LABELS.regularRangeBn})`,
      headline: 'লাইভ কোয়ান্টিটেটিভ স্ক্রিনার: টেকনিক্যাল মোমেন্টাম ফিল্টার',
      subtext:
        'পাবলিক পোস্ট-ক্লোজিং ডেটা, ১৭-ফিচার গাণিতিক মডেল ও ২০-ইন্ডিকেটর সূত্রে ফিল্টার করা শিক্ষামূলক টেকনিক্যাল স্ক্রিনার তালিকা',
      bd_time: bdTime,
    };
  }

  // Weekend lock: Thursday post-market ready (2:40 PM BST) through Friday & Saturday
  if (day === 5 || day === 6 || (day === 4 && mins >= POST_MARKET_READY_MINUTES)) {
    return {
      is_live: false,
      mode: 'WEEKEND',
      session_phase: 'WEEKEND',
      cardTiming: `বৃহস্পতিবার ${MARKET_SCHEDULE_LABELS.postMarketReadyBn} ক্লোজিং ডেটা লকড`,
      badge: `সাপ্তাহিক মার্কেট বন্ধ - বৃহস্পতিবার ${MARKET_SCHEDULE_LABELS.postMarketReadyBn} ক্লোজিং ডেটা লকড · পরবর্তী সেশন রবিবার সকাল ${MARKET_SCHEDULE_LABELS.openClockBn}টা`,
      headline: 'সাপ্তাহিক কোয়ান্টিটেটিভ স্ক্রিনার: টেকনিক্যাল ফিল্টার ডেটা',
      subtext:
        'বৃহস্পতিবারের পাবলিক ক্লোজিং ডেটা ও ২০-ইন্ডিকেটর গাণিতিক বিশ্লেষণে ফিল্টার করা শিক্ষামূলক ও রিসার্চ টেকনিক্যাল তালিকা',
      bd_time: bdTime,
    };
  }

  if (isTradingDay && mins < MARKET_OPEN_MINUTES) {
    return {
      is_live: false,
      mode: 'PRE_MARKET',
      session_phase: 'PRE_MARKET',
      cardTiming: `পূর্ববর্তী ${MARKET_SCHEDULE_LABELS.postMarketReadyBn} BST ক্লোজিং ডেটা লকড`,
      badge: `প্রি-মার্কেট প্রস্তুতি · আজ সকাল ${MARKET_SCHEDULE_LABELS.openClockBn}টায় লেনদেন শুরু (${MARKET_SCHEDULE_LABELS.regularRangeBn})`,
      headline: 'প্রি-মার্কেট কোয়ান্টিটেটিভ স্ক্রিনার: ক্লোজিং টেকনিক্যাল ফিল্টার',
      subtext: `সর্বশেষ ${MARKET_SCHEDULE_LABELS.postMarketReadyBn} BST পাবলিক ক্লোজিং ডেটা ও ২০-ইন্ডিকেটর ভিত্তিক টেকনিক্যাল রিসার্চ তালিকা`,
      bd_time: bdTime,
    };
  }

  // Post-close final data settlement buffer: Sun–Thu 2:30 PM – 2:40 PM BST
  if (isTradingDay && mins >= POST_CLOSE_MINUTES && mins < POST_MARKET_READY_MINUTES) {
    return {
      is_live: false,
      mode: 'DAILY_LOCK',
      session_phase: 'POST_MARKET_BUFFER',
      cardTiming: `পোস্ট-ক্লোজিং সমাপ্ত · ${MARKET_SCHEDULE_LABELS.postMarketReadyBn} BST-এ ডেটা লক হবে`,
      badge: `মার্কেট বন্ধ (${MARKET_SCHEDULE_LABELS.postCloseBn}) · চূড়ান্ত ক্লোজিং ডেটা ${MARKET_SCHEDULE_LABELS.postMarketReadyBn} BST-এ লক হবে`,
      headline: 'ডেইলি কোয়ান্টিটেটিভ স্ক্রিনার: টেকনিক্যাল ফিল্টার ডেটা',
      subtext: `পোস্ট-ক্লোজিং (${MARKET_SCHEDULE_LABELS.postClosingRangeBn}) পরবর্তী সর্বশেষ পাবলিক ক্লোজিং ডেটা ও ২০-ইন্ডিকেটর ভিত্তিক টেকনিক্যাল রিসার্চ তালিকা`,
      bd_time: bdTime,
    };
  }

  return {
    is_live: false,
    mode: 'DAILY_LOCK',
    session_phase: 'DAILY_LOCK',
    cardTiming: `সর্বশেষ ${MARKET_SCHEDULE_LABELS.postMarketReadyBn} BST ক্লোজিং বিশ্লেষণ লকড`,
    badge: `মার্কেট বন্ধ - সর্বশেষ ${MARKET_SCHEDULE_LABELS.postMarketReadyBn} ক্লোজিং ডেটা লকড · পরবর্তী সেশন সকাল ${MARKET_SCHEDULE_LABELS.openClockBn}টা BST`,
    headline: 'ডেইলি কোয়ান্টিটেটিভ স্ক্রিনার: টেকনিক্যাল ফিল্টার ডেটা',
    subtext: 'আজকের পাবলিক ক্লোজিং ডেটা ও ২০-ইন্ডিকেটর কনসেনসাস ভিত্তিক টেকনিক্যাল রিসার্চ তালিকা',
    bd_time: bdTime,
  };
}
