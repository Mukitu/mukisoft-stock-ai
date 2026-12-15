import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, ExternalLink, FileUp, Lock, RefreshCw, Trash2, TrendingUp } from 'lucide-react';
import type { Exchange, ManualStockPayload, StockAnalysis, TopPick } from '../types/market';
import {
  useDocumentAnalysisMutation,
  useManualAnalysisMutation,
  useStockAnalysis,
  useTopPicks,
} from '../hooks/useMarketQueries';
import { useFreeQuota } from '../hooks/useFreeQuota';
import { PriceMovementChart } from '../components/charts/PriceMovementChart';
import { BanglaReportCard } from '../components/common/BanglaReportCard';
import { FreeQuotaBanner } from '../components/common/FreeQuotaBanner';
import { ReportExportFooter, ReportExportHeader } from '../components/common/ReportExportChrome';
import { ReportExportMenu } from '../components/common/ReportExportMenu';
import { SelfRiskDisclaimerBanner } from '../components/common/SelfRiskDisclaimerBanner';
import { WhatsAppReportBanner } from '../components/common/WhatsAppCommunity';
import { StockSearchAutocomplete } from '../components/common/StockSearchAutocomplete';
import { WatchlistButton } from '../components/watchlist/WatchlistButton';
import { useAuth } from '../context/AuthContext';
import {
  DATA_UNAVAILABLE_BN,
  DataUnavailableError,
  LIVE_FEED_WAITING_BN,
  StockNotFoundError,
  getEdgeCachedStockAnalysis,
  getEdgeCachedStockAnalysisSync,
} from '../services/apiClient';
import { QuotaExceededError } from '../services/quotaService';
import { getBDMarketSession, isClosedMarketLockWindow } from '../utils/bdMarketSession';
import {
  formatStrongBuyConsensusLine,
  resolvePivotMetrics,
  synchronizeAnalysisWithDailyPick,
  toBanglaDigits,
} from '../utils/quantConsensus';
import {
  buildReportReferenceId,
  exportIsolatedReport,
  formatExportTimestamp,
  type ReportExportFormat,
} from '../utils/reportExport';

type PendingBlockedAction =
  | { type: 'live'; symbol: string; exchange: Exchange }
  | { type: 'manual'; payload: ManualStockPayload }
  | { type: 'document'; files: File[]; symbol: string; exchange: Exchange };

/**
 * Shared report body (4 KPI metric cards + 20-indicator Bangla report) rendered both in the
 * responsive live view and inside the off-screen 1200px desktop capture container.
 */
function StockReportBody({
  analysis,
  signalColorClass,
  forceExpandVotes = false,
}: {
  analysis: StockAnalysis;
  signalColorClass: string;
  forceExpandVotes?: boolean;
}) {
  const pivotMetrics = resolvePivotMetrics(
    analysis.chart_history,
    analysis.current_price,
    analysis.pivot_point ?? analysis.support_resistance.pivot_point,
    analysis.pivot_status ?? analysis.support_resistance.pivot_status
  );
  const pivotPoint = pivotMetrics.pivot_point;
  const isAbovePivot = pivotMetrics.pivot_status === 'above_pivot';

  return (
    <>
      {/* 4 Synchronized Metric KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 export-grid-4">
        <div className="bg-white border border-slate-200 p-5 rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>বর্তমান বাজার দর</span>
            <strong className="text-blue-700">
              {analysis.symbol} ({analysis.exchange})
            </strong>
          </div>
          <div className="text-3xl font-bold text-slate-900 font-mono-num mt-2">
            ৳ {analysis.current_price.toFixed(2)}
          </div>
          <div className="text-xs text-slate-500 mt-2 font-mono-num">
            RSI(14): <strong className="text-slate-900">{analysis.rsi.toFixed(1)}</strong> ·{' '}
            <span className={analysis.change_pct >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
              {analysis.change_pct >= 0 ? '+' : ''}
              {analysis.change_pct.toFixed(2)}%
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-5 rounded-xl">
          <div className="text-xs text-slate-500">টেকনিক্যাল কনসেনসাস স্কোর</div>
          <div className={`text-base font-bold mt-2 leading-snug ${signalColorClass}`}>
            {analysis.signal}
          </div>
          <div className="text-[11px] font-semibold text-slate-700 mt-1.5 leading-snug">
            {analysis.action_type === 'BUY'
              ? formatStrongBuyConsensusLine(analysis.bull_votes)
              : `২০টি টেকনিক্যাল সূচকের মধ্যে ${toBanglaDigits(analysis.bull_votes)}টি পজিটিভ (বুলিশ) অবস্থানে`}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono-num">
            মডেল স্কোর: <strong className="text-slate-900">{analysis.confidence.toFixed(1)}%</strong>
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-5 rounded-xl">
          <div className="text-xs text-slate-500">মডেল রেফারেন্স রেজিস্ট্যান্স (R1)</div>
          <div className="text-3xl font-bold text-emerald-700 font-mono-num mt-2">
            ৳ {analysis.target_price.toFixed(2)}
          </div>
          <div className="text-xs text-slate-500 mt-2 font-mono-num">
            R2: ৳ {analysis.support_resistance.r2.toFixed(2)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-5 rounded-xl">
          <div className="text-xs text-slate-500">টেকনিক্যাল সাপোর্ট / ঝুঁকি সীমা (S1)</div>
          <div className="text-3xl font-bold text-rose-700 font-mono-num mt-2">
            ৳ {analysis.stop_loss.toFixed(2)}
          </div>
          <div className="text-xs text-slate-500 mt-2 font-mono-num">
            S2: ৳ {analysis.support_resistance.s2.toFixed(2)}
          </div>
        </div>
      </div>

      {/* Key Levels Summary Bar with Classical Pivot Point (P) Indicator Badge */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-700">মূল গাণিতিক লেভেল:</span>
          <span className="inline-flex items-center px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 text-blue-900 text-xs font-semibold font-mono-num">
            পিভট পয়েন্ট (P): ৳{pivotPoint.toFixed(2)}
          </span>
          <span
            className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
              isAbovePivot
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            {isAbovePivot ? 'দর পিভটের উপরে ▲' : 'দর পিভটের নিচে ▼'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs font-mono-num text-slate-600">
          <span>
            S2: <strong className="text-rose-700">৳{analysis.support_resistance.s2.toFixed(2)}</strong>
          </span>
          <span>
            S1: <strong className="text-rose-700">৳{analysis.support_resistance.s1.toFixed(2)}</strong>
          </span>
          <span>
            P: <strong className="text-blue-700">৳{pivotPoint.toFixed(2)}</strong>
          </span>
          <span>
            R1: <strong className="text-emerald-700">৳{analysis.support_resistance.r1.toFixed(2)}</strong>
          </span>
          <span>
            R2: <strong className="text-emerald-700">৳{analysis.support_resistance.r2.toFixed(2)}</strong>
          </span>
        </div>
      </div>

      {/* Humanized Bangla 20-Indicator AI Report */}
      <BanglaReportCard
        analysis={analysis}
        showVotesByDefault={true}
        forceExpandVotes={forceExpandVotes}
      />
    </>
  );
}

export function AnalyzerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: picksData } = useTopPicks();
  const totalQualifyingSignals = picksData?.picks?.length || 0;
  const initialSymbol = (searchParams.get('symbol') || '').trim().toUpperCase();
  const initialExchange: Exchange = searchParams.get('exchange')?.toUpperCase() === 'CSE' ? 'CSE' : 'DSE';

  const [exchange, setExchange] = useState<Exchange>(initialExchange);
  const [symbolInput, setSymbolInput] = useState<string>(initialSymbol);
  const [activeQuery, setActiveQuery] = useState<{ symbol: string; exchange: Exchange }>({
    symbol: initialSymbol,
    exchange: initialExchange,
  });

  // Override result from OCR or manual OHLCV input
  const [overrideAnalysis, setOverrideAnalysis] = useState<StockAnalysis | null>(null);
  const [showAdvancedInput, setShowAdvancedInput] = useState(false);

  // Multi-file upload state (safe typed File[] — zero innerHTML)
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Manual OHLCV state
  const [manualOpen, setManualOpen] = useState('');
  const [manualHigh, setManualHigh] = useState('');
  const [manualLow, setManualLow] = useState('');
  const [manualClose, setManualClose] = useState('');
  const [manualYcp, setManualYcp] = useState('');
  const [manualVolume, setManualVolume] = useState('100000');
  const [manualError, setManualError] = useState<string | null>(null);

  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const reportExportRef = useRef<HTMLDivElement | null>(null);
  const [exportingFormat, setExportingFormat] = useState<ReportExportFormat | null>(null);
  const [exportTimestamp, setExportTimestamp] = useState<string>('');
  const [exportRefId, setExportRefId] = useState<string>('');
  const [exportError, setExportError] = useState<string | null>(null);
  const isExporting = exportingFormat !== null;
  const [authorizedKey, setAuthorizedKey] = useState<string>('');
  const [isAuthorizingQuota, setIsAuthorizingQuota] = useState(false);
  const [quotaBlocked, setQuotaBlocked] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingBlockedAction | null>(null);

  const { openUpgradeModal } = useAuth();
  const {
    isSubscribed,
    remaining,
    liveResetSeconds,
    authorizeSymbolAnalysis,
    canAnalyzeWithoutModal,
  } = useFreeQuota();

  const currentQueryKey = activeQuery.symbol
    ? `${activeQuery.exchange}:${activeQuery.symbol}`
    : '';
  const canRunLiveQuery =
    activeQuery.symbol.length > 0 &&
    !quotaBlocked &&
    (isSubscribed || authorizedKey === currentQueryKey);

  const {
    data: liveAnalysis,
    isFetching,
    isLiveRefreshing,
    isError,
    error: queryError,
    failureCount,
    refetch,
  } = useStockAnalysis(activeQuery.symbol, activeQuery.exchange, canRunLiveQuery);
  const manualMutation = useManualAnalysisMutation();
  const docMutation = useDocumentAnalysisMutation();

  const [elapsedSec, setElapsedSec] = useState(0);
  useEffect(() => {
    if (!(isFetching || isAuthorizingQuota)) {
      setElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isFetching, isAuthorizingQuota]);

  const isQuotaBlocked = !isSubscribed && (quotaBlocked || queryError instanceof QuotaExceededError);
  const isPickBuyMode = searchParams.get('pick') === 'buy';
  const sessionInfo = getBDMarketSession();
  const matchedPick: TopPick | undefined = picksData?.picks?.find(
    (p) =>
      p.symbol === activeQuery.symbol &&
      (p.exchange === activeQuery.exchange || isPickBuyMode)
  );
  const shouldSyncWithDailyPick =
    Boolean(matchedPick) &&
    !overrideAnalysis &&
    (isPickBuyMode || !sessionInfo.is_live || picksData?.source === 'live_api');

  const [edgePickAnalysis, setEdgePickAnalysis] = useState<StockAnalysis | undefined>(() =>
    activeQuery.symbol
      ? getEdgeCachedStockAnalysisSync(activeQuery.symbol, activeQuery.exchange) ?? undefined
      : undefined
  );

  useEffect(() => {
    if (!shouldSyncWithDailyPick || !activeQuery.symbol) {
      setEdgePickAnalysis(undefined);
      return;
    }
    const syncHit = getEdgeCachedStockAnalysisSync(activeQuery.symbol, activeQuery.exchange);
    if (syncHit) {
      setEdgePickAnalysis(syncHit);
      return;
    }
    let active = true;
    void getEdgeCachedStockAnalysis(activeQuery.symbol, activeQuery.exchange).then((cached) => {
      if (active && cached) {
        setEdgePickAnalysis(cached);
      }
    });
    return () => {
      active = false;
    };
  }, [shouldSyncWithDailyPick, activeQuery.symbol, activeQuery.exchange]);

  const rawCurrentAnalysis: StockAnalysis | undefined = isQuotaBlocked
    ? undefined
    : overrideAnalysis || liveAnalysis;

  const currentAnalysis: StockAnalysis | undefined = (() => {
    if (!rawCurrentAnalysis) return undefined;
    if (!shouldSyncWithDailyPick || !matchedPick) return rawCurrentAnalysis;

    const matchesPick = (cand: StockAnalysis | undefined): boolean =>
      Boolean(
        cand &&
          cand.bull_votes === matchedPick.bull_votes &&
          Math.abs(cand.current_price - matchedPick.price) < 0.01 &&
          Math.abs(cand.target_price - matchedPick.target_price) < 0.01
      );

    // If live /api/analyze differs from the locked daily pick while the edge cache matches it
    // (preserving the exact 20-indicator breakdown and 260D chart history), prefer the edge cache base.
    const baseAnalysis =
      !matchesPick(rawCurrentAnalysis) && matchesPick(edgePickAnalysis)
        ? {
            ...edgePickAnalysis!,
            intraday_history: rawCurrentAnalysis.intraday_history ?? edgePickAnalysis!.intraday_history,
          }
        : rawCurrentAnalysis;

    return synchronizeAnalysisWithDailyPick(baseAnalysis, matchedPick);
  })();

  const authorizeLiveSymbol = useCallback(
    async (sym: string, exch: Exchange): Promise<boolean> => {
      const clean = sym.trim().toUpperCase();
      if (!clean) return false;
      const key = `${exch}:${clean}`;

      if (isSubscribed) {
        setQuotaBlocked(false);
        setAuthorizedKey(key);
        return true;
      }

      if (!canAnalyzeWithoutModal(clean)) {
        setQuotaBlocked(true);
        setAuthorizedKey('');
        setOverrideAnalysis(null);
        setPendingAction({ type: 'live', symbol: clean, exchange: exch });
        openUpgradeModal(clean);
        return false;
      }

      setIsAuthorizingQuota(true);
      try {
        const res = await authorizeSymbolAnalysis(clean);
        if (!res.allowed) {
          setQuotaBlocked(true);
          setAuthorizedKey('');
          setOverrideAnalysis(null);
          setPendingAction({ type: 'live', symbol: clean, exchange: exch });
          openUpgradeModal(clean);
          return false;
        }
        setQuotaBlocked(false);
        setAuthorizedKey(key);
        return true;
      } finally {
        setIsAuthorizingQuota(false);
      }
    },
    [authorizeSymbolAnalysis, canAnalyzeWithoutModal, isSubscribed, openUpgradeModal]
  );

  // Authorize initial symbol or deep-link changes through server-enforced 24h quota
  useEffect(() => {
    if (!activeQuery.symbol) return;
    if (isSubscribed) {
      setQuotaBlocked(false);
      setAuthorizedKey(`${activeQuery.exchange}:${activeQuery.symbol}`);
      return;
    }
    if (authorizedKey === `${activeQuery.exchange}:${activeQuery.symbol}`) {
      return;
    }
    if (!canAnalyzeWithoutModal(activeQuery.symbol)) {
      setQuotaBlocked(true);
      setAuthorizedKey('');
      setOverrideAnalysis(null);
      setPendingAction({
        type: 'live',
        symbol: activeQuery.symbol,
        exchange: activeQuery.exchange,
      });
      openUpgradeModal(activeQuery.symbol);
      return;
    }
    if (quotaBlocked) return;
    void authorizeLiveSymbol(activeQuery.symbol, activeQuery.exchange);
  }, [
    activeQuery.symbol,
    activeQuery.exchange,
    isSubscribed,
    authorizedKey,
    quotaBlocked,
    canAnalyzeWithoutModal,
    authorizeLiveSymbol,
    openUpgradeModal,
  ]);

  // If /api/analyze itself returns HTTP 429 (only for non-subscribers), block & show Unlock Modal
  useEffect(() => {
    if (isSubscribed) {
      setQuotaBlocked(false);
      return;
    }
    if (queryError instanceof QuotaExceededError) {
      setQuotaBlocked(true);
      setAuthorizedKey('');
      setOverrideAnalysis(null);
      setPendingAction({
        type: 'live',
        symbol: activeQuery.symbol,
        exchange: activeQuery.exchange,
      });
      openUpgradeModal(activeQuery.symbol);
    }
  }, [isSubscribed, queryError, activeQuery.symbol, activeQuery.exchange, openUpgradeModal]);

  // Automatically expand Manual OHLCV / Price input mode when live/closing data is unavailable
  useEffect(() => {
    if (
      !quotaBlocked &&
      isError &&
      (queryError instanceof DataUnavailableError || queryError instanceof StockNotFoundError)
    ) {
      setShowAdvancedInput(true);
    }
  }, [quotaBlocked, isError, queryError]);

  // Sync URL query params if user navigates via deep link
  useEffect(() => {
    const qSym = searchParams.get('symbol')?.trim().toUpperCase();
    const qExch: Exchange = searchParams.get('exchange')?.toUpperCase() === 'CSE' ? 'CSE' : 'DSE';
    if (qSym && (qSym !== activeQuery.symbol || qExch !== activeQuery.exchange)) {
      setSymbolInput(qSym);
      setExchange(qExch);
      setOverrideAnalysis(null);
      setQuotaBlocked(false);
      setActiveQuery({ symbol: qSym, exchange: qExch });
    }
  }, [searchParams, activeQuery.symbol, activeQuery.exchange]);

  const submitSymbolAnalysis = async (rawSym: string, targetExchange: Exchange) => {
    const clean = rawSym.trim().toUpperCase();
    if (!clean) return;
    setSymbolInput(clean);
    setOverrideAnalysis(null);
    setActionFeedback(null);

    if (!isSubscribed && !canAnalyzeWithoutModal(clean)) {
      setQuotaBlocked(true);
      setAuthorizedKey('');
      setPendingAction({ type: 'live', symbol: clean, exchange: targetExchange });
      setActiveQuery({ symbol: clean, exchange: targetExchange });
      setSearchParams({ symbol: clean, exchange: targetExchange });
      openUpgradeModal(clean);
      return;
    }

    setQuotaBlocked(false);

    if (clean === activeQuery.symbol && targetExchange === activeQuery.exchange) {
      const allowed = await authorizeLiveSymbol(clean, targetExchange);
      if (allowed) {
        void refetch();
      }
      return;
    }

    setAuthorizedKey('');
    setActiveQuery({ symbol: clean, exchange: targetExchange });
    setSearchParams({ symbol: clean, exchange: targetExchange });
  };

  const handleAnalyzeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitSymbolAnalysis(symbolInput, exchange);
  };

  const handleFilesSelected = (list: FileList | File[]) => {
    const incoming = Array.from(list);
    setUploadError(null);
    setUploadedFiles((prev) => {
      const merged = [...prev, ...incoming].slice(0, 5);
      return merged;
    });
  };

  const handlePaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pasted: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const f = items[i].getAsFile();
        if (f) pasted.push(f);
      }
    }
    if (pasted.length > 0) {
      handleFilesSelected(pasted);
    }
  };

  const executeDocumentAnalysis = async (files: File[], sym: string, exch: Exchange, skipPrecheck = false) => {
    setUploadError(null);
    const cleanSym = sym.trim().toUpperCase() || 'STOCK';

    if (!skipPrecheck && !isSubscribed) {
      if (!canAnalyzeWithoutModal(cleanSym)) {
        setQuotaBlocked(true);
        setPendingAction({ type: 'document', files, symbol: cleanSym, exchange: exch });
        openUpgradeModal(cleanSym);
        return;
      }
      const quotaCheck = await authorizeSymbolAnalysis(cleanSym);
      if (!quotaCheck.allowed) {
        setQuotaBlocked(true);
        setPendingAction({ type: 'document', files, symbol: cleanSym, exchange: exch });
        openUpgradeModal(cleanSym);
        return;
      }
    }

    try {
      const res = await docMutation.mutateAsync({
        files,
        symbol: cleanSym,
        exchange: exch,
      });
      setQuotaBlocked(false);
      setOverrideAnalysis(res);
      if (res.symbol && res.symbol !== 'STOCK' && !symbolInput.trim()) {
        setSymbolInput(res.symbol);
      }
      setActionFeedback('ডকুমেন্ট OCR বিশ্লেষণ সম্পন্ন হয়েছে।');
    } catch (err) {
      if (err instanceof QuotaExceededError) {
        setQuotaBlocked(true);
        setPendingAction({ type: 'document', files, symbol: cleanSym, exchange: exch });
        openUpgradeModal(cleanSym);
        return;
      }
      setUploadError(err instanceof Error ? err.message : 'ডকুমেন্ট বিশ্লেষণ ব্যর্থ হয়েছে।');
    }
  };

  const handleDocumentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    if (uploadedFiles.length === 0) {
      setUploadError('অনুগ্রহ করে অন্তত একটি স্ক্রিনশট (PNG/JPG) অথবা PDF ফাইল যোগ করুন।');
      return;
    }
    await executeDocumentAnalysis(uploadedFiles, symbolInput.trim().toUpperCase() || 'STOCK', exchange);
  };

  const executeManualAnalysis = async (payload: ManualStockPayload, skipPrecheck = false) => {
    setManualError(null);

    if (!skipPrecheck && !isSubscribed) {
      if (!canAnalyzeWithoutModal(payload.symbol)) {
        setQuotaBlocked(true);
        setPendingAction({ type: 'manual', payload });
        openUpgradeModal(payload.symbol);
        return;
      }
      const quotaCheck = await authorizeSymbolAnalysis(payload.symbol);
      if (!quotaCheck.allowed) {
        setQuotaBlocked(true);
        setPendingAction({ type: 'manual', payload });
        openUpgradeModal(payload.symbol);
        return;
      }
    }

    try {
      const res = await manualMutation.mutateAsync(payload);
      setQuotaBlocked(false);
      setOverrideAnalysis(res);
      setActionFeedback('ম্যানুয়াল OHLCV বিশ্লেষণ সম্পন্ন হয়েছে।');
    } catch (err) {
      if (err instanceof QuotaExceededError) {
        setQuotaBlocked(true);
        setPendingAction({ type: 'manual', payload });
        openUpgradeModal(payload.symbol);
        return;
      }
      setManualError(err instanceof Error ? err.message : LIVE_FEED_WAITING_BN);
    }
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setManualError(null);
    const c = Number(manualClose);
    if (!Number.isFinite(c) || c <= 0) {
      setManualError('সর্বশেষ দর (Close / LTP) অবশ্যই শূন্যের চেয়ে বড় হতে হবে।');
      return;
    }

    const ycp = manualYcp.trim() ? Number(manualYcp) : c;
    const o = manualOpen.trim() ? Number(manualOpen) : ycp;
    const h = manualHigh.trim() ? Number(manualHigh) : Math.max(o, c);
    const l = manualLow.trim() ? Number(manualLow) : Math.min(o, c);
    const vol = manualVolume.trim() ? Number(manualVolume) : 100000;

    if (![o, h, l, c].every((n) => Number.isFinite(n) && n > 0)) {
      setManualError('Open, High, Low এবং Close প্রতিটি প্রদত্ত মান শূন্যের চেয়ে বড় হতে হবে।');
      return;
    }
    if (l > h || c < l || c > h) {
      setManualError("Close প্রাইস অবশ্যই Day's Low এবং Day's High-এর মধ্যে থাকতে হবে।");
      return;
    }

    await executeManualAnalysis({
      symbol: symbolInput.trim().toUpperCase() || 'STOCK',
      exchange,
      open_price: o,
      high_price: h,
      low_price: l,
      close_price: c,
      yesterday_close: ycp,
      volume: vol,
    });
  };

  // Auto-resume any blocked action as soon as user logs in / unlocks full access
  useEffect(() => {
    if (!isSubscribed || !pendingAction) return;
    setQuotaBlocked(false);
    const action = pendingAction;
    setPendingAction(null);
    if (action.type === 'live') {
      setSymbolInput(action.symbol);
      setExchange(action.exchange);
      setActiveQuery({ symbol: action.symbol, exchange: action.exchange });
      setAuthorizedKey(`${action.exchange}:${action.symbol}`);
      setSearchParams({
        symbol: action.symbol,
        exchange: action.exchange,
        ...(isPickBuyMode ? { pick: 'buy' } : {}),
      });
    } else if (action.type === 'manual') {
      void executeManualAnalysis(action.payload, true);
    } else if (action.type === 'document') {
      void executeDocumentAnalysis(action.files, action.symbol, action.exchange, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSubscribed, pendingAction]);

  const signalColorClass =
    currentAnalysis?.action_type === 'BUY'
      ? 'text-emerald-700'
      : currentAnalysis?.action_type === 'SELL'
        ? 'text-rose-700'
        : 'text-amber-700';

  const handleReportExport = async (format: ReportExportFormat) => {
    if (!currentAnalysis || isExporting) return;
    const capturedAt = new Date();
    setExportError(null);
    setExportTimestamp(formatExportTimestamp(capturedAt));
    setExportRefId(buildReportReferenceId(currentAnalysis.symbol, capturedAt));
    setExportingFormat(format);

    try {
      // Allow React to mount the off-screen 1200px desktop export container without touching the live UI.
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => resolve());
        });
      });
      const target = reportExportRef.current;
      if (!target) {
        throw new Error('Report export container is unavailable.');
      }
      const filename = await exportIsolatedReport({
        element: target,
        symbol: currentAnalysis.symbol,
        format,
        capturedAt,
      });
      setActionFeedback(
        format === 'png'
          ? `রিপোর্ট ছবি (${filename}) সেভ সম্পন্ন হয়েছে।`
          : `রিপোর্ট PDF (${filename}) সেভ সম্পন্ন হয়েছে।`
      );
    } catch (err) {
      console.error('Report export failed:', err);
      setExportError('রিপোর্ট এক্সপোর্ট করতে সমস্যা হয়েছে। অনুগ্রহ করে পুনরায় চেষ্টা করুন।');
    } finally {
      setExportingFormat(null);
    }
  };

  const cleanUrlSym = symbolInput.trim().toUpperCase();
  const dseCompanyUrl = cleanUrlSym
    ? `https://www.dsebd.org/company/${encodeURIComponent(cleanUrlSym)}`
    : 'https://www.dsebd.org/';
  const cseCompanyUrl = cleanUrlSym
    ? `https://www.cse.com.bd/company/companydetails/${encodeURIComponent(cleanUrlSym)}`
    : 'https://www.cse.com.bd/market/current_price';

  return (
    <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1 space-y-6">
      {/* Unified Smart Search Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              DSE ও CSE কোয়ান্টিটেটিভ স্টক অ্যানালাইজার
            </h1>
            <p className="text-slate-500 text-sm mt-0.5">
              ট্রেডিং কোড, কোম্পানির নাম বা সেক্টর লিখে খুঁজুন—পাবলিক DSE/CSE ডেটা থেকে ১৭-ফিচার গাণিতিক মডেল ও ২০-ইন্ডিকেটর টেকনিক্যাল অ্যানালিটিক্স দেখুন (শিক্ষামূলক রিসার্চ টুল)।
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAdvancedInput((prev) => !prev)}
            className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap self-start sm:self-center cursor-pointer"
          >
            {showAdvancedInput ? 'ডকুমেন্ট / ম্যানুয়াল প্যানেল লুকান' : 'ডকুমেন্ট OCR বা ম্যানুয়াল OHLCV দিন →'}
          </button>
        </div>

        <form onSubmit={handleAnalyzeSubmit} className="flex flex-col md:flex-row gap-3">
          <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0">
            {(['DSE', 'CSE'] as Exchange[]).map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setExchange(ex)}
                className={`px-5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  exchange === ex
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {ex}
              </button>
            ))}
          </div>

          <StockSearchAutocomplete
            value={symbolInput}
            onChange={setSymbolInput}
            onSelect={(sym) => void submitSymbolAnalysis(sym, exchange)}
          />

          <button
            type="submit"
            disabled={isFetching || isAuthorizingQuota}
            className="bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-semibold px-7 py-2.5 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isFetching || isAuthorizingQuota ? 'বিশ্লেষণ চলছে...' : 'টেকনিক্যাল বিশ্লেষণ দেখুন'}
          </button>
        </form>

        {/* Server-Enforced 24-Hour Free Trial Quota Status Banner */}
        <FreeQuotaBanner
          isSubscribed={isSubscribed}
          remaining={remaining}
          liveResetSeconds={liveResetSeconds}
          onOpenPaywall={() => openUpgradeModal(symbolInput.trim() || undefined)}
        />
      </section>

      {/* Optional Multi-File OCR & Manual OHLCV Panel */}
      {showAdvancedInput && (
        <section
          onPaste={handlePaste}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
        >
          {!isQuotaBlocked &&
            isError &&
            !currentAnalysis &&
            (queryError instanceof DataUnavailableError || queryError instanceof StockNotFoundError) && (
              <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-lg px-4 py-3 text-xs sm:text-sm font-semibold">
                {queryError instanceof DataUnavailableError ? queryError.message : DATA_UNAVAILABLE_BN}
              </div>
            )}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                স্ক্রিনশট / PDF Vision OCR এবং ম্যানুয়াল OHLCV ইনপুট
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                অফিশিয়াল DSE/CSE পেজ থেকে স্ক্রিনশট পেস্ট (Ctrl+V / Cmd+V), PDF আপলোড বা সরাসরি বাজার দর দিন।
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <a
                href={dseCompanyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                <span>DSE পেজ</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={cseCompanyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold"
              >
                <span>CSE পেজ</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* Method 1: Multi-file Screenshot/PDF OCR */}
          <form onSubmit={handleDocumentSubmit} className="space-y-4">
            <div className="text-sm font-bold text-slate-900">
              পদ্ধতি ১: একাধিক স্ক্রিনশট (PNG/JPG/WEBP) বা PDF আপলোড করুন (সর্বোচ্চ ৫টি, প্রতি ফাইল ৫MB)
            </div>
            <label
              htmlFor="ocr-file-input"
              className="flex flex-col items-center justify-center w-full min-h-[120px] border-2 border-dashed border-slate-300 hover:border-blue-600 rounded-xl bg-slate-50 cursor-pointer transition-colors p-4 text-center"
            >
              <FileUp className="w-6 h-6 text-blue-700 mb-2" />
              <span className="text-sm font-semibold text-slate-800">
                ক্লিক করে ফাইল বাছাই করুন অথবা এখানে স্ক্রিনশট পেস্ট (Ctrl+V / Cmd+V) করুন
              </span>
              <span className="text-xs text-slate-500 mt-1">PDF, PNG, JPG, WEBP সমর্থিত</span>
              <span className="text-[11px] text-amber-800 mt-1 font-medium">
                প্রাইভেসি সতর্কতা: কেবল শেয়ারের বাজার দরের পাবলিক স্ক্রিনশট/PDF দিন—কখনোই ব্যক্তিগত NID, ব্যাংক স্টেটমেন্ট বা BO/CDBL নথি আপলোড করবেন না।
              </span>
              <input
                id="ocr-file-input"
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,.pdf,application/pdf"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>

            {uploadedFiles.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {uploadedFiles.map((file, idx) => (
                  <div
                    key={`${file.name}-${idx}`}
                    className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800 truncate">{file.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono-num">
                        {(file.size / 1024).toFixed(1)} KB
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setUploadedFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Remove ${file.name}`}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {docMutation.isPending && (
              <div className="flex items-center gap-2.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-3.5 py-2.5">
                <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                <span>স্ক্রিনশট/PDF থেকে বাজার দর সংগ্রহ ও ১৭-ফিচার XGBoost বিশ্লেষণ চলছে (সর্বোচ্চ ৩৫ সেকেন্ড)...</span>
              </div>
            )}

            {uploadError && (
              <div className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5">
                {uploadError}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={docMutation.isPending}
                className="px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {docMutation.isPending ? 'OCR বিশ্লেষণ চলছে...' : 'আপলোড করা ফাইল বিশ্লেষণ করুন'}
              </button>
            </div>
          </form>

          {/* Method 2: Manual OHLCV Form */}
          <form onSubmit={handleManualSubmit} className="pt-5 border-t border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <div className="text-sm font-bold text-slate-900">
                পদ্ধতি ২: Current Market Information (বর্তমান দর বা ম্যানুয়াল OHLCV ইনপুট)
              </div>
              <span className="text-[11px] text-slate-500">
                কেবল Close / LTP দিলেই বিশ্লেষণ হবে; চাইলে পূর্ণ OHLCV দিতে পারেন
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Open Price</label>
                <input
                  type="number"
                  step="0.01"
                  value={manualOpen}
                  onChange={(e) => setManualOpen(e.target.value)}
                  placeholder="215.0"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Day's High</label>
                <input
                  type="number"
                  step="0.01"
                  value={manualHigh}
                  onChange={(e) => setManualHigh(e.target.value)}
                  placeholder="221.5"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Day's Low</label>
                <input
                  type="number"
                  step="0.01"
                  value={manualLow}
                  onChange={(e) => setManualLow(e.target.value)}
                  placeholder="213.8"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Close / LTP *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={manualClose}
                  onChange={(e) => setManualClose(e.target.value)}
                  placeholder="220.4"
                  className="w-full bg-slate-50 border border-blue-400 rounded-lg px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Yesterday Close</label>
                <input
                  type="number"
                  step="0.01"
                  value={manualYcp}
                  onChange={(e) => setManualYcp(e.target.value)}
                  placeholder="214.2"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Volume</label>
                <input
                  type="number"
                  min="0"
                  value={manualVolume}
                  onChange={(e) => setManualVolume(e.target.value)}
                  placeholder="100000"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono-num"
                />
              </div>
            </div>

            {manualError && (
              <div className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5">
                {manualError}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={manualMutation.isPending}
                className="px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {manualMutation.isPending ? 'গণনা চলছে...' : 'ML ও ২০-ইন্ডিকেটর অ্যানালাইজ করুন'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Visible Research & Self-Risk Disclaimer when report card is not yet rendered */}
      {!currentAnalysis && <SelfRiskDisclaimerBanner />}

      {/* Results Dashboard */}
      {isQuotaBlocked ? (
        <div className="bg-white border border-amber-300 rounded-xl p-8 sm:p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-extrabold text-slate-900">
              আজকের ২টি ফ্রি অ্যানালিটিক্স স্ক্যান শেষ হয়েছে!
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 max-w-xl mx-auto leading-relaxed">
              অপেক্ষা না করে এখনই আনলিমিটেড কোয়ান্টিটেটিভ স্ক্রিনার স্ক্যান
              {totalQualifyingSignals > 0
                ? ` (${toBanglaDigits(totalQualifyingSignals)}টি স্ক্রিনার ম্যাচ সহ)`
                : ''}
              , ২০-ইন্ডিকেটর টেকনিক্যাল ড্যাশবোর্ড ও ডাউনলোডযোগ্য PDF/PNG রিসার্চ রিপোর্ট আনলক করতে সফটওয়্যার সাবস্ক্রিপশন নিন।
            </p>
            <p className="text-[11px] text-slate-500 max-w-xl mx-auto leading-relaxed">
              সফটওয়্যার ও অ্যানালাইসিস ড্যাশবোর্ড অ্যাক্সেস ফি (SaaS Tool Access Fee): এটি কোনো বিনিয়োগ পরামর্শ বা নিশ্চিত মুনাফার ফি নয়; আমরা কখনোই আপনার BO অ্যাকাউন্ট, CDBL বা আমানত অ্যাক্সেস করি না। আপনার বিনিয়োগ সিদ্ধান্ত ও আর্থিক ঝুঁকি সম্পূর্ণভাবে আপনার নিজস্ব।
            </p>
          </div>
          <button
            type="button"
            onClick={() => openUpgradeModal(activeQuery.symbol || undefined)}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-bold cursor-pointer"
          >
            <span>সাবস্ক্রিপশন কিনুন / Unlock Full Access</span>
          </button>
        </div>
      ) : !activeQuery.symbol && !currentAnalysis ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2.5">
          <p className="text-sm font-bold text-slate-900">
            লাইভ DSE / CSE কোয়ান্টিটেটিভ বিশ্লেষণ শুরু করুন
          </p>
          <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
            উপরের সার্চ বারে যেকোনো কোম্পানির কোড, নাম বা সেক্টর লিখে নির্বাচন করুন এবং “টেকনিক্যাল বিশ্লেষণ দেখুন” বাটনে ক্লিক করুন।
          </p>
        </div>
      ) : (isFetching || isAuthorizingQuota) && !currentAnalysis ? (
        <div className="bg-white border border-blue-200 rounded-xl p-8 sm:p-10 text-center space-y-5">
          <div className="w-10 h-10 border-4 border-blue-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <div className="space-y-1.5">
            <p className="text-sm sm:text-base font-bold text-slate-900">
              {activeQuery.symbol} ({activeQuery.exchange}) — কোয়ান্টিটেটিভ AI বিশ্লেষণ চলছে
              {elapsedSec > 0 ? ` (${toBanglaDigits(elapsedSec)} সে.)` : ''}
            </p>
            <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
              {failureCount > 0 || elapsedSec >= 6
                ? 'ক্লাউড AI ইঞ্জিন ও DSE/CSE ডেটা ফিড সংযোগ তৈরি হচ্ছে—অনুগ্রহ করে কয়েক সেকেন্ড অপেক্ষা করুন, ফলাফল স্বয়ংক্রিয়ভাবে প্রদর্শিত হবে।'
                : LIVE_FEED_WAITING_BN}
            </p>
          </div>
          <div className="max-w-md mx-auto grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] font-semibold">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 px-3 py-2">
              ১. লাইভ / ক্লোজিং OHLCV
            </div>
            <div
              className={`rounded-lg border px-3 py-2 ${
                elapsedSec >= 2
                  ? 'border-blue-200 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-slate-50 text-slate-500'
              }`}
            >
              ২. XGBoost + ২০ সূচক
            </div>
            <div
              className={`rounded-lg border px-3 py-2 ${
                elapsedSec >= 4
                  ? 'border-blue-200 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-slate-50 text-slate-500'
              }`}
            >
              ৩. বাংলা রিসার্চ রিপোর্ট
            </div>
          </div>
        </div>
      ) : isError && !currentAnalysis ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-8 text-center space-y-4">
          {queryError instanceof DataUnavailableError || queryError instanceof StockNotFoundError ? (
            <>
              <p className="text-sm sm:text-base font-bold text-slate-900">
                {queryError instanceof DataUnavailableError ? queryError.message : DATA_UNAVAILABLE_BN}
              </p>
              <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
                {activeQuery.symbol} ({activeQuery.exchange})-এর জন্য উপরের ম্যানুয়াল প্যানেলে বর্তমান দর (Close / LTP) বা OHLCV দিয়ে তাৎক্ষণিক AI বিশ্লেষণ পান অথবা পুনরায় চেষ্টা করুন।
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void refetch()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>আবার যাচাই করুন</span>
                </button>
                {!showAdvancedInput && (
                  <button
                    type="button"
                    onClick={() => setShowAdvancedInput(true)}
                    className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer"
                  >
                    ম্যানুয়াল দর / OHLCV ইনপুট খুলুন
                  </button>
                )}
              </div>
            </>
          ) : null}
        </div>
      ) : currentAnalysis ? (
        <div className="space-y-6">
          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>
                উৎস: <strong className="text-slate-800">{currentAnalysis.data_source}</strong>
              </span>
              {currentAnalysis.is_stale && (
                <span className="inline-flex items-center text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                  সর্বশেষ ক্লোজিং/ক্যাশ ব্যাকআপ
                </span>
              )}
              {!currentAnalysis.is_stale && isClosedMarketLockWindow() && (
                <span className="inline-flex items-center text-[11px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                  ক্লোজিং সেশন লকড (সকাল ১০টা BST পর্যন্ত)
                </span>
              )}
              {isLiveRefreshing && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  <span>লাইভ আপডেট সিঙ্ক হচ্ছে...</span>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <WatchlistButton ticker={currentAnalysis.symbol} />
              <ReportExportMenu
                exportingFormat={exportingFormat}
                onExport={(fmt) => void handleReportExport(fmt)}
              />
              <Link
                to={`/market?symbol=${encodeURIComponent(currentAnalysis.symbol)}&exchange=${currentAnalysis.exchange}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>ক্যান্ডেলস্টিক চার্টে দেখুন</span>
              </Link>
            </div>
          </div>

          {actionFeedback && (
            <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-xs font-semibold">
              <Check className="w-4 h-4 shrink-0" />
              <span>{actionFeedback}</span>
            </div>
          )}

          {exportError && (
            <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-3 text-xs font-semibold">
              {exportError}
            </div>
          )}

          {/* Live Visible Report Container (never mutated during export so mobile UI stays stable) */}
          <div className="space-y-6">
            <StockReportBody
              analysis={currentAnalysis}
              signalColorClass={signalColorClass}
            />
          </div>

          {/* Dedicated Off-Screen 1280px Stage + 1200px Desktop Clone for Consistent PNG/PDF Capture */}
          {isExporting &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                aria-hidden="true"
                style={{
                  position: 'fixed',
                  top: 0,
                  left: '-10000px',
                  width: '1280px',
                  minWidth: '1280px',
                  maxWidth: '1280px',
                  pointerEvents: 'none',
                  zIndex: -1,
                }}
              >
                <div
                  ref={reportExportRef}
                  data-export-offscreen="true"
                  className="export-mode space-y-5 bg-slate-50 p-6 rounded-2xl border border-slate-200"
                  style={{
                    width: '1200px',
                    minWidth: '1200px',
                    maxWidth: '1200px',
                    boxSizing: 'border-box',
                  }}
                >
                  <ReportExportHeader
                    symbol={currentAnalysis.symbol}
                    exchange={currentAnalysis.exchange}
                    refId={exportRefId}
                    timestamp={exportTimestamp}
                  />

                  <StockReportBody
                    analysis={currentAnalysis}
                    signalColorClass={signalColorClass}
                    forceExpandVotes={true}
                  />

                  <ReportExportFooter refId={exportRefId} timestamp={exportTimestamp} />
                </div>
              </div>,
              document.body
            )}

          {/* WhatsApp Discussion Banner (Strictly Outside Export Wrapper) */}
          <WhatsAppReportBanner />

          {/* Price Movement Chart */}
          <section className="bg-white border border-slate-200 p-6 rounded-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold text-slate-900">
                প্রাইস মুভমেন্ট চার্ট — {currentAnalysis.symbol} (BDT)
              </h2>
              <span className="text-xs text-slate-500 font-mono-num">
                {currentAnalysis.chart_history.length} সেশন
              </span>
            </div>
            <PriceMovementChart
              symbol={currentAnalysis.symbol}
              history={currentAnalysis.chart_history}
            />
          </section>
        </div>
      ) : null}
    </main>
  );
}
