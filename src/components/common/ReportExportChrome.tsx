import type { Exchange } from '../../types/market';

interface ReportExportHeaderProps {
  symbol: string;
  exchange: Exchange;
  timestamp: string;
}

interface ReportExportFooterProps {
  timestamp: string;
}

/**
 * Sleek branded header rendered temporarily around the isolated report container during PNG/PDF capture.
 */
export function ReportExportHeader({ symbol, exchange, timestamp }: ReportExportHeaderProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <svg
          width="36"
          height="36"
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <defs>
            <linearGradient id="msExportGrad" x1="0" y1="0" x2="44" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0F172A" />
              <stop offset="100%" stopColor="#1D4ED8" />
            </linearGradient>
            <linearGradient id="msExportAccent" x1="12" y1="12" x2="32" y2="34" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#10B981" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="44" height="44" rx="11" fill="url(#msExportGrad)" />
          <rect x="11" y="21" width="3.5" height="14" rx="1.5" fill="#93C5FD" />
          <rect x="17.5" y="14" width="3.5" height="21" rx="1.5" fill="url(#msExportAccent)" />
          <rect x="24" y="18" width="3.5" height="17" rx="1.5" fill="#FFFFFF" />
          <rect x="30.5" y="11" width="3.5" height="24" rx="1.5" fill="#10B981" />
          <path
            d="M11 23L19 16L25.5 20L33 11"
            stroke="#38BDF8"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div className="min-w-0">
          <div className="text-sm font-extrabold text-slate-900 tracking-tight">
            MukiSoft Stock AI <span className="text-slate-400 font-normal">•</span>{' '}
            <span className="text-blue-700 font-semibold">https://stock.mukisoft.tech</span>
          </div>
          <div className="text-xs text-slate-600 mt-0.5 font-medium">
            {symbol} ({exchange}) — Quantitative AI Technical Analysis Report
          </div>
        </div>
      </div>

      <div className="text-right shrink-0">
        <div className="inline-flex items-center px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 font-mono-num">
          Generated: {timestamp}
        </div>
      </div>
    </div>
  );
}

/**
 * Sleek branded footer rendered temporarily around the isolated report container during PNG/PDF capture.
 */
export function ReportExportFooter({ timestamp }: ReportExportFooterProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl px-5 py-3 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-bold text-slate-900">
          MukiSoft Stock AI <span className="text-slate-400 font-normal">•</span>{' '}
          <span className="text-blue-700 font-semibold">https://stock.mukisoft.tech</span>
        </span>
        <span className="text-[11px] font-semibold text-slate-600 font-mono-num">
          Generated: {timestamp}
        </span>
      </div>
      <div className="pt-1.5 border-t border-slate-100 text-[11px] text-slate-500">
        AI-driven quantitative research report • Visit stock.mukisoft.tech for live DSE/CSE analysis
      </div>
    </div>
  );
}
