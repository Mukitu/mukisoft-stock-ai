import { RefreshCw } from 'lucide-react';

interface LiveSyncBadgeProps {
  isLive: boolean;
  isSyncing?: boolean;
  isError?: boolean;
  isStale?: boolean;
  lastUpdated?: string;
  className?: string;
}

/**
 * Subtle real-time market sync status indicator badge reflecting actual live polling
 * or locked closing session state across /market, /analyzer, and /dashboard.
 */
export function LiveSyncBadge({
  isLive,
  isSyncing = false,
  isError = false,
  isStale = false,
  lastUpdated,
  className = '',
}: LiveSyncBadgeProps) {
  if (isLive) {
    if (isError || isStale) {
      return (
        <span
          title={lastUpdated ? `সর্বশেষ সফল সিঙ্ক: ${lastUpdated}` : 'লাইভ ডেটা পুনরায় সিঙ্ক হচ্ছে'}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap ${className}`}
        >
          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" aria-hidden="true" />
          <span>সিঙ্ক পুনরায় চেষ্টা হচ্ছে</span>
          {isSyncing && <RefreshCw className="w-3 h-3 animate-spin shrink-0" aria-hidden="true" />}
        </span>
      );
    }

    return (
      <span
        title={lastUpdated ? `লাইভ আপডেট চালু · সর্বশেষ সিঙ্ক: ${lastUpdated}` : 'প্রতি ১২–১৫ সেকেন্ডে অটো-রিফ্রেশ চালু'}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap ${className}`}
      >
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" aria-hidden="true" />
        <span>লাইভ আপডেট চালু</span>
        {isSyncing && <RefreshCw className="w-3 h-3 animate-spin text-emerald-700 shrink-0" aria-hidden="true" />}
      </span>
    );
  }

  return (
    <span
      title={lastUpdated ? `ক্লোজিং সেশন লকড · সর্বশেষ ডেটা: ${lastUpdated}` : 'মার্কেট বন্ধ — সর্বশেষ ক্লোজিং সেশন ডেটা প্রদর্শিত হচ্ছে'}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap ${className}`}
    >
      <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" aria-hidden="true" />
      <span>ক্লোজিং সেশন লকড</span>
    </span>
  );
}
