import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Loader2,
  Lock,
  MessageSquareText,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { Exchange, TopPick } from '../types/market';
import { findSectorBySymbol } from '../data/symbolCatalog';
import { MARKET_SCHEDULE_LABELS } from '../config/marketSchedule';
import { useTopPicks } from '../hooks/useMarketQueries';
import { getBDMarketSession } from '../utils/bdMarketSession';
import { BdappsSubscriptionCard } from '../components/bdapps/BdappsSubscriptionCard';
import { FreeQuotaPaywallModal } from '../components/bdapps/FreeQuotaPaywallModal';
import { FreeQuotaBanner } from '../components/common/FreeQuotaBanner';
import { SelfRiskDisclaimerBanner } from '../components/common/SelfRiskDisclaimerBanner';
import { StockSearchAutocomplete } from '../components/common/StockSearchAutocomplete';
import { useFreeQuota } from '../hooks/useFreeQuota';
import { BDAPPS_TOAST_EVENT, consumeBdappsToast } from '../services/bdappsService';
import { LIVE_FEED_WAITING_BN } from '../services/apiClient';
import {
  formatStrongBuyConsensusLine,
  toBanglaDigits,
} from '../utils/quantConsensus';

export function HomePage() {
  const navigate = useNavigate();
  const [exchange, setExchange] = useState<Exchange>('DSE');
  const [symbolInput, setSymbolInput] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isCheckingQuota, setIsCheckingQuota] = useState(false);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [pendingSearch, setPendingSearch] = useState<{
    symbol: string;
    exchange: Exchange;
    fromPick?: boolean;
  } | null>(null);

  const session = getBDMarketSession();
  const {
    isSubscribed,
    remaining,
    liveResetSeconds,
    authorizeSymbolAnalysis,
    canAnalyzeWithoutModal,
    markSubscribed,
  } = useFreeQuota();
  const { data: picksData, isLoading, isFetching, refetch } = useTopPicks();
  const picks: TopPick[] = picksData?.picks || [];
  const lockedCount = Math.max(0, picks.length - 2);
  const isLiveUnavailable = Boolean(picksData?.live_unavailable);

  useEffect(() => {
    const pendingToast = consumeBdappsToast();
    if (pendingToast) {
      setToastMsg(pendingToast);
    }

    const onToastEvent = (evt: Event) => {
      const nextMsg = (evt as CustomEvent<string>).detail || consumeBdappsToast();
      if (nextMsg) {
        consumeBdappsToast();
        setToastMsg(nextMsg);
      }
    };
    window.addEventListener(BDAPPS_TOAST_EVENT, onToastEvent);

    return () => {
      window.removeEventListener(BDAPPS_TOAST_EVENT, onToastEvent);
    };
  }, []);

  const launchAnalyzedSymbol = async (sym: string, targetExchange: Exchange, extraQuery = '') => {
    const cleanSym = sym.trim().toUpperCase();
    if (!cleanSym) return;

    if (isSubscribed) {
      navigate(
        `/analyzer?symbol=${encodeURIComponent(cleanSym)}&exchange=${targetExchange}${extraQuery}`
      );
      return;
    }

    if (!canAnalyzeWithoutModal(cleanSym)) {
      setPendingSearch({ symbol: cleanSym, exchange: targetExchange });
      setPaywallOpen(true);
      return;
    }

    setIsCheckingQuota(true);
    try {
      const check = await authorizeSymbolAnalysis(cleanSym);
      if (!check.allowed) {
        setPendingSearch({ symbol: cleanSym, exchange: targetExchange });
        setPaywallOpen(true);
        return;
      }
      navigate(
        `/analyzer?symbol=${encodeURIComponent(cleanSym)}&exchange=${targetExchange}${extraQuery}`
      );
    } finally {
      setIsCheckingQuota(false);
    }
  };

  const handleQuickSearch = (e: FormEvent) => {
    e.preventDefault();
    const sym = symbolInput.trim().toUpperCase();
    if (!sym) return;
    void launchAnalyzedSymbol(sym, exchange);
  };

  const handleModalSubscribed = () => {
    markSubscribed();
    setPaywallOpen(false);
    if (pendingSearch) {
      const target = pendingSearch;
      setPendingSearch(null);
      const pickSuffix = target.fromPick ? '&pick=buy' : '';
      navigate(
        `/analyzer?symbol=${encodeURIComponent(target.symbol)}&exchange=${target.exchange}${pickSuffix}`
      );
    }
  };

  const handleLockedCardClick = (lockedItem?: TopPick) => {
    setPendingSearch(
      lockedItem ? { symbol: lockedItem.symbol, exchange: lockedItem.exchange, fromPick: true } : null
    );
    setPaywallOpen(true);
  };

  return (
    <div className="flex-1 w-full max-w-full overflow-x-clip">
      {/* Dismissible Notification Toast (Unsubscribe Confirmation or Locked Card Prompt) */}
      {toastMsg && (
        <div className="bg-blue-50 border-b border-blue-200 px-3 sm:px-4 py-3 w-full max-w-full">
          <div className="max-w-7xl w-full mx-auto flex items-start sm:items-center justify-between gap-3 text-xs sm:text-sm font-medium text-blue-950 min-w-0">
            <div className="flex items-start sm:items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5 sm:mt-0" />
              <span className="leading-relaxed break-words">{toastMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setToastMsg(null)}
              aria-label="Close notice"
              className="p-1 rounded-md text-blue-700 hover:bg-blue-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile-First Responsive Hero Section */}
      <section className="bg-white border-b border-slate-200 py-5 sm:py-10 lg:py-16 w-full max-w-full overflow-x-clip">
        <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 lg:gap-x-12 lg:gap-y-6 items-start">
          {/* Block 1: Compact Hero Header (order-1 on mobile, top-left on lg desktop) */}
          <div className="order-1 lg:col-span-7 lg:col-start-1 lg:row-start-1 flex flex-col justify-end space-y-2.5 sm:space-y-4 min-w-0">
            <div className="text-[11px] sm:text-xs font-semibold text-blue-700 tracking-wide leading-snug">
              কোয়ান্টিটেটিভ রিসার্চ ও টেকনিক্যাল ইন্ডিকেটর অ্যানালিটিক্স প্ল্যাটফর্ম · DSE ও CSE
            </div>

            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 leading-[1.18] tracking-tight max-w-2xl">
              অনুমানে নয়, <span className="text-blue-700">ডেটা ও টেকনিক্যাল অ্যানালিটিক্সে</span> মার্কেট গবেষণা করুন
            </h1>

            <p className="hidden sm:block text-slate-600 text-sm sm:text-base lg:text-lg leading-relaxed max-w-2xl">
              ঢাকা ও চট্টগ্রাম স্টক এক্সচেঞ্জের (DSE ও CSE) পাবলিক মার্কেট ডেটা থেকে ১৭-ফিচার গাণিতিক মডেল ও ২০-ইন্ডিকেটর
              অ্যানালিটিক্স ইঞ্জিনের মাধ্যমে শিক্ষামূলক ও নিজস্ব গবেষণার জন্য R1/S1 টেকনিক্যাল লেভেল ও বাংলা ডেটা রিপোর্ট তৈরি করুন।
            </p>
          </div>

          {/* Block 2: BDApps (Robi & Cirkle) Subscription & OTP Card (order-2 above-the-fold on mobile, full right column on lg desktop) */}
          <div className="order-2 lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:row-span-2 flex flex-col w-full min-w-0">
            <BdappsSubscriptionCard isSubscribed={isSubscribed} />
          </div>

          {/* Block 3: Quick Stock Search & Trust Metrics (order-3 below subscription card on mobile, bottom-left on lg desktop) */}
          <div
            id="free-analysis-section"
            className="order-3 lg:col-span-7 lg:col-start-1 lg:row-start-2 flex flex-col justify-start space-y-5 min-w-0 pt-1 lg:pt-0 scroll-mt-20"
          >
            <p className="sm:hidden text-slate-600 text-xs leading-relaxed">
              পাবলিক DSE ও CSE ডেটা থেকে ১৭-ফিচার গাণিতিক মডেল ও ২০-ইন্ডিকেটর টেকনিক্যাল অ্যানালিটিক্স দেখুন (শিক্ষামূলক রিসার্চ টুল)।
            </p>

            {/* Quick Search Form */}
            <form
              onSubmit={handleQuickSearch}
              className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 w-full max-w-xl min-w-0"
            >
              <select
                aria-label="Select exchange"
                value={exchange}
                onChange={(e) => setExchange(e.target.value as Exchange)}
                className="w-full sm:w-auto bg-white border border-slate-300 text-slate-900 text-sm font-semibold rounded-xl px-3.5 py-3 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15 shrink-0"
              >
                <option value="DSE">DSE (ঢাকা)</option>
                <option value="CSE">CSE (চট্টগ্রাম)</option>
              </select>

              <StockSearchAutocomplete
                value={symbolInput}
                onChange={setSymbolInput}
                onSelect={(sym) => void launchAnalyzedSymbol(sym, exchange)}
                required={true}
                placeholder="কোড, নাম বা সেক্টর (SQURPHARMA, Bank)"
                inputClassName="bg-white py-3 font-medium"
              />

              <button
                type="submit"
                disabled={isCheckingQuota}
                className="w-full sm:w-auto bg-blue-700 hover:bg-blue-800 disabled:opacity-65 text-white font-semibold px-6 py-3 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isCheckingQuota ? 'যাচাই হচ্ছে...' : 'টেকনিক্যাল বিশ্লেষণ দেখুন'}
              </button>
            </form>

            {/* Real-Time Server-Enforced 24-Hour Free Trial Quota Status */}
            <FreeQuotaBanner
              isSubscribed={isSubscribed}
              remaining={remaining}
              liveResetSeconds={liveResetSeconds}
              onOpenPaywall={() => {
                setPendingSearch(
                  symbolInput.trim()
                    ? { symbol: symbolInput.trim().toUpperCase(), exchange }
                    : null
                );
                setPaywallOpen(true);
              }}
              className="max-w-xl"
            />

            {/* Trust Metrics Row */}
            <div className="pt-4 grid grid-cols-3 gap-3 sm:gap-6 max-w-lg border-t border-slate-200 min-w-0">
              <div className="min-w-0">
                <div className="text-lg sm:text-2xl font-bold text-slate-900 font-mono-num">17+</div>
                <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-snug">কোয়ান্টিটেটিভ ফিচার</div>
              </div>
              <div className="min-w-0">
                <div className="text-lg sm:text-2xl font-bold text-slate-900 font-mono-num">20</div>
                <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-snug">টেকনিক্যাল ইন্ডিকেটর</div>
              </div>
              <div className="min-w-0">
                <div className="text-lg sm:text-2xl font-bold text-slate-900 font-mono-num">DSE · CSE</div>
                <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-snug">পাবলিক ডেটা অ্যানালিটিক্স</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Dynamic Daily Strong Bullish Radar (2 Free + Remaining Locked Until Subscribed) */}
      <section className="py-12 sm:py-16 bg-slate-50 border-b border-slate-200 w-full max-w-full overflow-x-hidden">
        <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 min-w-0">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8 sm:mb-10 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-emerald-700">{session.badge}</span>
                {picks.length > 0 && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100/80 text-emerald-900 border border-emerald-200">
                    স্ক্রিনার ফিল্টারে {toBanglaDigits(picks.length)}টি টেকনিক্যাল ম্যাচ
                    {!isSubscribed && lockedCount > 0 ? ` · ${toBanglaDigits(lockedCount)}টি লকড` : ''}
                  </span>
                )}
              </div>
              <h2 className="text-xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                {session.headline}
              </h2>
              <p className="text-slate-600 text-xs sm:text-sm max-w-2xl leading-relaxed">
                {session.subtext}
              </p>
            </div>
            <div className="text-xs text-slate-600 bg-white px-3.5 py-2.5 rounded-lg border border-slate-200 max-w-full sm:whitespace-nowrap shrink-0 self-start md:self-auto">
              ট্রেডিং সময়: <strong className="text-slate-900">{MARKET_SCHEDULE_LABELS.tradingScheduleSummaryBn}</strong>
            </div>
          </div>

          {/* Mandatory Self-Risk Disclaimer Banner above Live Radar */}
          <SelfRiskDisclaimerBanner className="mb-6" />

          {!isSubscribed && lockedCount > 0 && (
            <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-blue-200/90 rounded-xl px-4 py-3 text-xs sm:text-sm">
              <div className="flex items-start sm:items-center gap-2 text-slate-700 min-w-0">
                <Lock className="w-4 h-4 text-blue-700 shrink-0 mt-0.5 sm:mt-0" />
                <span>
                  প্রথম ২টি কোয়ান্টিটেটিভ স্ক্রিনার ফলাফল দেখা <strong className="text-emerald-700">সম্পূর্ণ ফ্রি</strong>। বাকি {toBanglaDigits(lockedCount)}টি স্ক্রিনার ম্যাচ, আনলিমিটেড ড্যাশবোর্ড ও PDF/PNG রিসার্চ রিপোর্ট আনলক করতে সফটওয়্যার সাবস্ক্রিপশন নিন।
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleLockedCardClick()}
                className="px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap self-start sm:self-center shrink-0 cursor-pointer"
              >
                বাকি {toBanglaDigits(lockedCount)}টি আনলক করুন →
              </button>
            </div>
          )}

          {isLoading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <Loader2 className="w-8 h-8 text-blue-700 animate-spin mx-auto" />
              <p className="text-sm font-semibold text-slate-800">{LIVE_FEED_WAITING_BN}</p>
              <p className="text-xs text-slate-500">
                DSE ও CSE লাইভ ডেটা থেকে ১৭-ফিচার XGBoost ও ২০-ইন্ডিকেটর (১৪–২০/২০) যাচাই চলছে।
              </p>
            </div>
          ) : picks.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
              {isLiveUnavailable ? (
                <>
                  {isFetching ? (
                    <Loader2 className="w-7 h-7 text-blue-700 mx-auto animate-spin" />
                  ) : (
                    <RefreshCw className="w-7 h-7 text-blue-700 mx-auto" />
                  )}
                  <p className="text-sm font-semibold text-slate-800">{LIVE_FEED_WAITING_BN}</p>
                  <p className="text-xs text-slate-500 max-w-lg mx-auto">
                    কোনো ডেমো বা অনুমানভিত্তিক ডেটা দেখানো হয় না। পাবলিক ডেটা ফিড প্রস্তুত হলেই ১৪–২০/২০ টেকনিক্যাল স্কোর পূরণকারী তালিকা স্বয়ংক্রিয়ভাবে লোড হবে।
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => void refetch()}
                      disabled={isFetching}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
                      <span>{isFetching ? 'সংগ্রহ হচ্ছে...' : 'আবার চেষ্টা করুন'}</span>
                    </button>
                    <Link
                      to="/analyzer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold"
                    >
                      <span>সরাসরি AI অ্যানালাইজার খুলুন</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold text-slate-800">
                    বর্তমান স্ক্রিনার স্ক্যানে কোনো কোম্পানি একসাথে গাণিতিক মডেল ও ১৪/২০+ বুলিশ ইন্ডিকেটরের কঠোর ফিল্টার শর্ত পূরণ করেনি।
                  </p>
                  <p className="text-xs text-slate-500">
                    মিশ্র বা সাইডওয়ে ইন্ডিকেটরযুক্ত শেয়ারকে জোরপূর্বক বুলিশ স্ক্রিনার তালিকায় যুক্ত করা হয় না।
                  </p>
                  <Link
                    to="/analyzer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold"
                  >
                    <span>সরাসরি AI অ্যানালাইজার খুলুন</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 w-full min-w-0">
              {picks.map((item, idx) => {
                const sectorLabel = findSectorBySymbol(item.symbol);
                const isPositive = item.change_pct >= 0;
                const isLocked = !isSubscribed && idx >= 2;

                if (isLocked) {
                  return (
                    <article
                      key={`locked-${idx}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleLockedCardClick(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleLockedCardClick(item);
                        }
                      }}
                      aria-label={`কোয়ান্টিটেটিভ স্ক্রিনার ফলাফল #${idx + 1} আনলক করতে সাবস্ক্রাইব করুন`}
                      className="relative overflow-hidden bg-white border border-slate-200 hover:border-blue-600/70 rounded-xl p-5 transition-all flex flex-col justify-between w-full min-w-0 cursor-pointer group focus:outline-none focus:ring-2 focus:ring-blue-700"
                    >
                      {/* Redacted Blurred Underlying Placeholder (Zero Fake Prices) */}
                      <div aria-hidden="true" className="blur-[7px] select-none pointer-events-none opacity-60">
                        <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                          <div>
                            <div className="text-xs text-slate-500">
                              {sectorLabel} · {item.exchange}
                            </div>
                            <div className="text-lg font-bold text-slate-900 mt-0.5">••••••••</div>
                          </div>
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500 font-mono-num">মডেল স্কোর ••.%</div>
                          </div>
                        </div>

                        <div className="flex items-baseline justify-between py-4">
                          <div>
                            <div className="text-[11px] text-slate-500">বর্তমান / ক্লোজিং দর</div>
                            <div className="text-2xl font-bold text-slate-900 font-mono-num">৳ ••••</div>
                          </div>
                          <div className="text-sm font-bold font-mono-num text-emerald-700">+•.••%</div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 pb-4 border-b border-slate-100 text-xs">
                          <div>
                            <div className="text-slate-500">মডেল রেফারেন্স রেজিস্ট্যান্স (R1)</div>
                            <div className="font-bold text-emerald-700 font-mono-num text-sm mt-0.5">৳ ••••</div>
                          </div>
                          <div>
                            <div className="text-slate-500">টেকনিক্যাল সাপোর্ট / ঝুঁকি সীমা (S1)</div>
                            <div className="font-bold text-rose-700 font-mono-num text-sm mt-0.5">৳ ••••</div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-3.5 gap-2">
                          <span className="text-xs text-slate-500">{session.cardTiming}</span>
                          <span className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold">
                            কোয়ান্টিটেটিভ রিপোর্ট →
                          </span>
                        </div>
                      </div>

                      {/* Frosted Glass Lock Overlay */}
                      <div className="absolute inset-0 bg-white/60 backdrop-blur-md flex flex-col items-center justify-center p-5 text-center space-y-3">
                        <div className="w-11 h-11 rounded-full bg-slate-900 text-white flex items-center justify-center shadow-sm group-hover:bg-blue-700 transition-colors">
                          <Lock className="w-5 h-5" />
                        </div>

                        <div className="space-y-1 max-w-[260px]">
                          <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wide">
                            {sectorLabel} · #{idx + 1}
                          </div>
                          <p className="text-xs sm:text-[13px] font-bold text-slate-900 leading-snug">
                            🔒 কোয়ান্টিটেটিভ স্ক্রিনার ফলাফল • সফটওয়্যার অ্যাক্সেস দিয়ে আনলক করুন
                          </p>
                        </div>

                        <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 group-hover:bg-blue-800 text-white text-xs font-semibold transition-colors">
                          <span>Robi &amp; Cirkle দিয়ে আনলক করুন</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </article>
                  );
                }

                return (
                  <article
                    key={`${item.symbol}-${idx}`}
                    className="bg-white border border-slate-200 hover:border-blue-600/50 rounded-xl p-5 transition-colors flex flex-col justify-between w-full min-w-0"
                  >
                    <div className="min-w-0">
                      <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                        <div className="min-w-0">
                          <div className="text-xs text-slate-500 truncate">
                            {sectorLabel} · {item.exchange} · RSI{' '}
                            <span className="font-mono-num">{item.rsi}</span>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            <span className="text-[10px] font-bold text-blue-800 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded font-mono-num">
                              #{toBanglaDigits(idx + 1)}
                            </span>
                            <h3 className="text-lg font-bold text-slate-900">{item.symbol}</h3>
                            {!isSubscribed && idx < 2 && (
                              <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                                ফ্রি প্রিভিউ
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[11px] text-slate-500 font-mono-num">
                            মডেল স্কোর {item.confidence.toFixed(1)}%
                          </div>
                        </div>
                      </div>

                      {/* Exact Real-Time Indicator Consensus Line */}
                      <div className="mt-3 rounded-lg bg-emerald-50/80 border border-emerald-200/80 px-3 py-2 text-[11px] sm:text-xs font-semibold text-emerald-900 leading-snug">
                        {formatStrongBuyConsensusLine(item.bull_votes)}
                      </div>

                      <div className="flex items-baseline justify-between py-3.5 gap-2">
                        <div>
                          <div className="text-[11px] text-slate-500">বর্তমান / ক্লোজিং দর</div>
                          <div className="text-2xl font-bold text-slate-900 font-mono-num">
                            ৳ {item.price.toFixed(2)}
                          </div>
                        </div>
                        <div
                          className={`text-sm font-bold font-mono-num shrink-0 ${
                            isPositive ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {isPositive ? '+' : ''}
                          {item.change_pct.toFixed(2)}%
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 pb-4 border-b border-slate-100 text-xs">
                        <div>
                          <div className="text-slate-500">মডেল রেফারেন্স রেজিস্ট্যান্স (R1)</div>
                          <div className="font-bold text-emerald-700 font-mono-num text-sm mt-0.5">
                            ৳ {item.target_price.toFixed(2)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">টেকনিক্যাল সাপোর্ট / ঝুঁকি সীমা (S1)</div>
                          <div className="font-bold text-rose-700 font-mono-num text-sm mt-0.5">
                            ৳ {item.stop_loss.toFixed(2)}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3.5 gap-2 min-w-0">
                      <span className="text-xs font-medium text-slate-600 truncate">
                        {session.cardTiming}
                      </span>
                      <button
                        type="button"
                        onClick={() => void launchAnalyzedSymbol(item.symbol, item.exchange, '&pick=buy')}
                        disabled={isCheckingQuota}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>কোয়ান্টিটেটিভ রিপোর্ট</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Institutional Architecture Highlights */}
      <section className="py-12 sm:py-16 bg-white border-b border-slate-200 w-full max-w-full overflow-x-hidden">
        <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 min-w-0">
          <div className="max-w-2xl mb-10 sm:mb-12 space-y-2">
            <div className="text-xs font-semibold text-blue-700">কোয়ান্টিটেটিভ অ্যানালিটিক্স আর্কিটেকচার</div>
            <h2 className="text-xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              কেন নিজস্ব মার্কেট রিসার্চের জন্য MukiSoft AI ব্যবহার করবেন?
            </h2>
            <p className="text-slate-600 text-sm">
              কোনো শেয়ার কেনার টিপস বা বিনিয়োগ পরামর্শ নয়—পাবলিক DSE/CSE ঐতিহাসিক OHLCV ডেটা, গাণিতিক মডেল এবং ২০টি টেকনিক্যাল ইন্ডিকেটরের স্বয়ংক্রিয় বিশ্লেষণ, কেবল শিক্ষামূলক ও রিসার্চ ব্যবহারের জন্য।
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
            <div className="bg-slate-50 border border-slate-200 p-5 sm:p-6 rounded-xl space-y-3 min-w-0">
              <BarChart3 className="w-6 h-6 text-blue-700" />
              <h3 className="text-base font-bold text-slate-900">১৭-ফিচার XGBoost + ২০ সূচক</h3>
              <p className="text-slate-600 text-sm leading-relaxed">
                DSE ও CSE-এর ৯০-দিনের ঐতিহাসিক প্রাইস অ্যাকশন থেকে SMA, EMA, Wilder RSI, MACD, Bollinger Bands ও ভলিউম রেশিও স্বয়ংক্রিয়ভাবে হিসাব করে।
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 p-5 sm:p-6 rounded-xl space-y-3 min-w-0">
              <ShieldCheck className="w-6 h-6 text-emerald-700" />
              <h3 className="text-base font-bold text-slate-900">গাণিতিক R1 ও S1 টেকনিক্যাল লেভেল</h3>
              <p className="text-slate-600 text-sm leading-relaxed">
                ২০-দিনের সাপোর্ট-রেজিস্ট্যান্স ও ATR ভোলাটিলিটি সূত্র প্রয়োগ করে ঐতিহাসিক ডেটা থেকে গাণিতিক রেজিস্ট্যান্স (R1) ও সাপোর্ট (S1) লেভেল দেখায়।
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 p-5 sm:p-6 rounded-xl space-y-3 min-w-0">
              <MessageSquareText className="w-6 h-6 text-slate-800" />
              <h3 className="text-base font-bold text-slate-900">বাংলা রিসার্চ রিপোর্ট ও প্রো চার্ট</h3>
              <p className="text-slate-600 text-sm leading-relaxed">
                শিক্ষামূলক ও নিজস্ব গবেষণার জন্য বাংলায় ২০-ইন্ডিকেটর সারাংশ, ডাউনলোডযোগ্য PDF/PNG রিসার্চ শিট, OCR ও ক্যান্ডেলস্টিক চার্ট।
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA Banner */}
      <section className="py-12 sm:py-16 bg-slate-50 w-full max-w-full overflow-x-hidden">
        <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 min-w-0">
          <div className="bg-slate-900 rounded-2xl p-6 sm:p-8 md:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 md:gap-8">
            <div className="max-w-2xl space-y-2 min-w-0">
              <div className="text-xs font-semibold text-sky-400">MukiSoft Technology Quantitative Engine</div>
              <h2 className="text-xl sm:text-3xl font-bold text-white">
                আপনার DSE ও CSE মার্কেট বিশ্লেষণকে ডেটা-চালিত করুন আজই
              </h2>
              <p className="text-slate-300 text-sm leading-relaxed">
                সফটওয়্যার ও অ্যানালিটিক্স ড্যাশবোর্ড সাবস্ক্রিপশনের মাধ্যমে আপনার Robi &amp; Cirkle নম্বর দিয়ে যুক্ত হয়ে আনলিমিটেড স্ক্রিনার স্ক্যান, টেকনিক্যাল ইন্ডিকেটর ও ক্যান্ডেলস্টিক চার্ট ব্যবহার করুন।
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0 w-full md:w-auto">
              <Link
                to="/market"
                className="flex-1 md:flex-none text-center px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-semibold border border-slate-700 transition-colors whitespace-nowrap"
              >
                মার্কেট চার্ট টার্মিনাল
              </Link>
              <Link
                to="/analyzer"
                className="flex-1 md:flex-none text-center px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors whitespace-nowrap"
              >
                AI অ্যানালাইজার খুলুন
              </Link>
            </div>
          </div>
        </div>
      </section>
      {/* Tamper-Proof 24-Hour Free Quota Paywall Modal */}
      <FreeQuotaPaywallModal
        isOpen={!isSubscribed && paywallOpen}
        resetInSeconds={liveResetSeconds}
        requestedSymbol={pendingSearch?.symbol}
        totalSignalsCount={picks.length}
        onClose={() => setPaywallOpen(false)}
        onSubscribed={handleModalSubscribed}
      />
    </div>
  );
}
