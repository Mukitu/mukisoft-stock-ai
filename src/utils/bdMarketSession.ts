import type { MarketSessionInfo } from '../types/market';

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

function getDhakaParts(baseDate: Date = new Date()): DhakaParts {
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Dhaka',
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
    const rawHour = Number(map.hour ?? 0);
    return {
      year: Number(map.year ?? 2026),
      month: Number(map.month ?? 1),
      day: Number(map.day ?? 1),
      weekday: DHAKA_WEEKDAY_MAP[map.weekday ?? 'Sun'] ?? 0,
      hour: rawHour === 24 ? 0 : rawHour,
      minute: Number(map.minute ?? 0),
      second: Number(map.second ?? 0),
    };
  } catch {
    const utcMs = baseDate.getTime() + baseDate.getTimezoneOffset() * 60_000;
    const d = new Date(utcMs + 6 * 3_600_000);
    return {
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate(),
      weekday: d.getDay(),
      hour: d.getHours(),
      minute: d.getMinutes(),
      second: d.getSeconds(),
    };
  }
}

export function getBstDate(baseDate: Date = new Date()): Date {
  const p = getDhakaParts(baseDate);
  return new Date(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 0);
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
 * Returns YYYY-MM-DD of the latest locked 2:35 PM BST trading session in Asia/Dhaka:
 * - Sun–Thu >= 14:35 BST: today
 * - Mon–Thu < 14:35 BST: previous day
 * - Fri, Sat, and Sun < 14:35 BST: Thursday
 */
export function getLockedTradingDateBst(baseDate: Date = new Date()): string {
  const p = getDhakaParts(baseDate);
  const mins = p.hour * 60 + p.minute;
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day));

  if (p.weekday === 5) {
    d.setUTCDate(d.getUTCDate() - 1);
  } else if (p.weekday === 6) {
    d.setUTCDate(d.getUTCDate() - 2);
  } else if (p.weekday === 0 && mins < 875) {
    d.setUTCDate(d.getUTCDate() - 3);
  } else if (p.weekday >= 1 && p.weekday <= 4 && mins < 875) {
    d.setUTCDate(d.getUTCDate() - 1);
  }

  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getBstCycleStamp(baseDate: Date = new Date()): string {
  return `${getLockedTradingDateBst(baseDate)}_1435BST`;
}

export function getBDMarketSession(baseDate: Date = new Date()): MarketSessionInfo {
  const p = getDhakaParts(baseDate);
  const day = p.weekday; // 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
  const mins = p.hour * 60 + p.minute;
  const isTradingDay = day >= 0 && day <= 4;
  const bdTime = formatBstTimestamp(baseDate);

  // Live window: Sun–Thu 10:00 AM – 2:30 PM BST (600..869 mins)
  if (isTradingDay && mins >= 600 && mins < 870) {
    return {
      is_live: true,
      mode: 'LIVE',
      cardTiming: 'রিয়েল-টাইম টেকনিক্যাল পর্যবেক্ষণ (Live)',
      badge: 'লাইভ মার্কেট সেশন চলছে (১০:০০ AM - ২:৩০ PM BST)',
      headline: 'লাইভ AI টেকনিক্যাল র‍্যাডার: Strong Bullish Setup পর্যবেক্ষণ',
      subtext: 'রিয়েল-টাইম বাজার দর, ১৭-ফিচার XGBoost ML ও ২০-ইন্ডিকেটর ভিত্তিক রিয়েল-টাইম AI মার্কেট সিগন্যাল ও প্রযুক্তিগত বিশ্লেষণ',
      bd_time: bdTime,
    };
  }

  // Weekend lock: Thursday 2:35 PM BST through Friday & Saturday
  if (day === 5 || day === 6 || (day === 4 && mins >= 875)) {
    return {
      is_live: false,
      mode: 'WEEKEND',
      cardTiming: 'বৃহস্পতিবার ২:৩৫ PM ক্লোজিং ডেটা লকড',
      badge: 'সাপ্তাহিক মার্কেট বন্ধ - বৃহস্পতিবার ২:৩৫ PM ক্লোজিং ডেটা লকড · পরবর্তী সেশন রবিবার সকাল ১০:০০টা',
      headline: 'সাপ্তাহিক AI র‍্যাডার: Strong Bullish Setup পর্যবেক্ষণ',
      subtext: 'বৃহস্পতিবারের ক্লোজিং ডেটা ও ২০-ইন্ডিকেটর বিশ্লেষণে চিহ্নিত রিয়েল-টাইম AI মার্কেট সিগন্যাল ও প্রযুক্তিগত বিশ্লেষণ তালিকা',
      bd_time: bdTime,
    };
  }

  if (isTradingDay && mins < 600) {
    return {
      is_live: false,
      mode: 'PRE_MARKET',
      cardTiming: 'পূর্ববর্তী ২:৩৫ PM BST ক্লোজিং ডেটা লকড',
      badge: 'প্রি-মার্কেট প্রস্তুতি · আজ সকাল ১০:০০টায় লেনদেন শুরু',
      headline: 'প্রি-মার্কেট AI র‍্যাডার: Strong Bullish Setup পর্যবেক্ষণ',
      subtext: 'সর্বশেষ ২:৩৫ PM BST ক্লোজিং ডেটা ও ২০-ইন্ডিকেটর ভিত্তিক গবেষণামূলক টেকনিক্যাল তালিকা',
      bd_time: bdTime,
    };
  }

  return {
    is_live: false,
    mode: 'DAILY_LOCK',
    cardTiming: 'সর্বশেষ ২:৩৫ PM BST ক্লোজিং বিশ্লেষণ লকড',
    badge: 'মার্কেট বন্ধ - সর্বশেষ ২:৩৫ PM ক্লোজিং ডেটা লকড · পরবর্তী সেশন সকাল ১০:০০টা BST',
    headline: 'ডেইলি AI র‍্যাডার: Strong Bullish Setup পর্যবেক্ষণ',
    subtext: 'আজকের ক্লোজিং ডেটা ও ২০-ইন্ডিকেটর কনসেনসাস ভিত্তিক গবেষণামূলক টেকনিক্যাল তালিকা',
    bd_time: bdTime,
  };
}
