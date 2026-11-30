import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Loader2, RefreshCw, RotateCcw } from 'lucide-react';
import type { Exchange, TerminalTimeframe } from '../types/market';
import { DSE_CSE_SECTORS, findSectorBySymbol } from '../data/symbolCatalog';
import { useMarketTerminalHistory } from '../hooks/useMarketQueries';
import {
  TradingViewTerminal,
  type TerminalIndicatorToggles,
} from '../components/charts/TradingViewTerminal';
import { StockSearchAutocomplete } from '../components/common/StockSearchAutocomplete';
import { buildStructuredBanglaReport, toBanglaDigits } from '../utils/quantConsensus';
import { buildTimeframeOhlcv } from '../utils/chartTimeframes';
import { LIVE_FEED_WAITING_BN } from '../services/apiClient';

const SECTOR_NAMES = Object.keys(DSE_CSE_SECTORS);
const TIMEFRAME_OPTIONS: { value: TerminalTimeframe; label: string; desc: string }[] = [
  { value: '1m', label: '1m', desc: 'ইন্ট্রাডে' },
  { value: '1D', label: '1D', desc: 'দৈনিক' },
  { value: '1W', label: '1W', desc: 'সাপ্তাহিক' },
];

export function MarketTerminalPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSymbol = (searchParams.get('symbol') || '').trim().toUpperCase();
  const initialExchange: Exchange = searchParams.get('exchange')?.toUpperCase() === 'CSE' ? 'CSE' : 'DSE';

  const [exchange, setExchange] = useState<Exchange>(initialExchange);
  const [sector, setSector] = useState<string>(() => {
    const found = initialSymbol ? findSectorBySymbol(initialSymbol) : '';
    return SECTOR_NAMES.includes(found) ? found : SECTOR_NAMES[0];
  });
  const [symbol, setSymbol] = useState<string>(initialSymbol);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [timeframe, setTimeframe] = useState<TerminalTimeframe>('1D');
  const [resetCounter, setResetCounter] = useState(0);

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
      const found = findSectorBySymbol(qSym);
      if (SECTOR_NAMES.includes(found)) setSector(found);
    }
  }, [searchParams, symbol, exchange]);

  // Automatically load the default sector stock when opening /market directly without consuming any quota
  useEffect(() => {
    if (!symbol) {
      const defaultSym =
        DSE_CSE_SECTORS[sector]?.[0] || DSE_CSE_SECTORS[SECTOR_NAMES[0]]?.[0] || '';
      if (defaultSym) setSymbol(defaultSym);
    }
  }, [symbol, sector]);

  const {
    data: analysis,
    isFetching,
    isError,
    error: queryError,
    refetch,
  } = useMarketTerminalHistory(symbol, exchange, symbol.length > 0, timeframe === '1m');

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

  const sectorSymbols = useMemo(() => {
    const list = DSE_CSE_SECTORS[sector] || [];
    if (symbol && !list.includes(symbol)) {
      return [symbol, ...list];
    }
    return list;
  }, [sector, symbol]);

  const updateSelection = (nextSym: string, nextExch: Exchange) => {
    const clean = nextSym.trim().toUpperCase();
    if (!clean) return;
    setSymbol(clean);
    setExchange(nextExch);
    const found = findSectorBySymbol(clean);
    if (SECTOR_NAMES.includes(found)) {
      setSector(found);
    }
    setSearchParams({ symbol: clean, exchange: nextExch });
  };

  const commitSearchSymbol = (raw: string) => {
    const clean = raw.trim().toUpperCase();
    if (!clean) return;
    updateSelection(clean, exchange);
    setSearchQuery('');
  };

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
      {/* Toolbar: Sector, Company Dropdown, Search Bar, Exchange, Timeframe & Indicators */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        {/* Row 1: Sector & Company Dropdowns */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="tv-sector" className="block text-[11px] font-semibold text-slate-500 mb-1">
              ১. সেক্টর বাছাই করুন ({toBanglaDigits(SECTOR_NAMES.length)} সেক্টর)
            </label>
            <select
              id="tv-sector"
              value={sector}
              onChange={(e) => {
                const nextSec = e.target.value;
                setSector(nextSec);
                const first = DSE_CSE_SECTORS[nextSec]?.[0];
                if (first) updateSelection(first, exchange);
              }}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-blue-700"
            >
              {SECTOR_NAMES.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tv-symbol" className="block text-[11px] font-semibold text-slate-500 mb-1">
              ২. কোম্পানি সিলেক্ট করুন (Trading Code)
            </label>
            <select
              id="tv-symbol"
              value={symbol}
              onChange={(e) => {
                const nextSym = e.target.value;
                if (nextSym) updateSelection(nextSym, exchange);
              }}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-blue-700"
            >
              <option value="">-- কোম্পানি নির্বাচন করুন --</option>
              {sectorSymbols.map((sym) => (
                <option key={sym} value={sym}>
                  {sym} / BDT ({exchange})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Exchange Toggle + Separate Autocomplete Search Box + Action Button */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            commitSearchSymbol(searchQuery);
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

          <div
            className="flex-1"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitSearchSymbol(searchQuery);
              }
            }}
          >
            <StockSearchAutocomplete
              value={searchQuery}
              onChange={(v) => {
                const upper = v.toUpperCase();
                setSearchQuery(upper);
              }}
              onSelect={(selectedSym) => {
                commitSearchSymbol(selectedSym);
              }}
            />
          </div>

          <button
            type="submit"
            disabled={!searchQuery.trim()}
            className="shrink-0 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold py-3 px-4 rounded-xl transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
          >
            চার্ট দেখুন
          </button>

          <Link
            to={`/analyzer?symbol=${encodeURIComponent(symbol)}&exchange=${exchange}`}
            className="shrink-0 text-center bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold py-3 px-5 rounded-xl transition-colors whitespace-nowrap"
          >
            পূর্ণ AI রিপোর্ট
          </Link>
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

          <button
            type="button"
            onClick={() => setResetCounter((c) => c + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Zoom</span>
          </button>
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
        <div className="bg-white border border-slate-200 p-4 rounded-xl">
          <div className="text-[11px] text-slate-500">কনসেনসাস সিগন্যাল</div>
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
        </div>
        <div className="bg-white border border-slate-200 p-4 rounded-xl">
          <div className="text-[11px] text-slate-500">টার্গেট প্রাইস (R1)</div>
          <div className="text-base font-bold text-emerald-700 font-mono-num mt-0.5">
            {analysis ? `৳ ${analysis.target_price.toFixed(2)}` : '—'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 p-4 rounded-xl col-span-2 sm:col-span-1">
          <div className="text-[11px] text-slate-500">নিরাপদ স্টপ-লস (S1)</div>
          <div className="text-base font-bold text-rose-700 font-mono-num mt-0.5">
            {analysis ? `৳ ${analysis.stop_loss.toFixed(2)}` : '—'}
          </div>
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
        <section className="bg-white border border-slate-200 p-6 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-blue-700">
              {report.consensusVerdictLine}
            </div>
            <h2 className="text-base font-bold text-slate-900">{report.decisionTitle}</h2>
            <p className="text-sm text-slate-700 leading-relaxed">{report.decisionSummary}</p>
            <p className="text-xs text-slate-600">{report.actionNote}</p>
          </div>
          <Link
            to={`/analyzer?symbol=${encodeURIComponent(symbol)}&exchange=${exchange}`}
            className="shrink-0 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold px-6 py-3 rounded-xl transition-colors text-center whitespace-nowrap"
          >
            বিস্তারিত অ্যানালাইজারে যান
          </Link>
        </section>
      )}
    </main>
  );
}