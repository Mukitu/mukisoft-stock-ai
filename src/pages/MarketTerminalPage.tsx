import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2, Lock, RefreshCw, RotateCcw } from 'lucide-react';
import type { Exchange, TerminalTimeframe } from '../types/market';
import { useBstMarketClock, useMarketTerminalHistory } from '../hooks/useMarketQueries';
import { useFreeQuota } from '../hooks/useFreeQuota';
import { isSymbolAlreadyUnlocked } from '../services/quotaService';
import { StockSearchAutocomplete } from '../components/common/StockSearchAutocomplete';
import { SelfRiskDisclaimerBanner } from '../components/common/SelfRiskDisclaimerBanner';
import { LiveSyncBadge } from '../components/common/LiveSyncBadge';
import { WatchlistButton } from '../components/watchlist/WatchlistButton';
import { useAuth } from '../context/AuthContext';
import {
  TradingViewTerminal,
  type TerminalIndicatorToggles,
} from '../components/charts/TradingViewTerminal';
import { buildStructuredBanglaReport, toBanglaDigits } from '../utils/quantConsensus';
import { buildTimeframeOhlcv } from '../utils/chartTimeframes';
import { formatBstTimestamp } from '../utils/bdMarketSession';
import { LIVE_FEED_WAITING_BN } from '../services/apiClient';

const DEFAULT_MARKET_SYMBOL = 'SQURPHARMA';
const TIMEFRAME_OPTIONS: { value: TerminalTimeframe; label: string; desc: string }[] = [
  { value: '1m', label: '1m', desc: 'ইন্ট্রাডে' },
  { value: '1D', label: '1D', desc: 'দৈনিক' },
  { value: '1W', label: '1W', desc: 'সাপ্তাহিক' },
];

export function MarketTerminalPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSymbol = (searchParams.get('symbol') || '').trim().toUpperCase();
  const initialExchange: Exchange = searchParams.get('exchange')?.toUpperCase() === 'CSE' ? 'CSE' : 'DSE';

  const { openUpgradeModal } = useAuth();
  const {
    quota,
    isSubscribed,
    authorizeSymbolAnalysis,
    canAnalyzeWithoutModal,
  } = useFreeQuota();

  const [exchange, setExchange] = useState<Exchange>(initialExchange);
  const [symbol, setSymbol] = useState<string>(() => {
    if (initialSymbol) return initialSymbol;
    return quota.symbols[0] || DEFAULT_MARKET_SYMBOL;
  });
  const [searchQuery, setSearchQuery] = useState<string>(() => {
    if (initialSymbol) return initialSymbol;
    return quota.symbols[0] || DEFAULT_MARKET_SYMBOL;
  });
  const latestSearchRef = useRef<string>(initialSymbol || quota.symbols[0] || DEFAULT_MARKET_SYMBOL);
  const attemptedConsumeRef = useRef<string>('');
  const [timeframe, setTimeframe] = useState<TerminalTimeframe>('1D');
  const [resetCounter, setResetCounter] = useState(0);
  const [pendingReportRedirect, setPendingReportRedirect] = useState(false);
  const [isCheckingReportQuota, setIsCheckingReportQuota] = useState(false);

  // All technical indicators start OFF by default for a clean pure candlestick chart
  const [toggles, setToggles] = useState<TerminalIndicatorToggles>({
    sma: false,
    ema: false,
    bb: false,
    vol: false,
    rsi: false,
  });

  // Sync URL query params when navigating to /market?symbol=...&exchange=...
  useEffect(() => {
    const qSym = (searchParams.get('symbol') || '').trim().toUpperCase();
    const qExch: Exchange = searchParams.get('exchange')?.toUpperCase() === 'CSE' ? 'CSE' : 'DSE';
    if (qSym && (qSym !== symbol || qExch !== exchange)) {
      setSymbol(qSym);
      setExchange(qExch);
      setSearchQuery(qSym);
      latestSearchRef.current = qSym;
    }
  }, [searchParams, symbol, exchange]);

  // Share the same 2-free-stock quota for AI signals on /market
  const isSymbolUnlocked =
    isSubscribed || (Boolean(symbol) && isSymbolAlreadyUnlocked(quota, symbol));
  const isAiLocked = Boolean(symbol) && !isSymbolUnlocked;

  useEffect(() => {
    if (!symbol || isSubscribed) return;
    if (isSymbolAlreadyUnlocked(quota, symbol)) return;
    if (!canAnalyzeWithoutModal(symbol)) return;
    if (attemptedConsumeRef.current === symbol) return;
    attemptedConsumeRef.current = symbol;
    void authorizeSymbolAnalysis(symbol);
  }, [symbol, isSubscribed, quota, canAnalyzeWithoutModal, authorizeSymbolAnalysis]);

  const sessionState = useBstMarketClock();
  const {
    data: analysis,
    isFetching,
    isLiveRefreshing,
    isError,
    error: queryError,
    dataUpdatedAt,
    refetch,
  } = useMarketTerminalHistory(symbol, exchange, symbol.length > 0, timeframe === '1m');

  const lastUpdatedLabel = dataUpdatedAt ? formatBstTimestamp(new Date(dataUpdatedAt)) : undefined;

  const report = analysis ? buildStructuredBanglaReport(analysis) : null;

  const timeframeOhlcv = useMemo(
    () =>
      buildTimeframeOhlcv(
        analysis?.chart_history || [],
        timeframe,
        symbol,
        analysis?.current_price,
        analysis?.intraday_history
      ),
    [analysis, timeframe, symbol]
  );

  const updateSelection = (nextSym: string, nextExch: Exchange) => {
    const clean = nextSym.trim().toUpperCase();
    if (!clean) return;
    setSymbol(clean);
    setExchange(nextExch);
    setSearchQuery(clean);
    latestSearchRef.current = clean;
    setSearchParams({ symbol: clean, exchange: nextExch });
  };

  const commitSearchSymbol = (raw: string) => {
    const clean = raw.trim().toUpperCase();
    if (!clean) return;
    updateSelection(clean, exchange);
  };

  const handleOpenFullAnalyzer = async () => {
    const targetSym = symbol.trim().toUpperCase();
    if (!targetSym) return;

    if (isSubscribed || isSymbolAlreadyUnlocked(quota, targetSym)) {
      navigate(`/analyzer?symbol=${encodeURIComponent(targetSym)}&exchange=${exchange}`);
      return;
    }

    if (!canAnalyzeWithoutModal(targetSym)) {
      setPendingReportRedirect(true);
      openUpgradeModal(targetSym);
      return;
    }

    setIsCheckingReportQuota(true);
    try {
      const check = await authorizeSymbolAnalysis(targetSym);
      if (!check.allowed) {
        setPendingReportRedirect(true);
        openUpgradeModal(targetSym);
        return;
      }
      navigate(`/analyzer?symbol=${encodeURIComponent(targetSym)}&exchange=${exchange}`);
    } finally {
      setIsCheckingReportQuota(false);
    }
  };

  useEffect(() => {
    if (isSubscribed && pendingReportRedirect && symbol) {
      setPendingReportRedirect(false);
      navigate(`/analyzer?symbol=${encodeURIComponent(symbol)}&exchange=${exchange}`);
    }
  }, [isSubscribed, pendingReportRedirect, symbol, exchange, navigate]);

  const toggleKey = (key: keyof TerminalIndicatorToggles) => {
    setToggles((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const indicatorButtons: { key: keyof TerminalIndicatorToggles; label: string }[] = [
    { key: 'sma', label: 'SMA (20)' },
    { key: 'ema', label: 'EMA (20)' },
    { key: 'bb', label: 'Bollinger (20,2)' },
    { key: 'vol', label: 'Volume' },
    { key: 'rsi', label: 'RSI (14)' },
  ];

  return (
    <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 flex-1 space-y-5">
      {/* Toolbar: Unified Smart Search Bar, Exchange Toggle, Timeframe & Indicators */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        {/* Exchange Toggle + Unified Autocomplete Search Box + Action Buttons */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            commitSearchSymbol(latestSearchRef.current || searchQuery);
          }}
          className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center"
        >
          <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0">
            {(['DSE', 'CSE'] as Exchange[]).map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => updateSelection(symbol, ex)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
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
            value={searchQuery}
            onChange={(v) => {
              const upper = v.toUpperCase();
              latestSearchRef.current = upper;
              setSearchQuery(upper);
            }}
            onSelect={(sym) => commitSearchSymbol(sym)}
          />

          <button
            type="submit"
            disabled={!searchQuery.trim()}
            className="shrink-0 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold py-3 px-4 rounded-xl transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
          >
            চার্ট দেখুন
          </button>

          <button
            type="button"
            disabled={!symbol || isCheckingReportQuota}
            onClick={() => void handleOpenFullAnalyzer()}
            className="shrink-0 text-center bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold py-3 px-5 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            {isCheckingReportQuota ? 'যাচাই হচ্ছে...' : 'কোয়ান্টিটেটিভ রিপোর্ট →'}
          </button>
        </form>

        {/* Timeframe & Indicator Toggle Bar */}
        <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            {/* Timeframe Selector (1m, 1D, 1W) */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">টাইমফ্রেম:</span>
              <div
                role="group"
                aria-label="Chart Timeframe"
                className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200"
              >
                {TIMEFRAME_OPTIONS.map((tf) => {
                  const active = timeframe === tf.value;
                  return (
                    <button
                      key={tf.value}
                      type="button"
                      onClick={() => setTimeframe(tf.value)}
                      aria-pressed={active}
                      title={`${tf.label} (${tf.desc})`}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-700 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tf.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Indicator Pills (OFF by default) */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-600 mr-1">ইন্ডিকেটর:</span>
              {indicatorButtons.map((btn) => {
                const active = toggles[btn.key];
                return (
                  <button
                    key={btn.key}
                    type="button"
                    onClick={() => toggleKey(btn.key)}
                    aria-pressed={active}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-500 border-slate-200 hover:text-slate-800'
                    }`}
                  >
                    {active ? 'ON' : 'OFF'} · {btn.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {symbol && <WatchlistButton ticker={symbol} variant="compact" />}
            <button
              type="button"
              onClick={() => setResetCounter((c) => c + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Zoom</span>
            </button>
          </div>
        </div>
      </section>

      {/* Live Metrics Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 p-4 rounded-xl">
          <div className="text-[11px] text-slate-500">নির্বাচিত পেয়ার</div>
          <div className="text-base font-bold text-blue-700 mt-0.5 truncate">
            {symbol ? `${symbol} / BDT (${exchange})` : 'কোম্পানি বাছাই করুন'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 p-4 rounded-xl">
          <div className="text-[11px] text-slate-500">বর্তমান দর</div>
          <div className="text-base font-bold text-slate-900 font-mono-num mt-0.5">
            {analysis ? `৳ ${analysis.current_price.toFixed(2)}` : isFetching ? 'সংগ্রহ হচ্ছে...' : '—'}
          </div>
        </div>
        <div className="relative overflow-hidden bg-white border border-slate-200 p-4 rounded-xl">
          <div
            aria-hidden={isAiLocked}
            className={isAiLocked ? 'blur-sm select-none pointer-events-none' : ''}
          >
            <div className="text-[11px] text-slate-500">টেকনিক্যাল কনসেনসাস</div>
            <div
              className={`text-sm font-bold mt-1 truncate ${
                analysis?.action_type === 'BUY'
                  ? 'text-emerald-700'
                  : analysis?.action_type === 'SELL'
                    ? 'text-rose-700'
                    : 'text-amber-700'
              }`}
            >
              {analysis ? analysis.signal : '—'}
            </div>
            {analysis && (
              <div className="text-[11px] font-semibold text-slate-600 mt-1 font-mono-num">
                {toBanglaDigits(analysis.bull_votes)}/{toBanglaDigits(analysis.total_votes)} পজিটিভ সূচক · মডেল স্কোর {analysis.confidence.toFixed(1)}%
              </div>
            )}
          </div>
          {isAiLocked && (
            <button
              type="button"
              onClick={() => {
                setPendingReportRedirect(false);
                openUpgradeModal(symbol || undefined);
              }}
              aria-label="টেকনিক্যাল কনসেনসাস আনলক করতে সাবস্ক্রাইব করুন"
              className="absolute inset-0 bg-white/55 backdrop-blur-[2px] flex items-center justify-center p-2 cursor-pointer hover:bg-white/40 transition-colors"
            >
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/90 text-white text-[11px] font-bold shadow-xs">
                <Lock className="w-3 h-3 text-amber-300 shrink-0" />
                <span>আনলক করুন</span>
              </span>
            </button>
          )}
        </div>
        <div className="relative overflow-hidden bg-white border border-slate-200 p-4 rounded-xl">
          <div
            aria-hidden={isAiLocked}
            className={isAiLocked ? 'blur-sm select-none pointer-events-none' : ''}
          >
            <div className="text-[11px] text-slate-500">মডেল রেফারেন্স রেজিস্ট্যান্স (R1)</div>
            <div className="text-base font-bold text-emerald-700 font-mono-num mt-0.5">
              {analysis ? `৳ ${analysis.target_price.toFixed(2)}` : '—'}
            </div>
          </div>
          {isAiLocked && (
            <button
              type="button"
              onClick={() => {
                setPendingReportRedirect(false);
                openUpgradeModal(symbol || undefined);
              }}
              aria-label="রেজিস্ট্যান্স (R1) আনলক করতে সাবস্ক্রাইব করুন"
              className="absolute inset-0 bg-white/55 backdrop-blur-[2px] flex items-center justify-center p-2 cursor-pointer hover:bg-white/40 transition-colors"
            >
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/90 text-white text-[11px] font-bold shadow-xs">
                <Lock className="w-3 h-3 text-amber-300 shrink-0" />
                <span>আনলক করুন</span>
              </span>
            </button>
          )}
        </div>
        <div className="relative overflow-hidden bg-white border border-slate-200 p-4 rounded-xl col-span-2 sm:col-span-1">
          <div
            aria-hidden={isAiLocked}
            className={isAiLocked ? 'blur-sm select-none pointer-events-none' : ''}
          >
            <div className="text-[11px] text-slate-500">টেকনিক্যাল সাপোর্ট / ঝুঁকি সীমা (S1)</div>
            <div className="text-base font-bold text-rose-700 font-mono-num mt-0.5">
              {analysis ? `৳ ${analysis.stop_loss.toFixed(2)}` : '—'}
            </div>
          </div>
          {isAiLocked && (
            <button
              type="button"
              onClick={() => {
                setPendingReportRedirect(false);
                openUpgradeModal(symbol || undefined);
              }}
              aria-label="সাপোর্ট (S1) আনলক করতে সাবস্ক্রাইব করুন"
              className="absolute inset-0 bg-white/55 backdrop-blur-[2px] flex items-center justify-center p-2 cursor-pointer hover:bg-white/40 transition-colors"
            >
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/90 text-white text-[11px] font-bold shadow-xs">
                <Lock className="w-3 h-3 text-amber-300 shrink-0" />
                <span>আনলক করুন</span>
              </span>
            </button>
          )}
        </div>
      </section>

      {/* Main TradingView Candlestick + Synced RSI Terminal */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
          <div className="flex flex-wrap items-center gap-3">
            <strong className="text-slate-900">
              {symbol
                ? `${symbol} (${exchange}) — Technical Candlestick Terminal`
                : 'DSE / CSE Technical Candlestick Terminal'}
            </strong>
            {timeframeOhlcv.length > 0 && (
              <span className="text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                {timeframe} · {toBanglaDigits(timeframeOhlcv.length)} ক্যান্ডেল
              </span>
            )}
            <LiveSyncBadge
              isLive={sessionState.isLive}
              isSyncing={isFetching || isLiveRefreshing}
              isError={isError}
              isStale={Boolean(analysis?.is_stale)}
              lastUpdated={lastUpdatedLabel}
            />
            {analysis?.is_stale && (
              <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                সর্বশেষ ক্লোজিং ক্যাশ
              </span>
            )}
            {toggles.sma && <span className="text-amber-600 font-semibold">SMA(20)</span>}
            {toggles.ema && <span className="text-sky-600 font-semibold">EMA(20)</span>}
            {toggles.bb && <span className="text-purple-600 font-semibold">BB(20,2)</span>}
          </div>
          <span>মাউস হুইল দিয়ে জুম ও ড্র্যাগ করে স্ক্রল করুন</span>
        </div>

        {!symbol ? (
          <div className="py-16 text-center text-sm text-slate-600">
            লাইভ ক্যান্ডেলস্টিক চার্ট ও সূচক দেখতে উপরের তালিকা থেকে একটি কোম্পানি নির্বাচন করুন।
          </div>
        ) : isFetching && !analysis ? (
          <div className="py-16 text-center space-y-3">
            <Loader2 className="w-8 h-8 text-blue-700 animate-spin mx-auto" />
            <p className="text-sm font-semibold text-slate-800">{LIVE_FEED_WAITING_BN}</p>
            <p className="text-xs text-slate-500">
              {symbol} ({exchange})-এর পূর্ণ ঐতিহাসিক ক্যান্ডেলস্টিক OHLCV ডেটা লোড হচ্ছে...
            </p>
          </div>
        ) : isError && !analysis ? (
          <div className="py-14 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-800">
              {queryError instanceof Error ? queryError.message : LIVE_FEED_WAITING_BN}
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>আবার চেষ্টা করুন</span>
            </button>
          </div>
        ) : timeframe === '1m' && timeframeOhlcv.length === 0 ? (
          <div className="py-16 px-4 text-center space-y-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70">
            <p className="text-sm font-bold text-slate-900">
              {symbol} ({exchange}) — এখনো লাইভ ১-মিনিট ইন্ট্রাডে টিক জমা হয়নি
            </p>
            <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
              আমরা কখনোই কাল্পনিক বা র‍্যান্ডম ক্যান্ডেল দেখাই না। লাইভ ট্রেডিং সেশন (রবি–বৃহঃ, সকাল ১০:০০–দুপুর ২:৩০ BST) চলাকালে প্রকৃত ১-মিনিট OHLCV টিক এখানে স্বয়ংক্রিয়ভাবে যুক্ত হবে।
            </p>
            <button
              type="button"
              onClick={() => setTimeframe('1D')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
            >
              <span>দৈনিক (1D) ক্যান্ডেলস্টিক চার্ট দেখুন</span>
            </button>
          </div>
        ) : (
          <TradingViewTerminal
            ohlcv={timeframeOhlcv}
            toggles={toggles}
            timeframe={timeframe}
            symbol={symbol}
            resetSignal={resetCounter}
          />
        )}
      </section>

      {/* Quick Bangla AI Summary */}
      {report && analysis && (
        <section className="relative overflow-hidden bg-white border border-slate-200 p-6 rounded-xl">
          <div
            aria-hidden={isAiLocked}
            className={`flex flex-col md:flex-row md:items-center justify-between gap-5 ${
              isAiLocked ? 'blur-sm select-none pointer-events-none' : ''
            }`}
          >
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-blue-700">
                {report.consensusVerdictLine}
              </div>
              <h2 className="text-base font-bold text-slate-900">{report.decisionTitle}</h2>
              <p className="text-sm text-slate-700 leading-relaxed">{report.decisionSummary}</p>
              <p className="text-xs text-slate-600">{report.pivotNote}</p>
              <p className="text-xs text-slate-600">{report.actionNote}</p>
            </div>
            <button
              type="button"
              disabled={isCheckingReportQuota}
              onClick={() => void handleOpenFullAnalyzer()}
              className="shrink-0 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold px-6 py-3 rounded-xl transition-colors text-center whitespace-nowrap cursor-pointer"
            >
              {isCheckingReportQuota ? 'যাচাই হচ্ছে...' : 'বিস্তারিত অ্যানালাইজারে যান'}
            </button>
          </div>
          {isAiLocked && (
            <button
              type="button"
              onClick={() => {
                setPendingReportRedirect(false);
                openUpgradeModal(symbol || undefined);
              }}
              aria-label="রিসার্চ সারসংক্ষেপ আনলক করতে সাবস্ক্রাইব করুন"
              className="absolute inset-0 bg-white/60 backdrop-blur-[2px] flex items-center justify-center p-4 text-center cursor-pointer hover:bg-white/50 transition-colors"
            >
              <span className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-bold shadow-sm">
                <Lock className="w-4 h-4 text-amber-300 shrink-0" />
                <span>আজকের ২টি ফ্রি স্ক্যান শেষ • সফটওয়্যার অ্যাক্সেস আনলক করুন</span>
              </span>
            </button>
          )}
        </section>
      )}

      <SelfRiskDisclaimerBanner />
    </main>
  );
}