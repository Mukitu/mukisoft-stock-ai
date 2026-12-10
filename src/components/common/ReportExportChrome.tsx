import QRCode from 'qrcode';
import type { Exchange } from '../../types/market';

const REPORT_SITE_URL = 'https://stock.mukisoft.tech';

interface ReportExportHeaderProps {
  symbol: string;
  exchange: Exchange;
  refId: string;
  timestamp: string;
}

interface ReportExportFooterProps {
  refId: string;
  timestamp: string;
}

function buildQrSvgData(url: string): { size: number; pathData: string } {
  const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const { size } = qr.modules;
  const segments: string[] = [];

  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (qr.modules.get(row, col)) {
        segments.push(`M${col + 1},${row + 1}h1v1h-1z`);
      }
    }
  }

  return {
    size: size + 2,
    pathData: segments.join(''),
  };
}

const LIVE_REPORT_QR = buildQrSvgData(REPORT_SITE_URL);

/**
 * Sleek branded header rendered temporarily around the isolated report container during PNG/PDF capture.
 */
export function ReportExportHeader({ symbol, exchange, refId, timestamp }: ReportExportHeaderProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 export-nowrap">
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
            <span className="text-blue-700 font-semibold">{REPORT_SITE_URL}</span>
          </div>
          <div className="text-xs text-slate-600 mt-0.5 font-medium">
            {symbol} ({exchange}) — Quantitative Technical Indicator &amp; Research Summary
          </div>
        </div>
      </div>

      <div className="flex flex-col items-end gap-1 shrink-0">
        <div className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[11px] font-bold text-blue-900 font-mono-num">
          Ref: {refId}
        </div>
        <div className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 font-mono-num">
          Generated: {timestamp}
        </div>
      </div>
    </div>
  );
}

/**
 * Sleek branded footer with scannable QR code rendered temporarily during PNG/PDF capture.
 */
export function ReportExportFooter({ refId, timestamp }: ReportExportFooterProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 export-nowrap">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className="font-bold text-slate-900">
            MukiSoft Stock AI <span className="text-slate-400 font-normal">•</span>{' '}
            <span className="text-blue-700 font-semibold">{REPORT_SITE_URL}</span>
          </span>
          <span className="text-[11px] font-semibold text-slate-500 font-mono-num">
            Ref: {refId}
          </span>
        </div>
        <div className="text-[11px] font-semibold text-slate-600 font-mono-num">
          Generated: {timestamp}
        </div>
        <div className="pt-1.5 border-t border-slate-100 text-[10px] leading-relaxed text-slate-600 max-w-3xl space-y-1">
          <div>
            <strong className="text-slate-800">Disclaimer (Research Only — Not Financial Advice):</strong>{' '}
            Automated mathematical &amp; technical indicator summary from public DSE/CSE data (subject to feed delay; verify on dsebd.org &amp; cse.com.bd) for educational and self-directed research only. MukiSoft Technology (Rajshahi, BD · contact@mukisoft.tech) is an independent software provider—not affiliated with DSE/CSE, not a BSEC-licensed investment advisor, merchant banker, or broker, never accesses BO/CDBL accounts or holds client funds/securities, does not provide insider/PSI information, and never guarantees returns.
          </div>
          <div>
            <strong className="text-slate-800">সতর্কীকরণ:</strong>{' '}
            এই রিপোর্টটি কেবল শিক্ষামূলক ও নিজস্ব গবেষণার জন্য স্বয়ংক্রিয় টেকনিক্যাল ইন্ডিকেটর সারাংশ—বিনিয়োগ পরামর্শ বা শেয়ার কেনার টিপস নয়; আমরা কখনোই BO/CDBL অ্যাকাউন্ট বা আমানত অ্যাক্সেস করি না। বিনিয়োগ সিদ্ধান্ত ও ঝুঁকি সম্পূর্ণ আপনার নিজের।
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0 pl-3 border-l border-slate-200">
        <div className="text-right">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-800">
            Scan for Live
          </div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
            Analytics
          </div>
          <div className="text-[9px] text-slate-500 mt-0.5 font-mono-num">stock.mukisoft.tech</div>
        </div>
        <div className="p-1 rounded-lg border border-slate-200 bg-white">
          <svg
            width="52"
            height="52"
            viewBox={`0 0 ${LIVE_REPORT_QR.size} ${LIVE_REPORT_QR.size}`}
            shapeRendering="crispEdges"
            aria-label="QR code for https://stock.mukisoft.tech"
          >
            <rect width={LIVE_REPORT_QR.size} height={LIVE_REPORT_QR.size} fill="#FFFFFF" />
            <path d={LIVE_REPORT_QR.pathData} fill="#0F172A" />
          </svg>
        </div>
      </div>
    </div>
  );
}
