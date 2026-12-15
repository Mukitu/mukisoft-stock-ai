import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { StockAnalysis } from '../../types/market';
import { buildStructuredBanglaReport } from '../../utils/quantConsensus';
import { SelfRiskDisclaimerBanner } from './SelfRiskDisclaimerBanner';

export function BanglaReportCard({
  analysis,
  showVotesByDefault = true,
  forceExpandVotes = false,
}: {
  analysis: StockAnalysis;
  showVotesByDefault?: boolean;
  forceExpandVotes?: boolean;
}) {
  const [showVotes, setShowVotes] = useState(showVotesByDefault);
  const isVotesExpanded = forceExpandVotes || showVotes;
  const report = buildStructuredBanglaReport(analysis);

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100 export-nowrap">
        <div>
          <div className="text-xs font-semibold text-blue-700">MukiSoft AI ২০-ইন্ডিকেটর টেকনিক্যাল রিসার্চ সারাংশ</div>
          <h2 className="text-lg font-bold text-slate-900 mt-0.5">{report.decisionTitle}</h2>
          <p
            className={`text-xs font-semibold mt-1 ${
              analysis.action_type === 'BUY'
                ? 'text-emerald-700'
                : analysis.action_type === 'SELL'
                  ? 'text-rose-700'
                  : 'text-amber-700'
            }`}
          >
            {report.consensusVerdictLine}
          </p>
        </div>
        <div className="text-xs text-slate-500 font-mono-num shrink-0">
          {analysis.bull_votes}/{analysis.total_votes} পজিটিভ · {analysis.bear_votes}/{analysis.total_votes} সতর্ক
        </div>
      </div>

      <p className="text-sm sm:text-base text-slate-700 leading-relaxed export-text-base">{report.decisionSummary}</p>

      <ul className="space-y-3 text-sm text-slate-700 leading-relaxed list-disc pl-5">
        <li>
          <strong className="text-slate-900">মার্কেট ট্রেন্ড ও গতিবিধি:</strong> {report.trendNote}{' '}
          {report.momentumNote}
        </li>
        <li>
          <strong className="text-slate-900">গাণিতিক সাপোর্ট ও রেজিস্ট্যান্স:</strong>{' '}
          <span className="font-mono-num">{report.supportResistanceNote}</span>
        </li>
        <li>
          <strong className="text-slate-900">পিভট পয়েন্ট (P):</strong>{' '}
          <span className="font-mono-num font-semibold text-slate-900">
            ৳{report.pivotPoint.toFixed(2)}
          </span>{' '}
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border align-middle ml-1 ${
              report.pivotStatus === 'above_pivot'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-rose-50 text-rose-700 border-rose-200'
            }`}
          >
            {report.pivotStatus === 'above_pivot'
              ? 'পিভট লেভেলের উপরে ট্রেড করছে'
              : 'পিভট লেভেলের নিচে ট্রেড করছে'}
          </span>{' '}
          <span className="text-slate-600 text-xs font-mono-num">
            (বর্তমান দর ৳{analysis.current_price.toFixed(2)})
          </span>
        </li>
        <li>
          <strong className="text-slate-900">সাম্প্রতিক লেনদেনের চিত্র:</strong>{' '}
          <span className="font-mono-num">{report.recentRangeNote}</span>
        </li>
        <li>
          <strong className="text-slate-900">গাণিতিক লেভেল ও রিসার্চ রেফারেন্স:</strong> {report.actionNote}
        </li>
      </ul>

      {report.extraObservation && (
        <div className="pt-4 border-t border-slate-100 text-sm text-slate-700 leading-relaxed">
          <div className="text-xs font-semibold text-slate-500 mb-1">স্বয়ংক্রিয় টেকনিক্যাল পর্যবেক্ষণ</div>
          <p>{report.extraObservation}</p>
        </div>
      )}

      {/* Expandable 20-Indicator Breakdown Matrix */}
      <div className="pt-4 border-t border-slate-100">
        <button
          type="button"
          onClick={() => setShowVotes((prev) => !prev)}
          aria-expanded={isVotesExpanded}
          className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
        >
          <span>২০টি টেকনিক্যাল ইন্ডিকেটর ও গাণিতিক মডেলের বিস্তারিত সারণি</span>
          {isVotesExpanded ? (
            <ChevronUp className="w-4 h-4 export-hide" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 export-hide" aria-hidden="true" />
          )}
        </button>

        {isVotesExpanded && (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 export-grid-4">
            {analysis.votes.map((v) => (
              <div
                key={v.name}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs"
              >
                <span className="font-medium text-slate-800 truncate">{v.label_bn}</span>
                <span
                  className={`font-semibold shrink-0 ${
                    v.bullish ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {v.bullish ? 'পজিটিভ' : 'সতর্ক'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Mandatory BSEC & Self-Risk Disclaimer Banner Below Every Report */}
      <SelfRiskDisclaimerBanner />
    </section>
  );
}
