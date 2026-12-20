import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bookmark,
  CheckCircle2,
  Clock,
  Crown,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  Plus,
  Receipt,
  RefreshCw,
  Shield,
  ShieldCheck,
  Star,
  Trash2,
  TrendingUp,
  User,
  XCircle,
} from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../context/AuthContext';
import { useWatchlist } from '../context/WatchlistContext';
import { useBstMarketClock, useTopPicks } from '../hooks/useMarketQueries';
import { MARKET_SCHEDULE_LABELS, MARKET_TIMEZONE } from '../config/marketSchedule';
import {
  LIVE_FEED_WAITING_BN,
  resolveWatchlistTickerMetrics,
  type WatchlistSnapshotMetrics,
} from '../services/apiClient';
import { findSectorBySymbol } from '../data/symbolCatalog';
import { LiveSyncBadge } from '../components/common/LiveSyncBadge';
import { SelfRiskDisclaimerBanner } from '../components/common/SelfRiskDisclaimerBanner';
import { StockSearchAutocomplete } from '../components/common/StockSearchAutocomplete';
import { WatchlistButton } from '../components/watchlist/WatchlistButton';
import { toBanglaDigits } from '../utils/quantConsensus';

interface PaymentRequestRecord {
  id: string;
  sender_number: string;
  trx_id: string;
  plan_months: number;
  base_amount_bdt: number;
  coupon_code: string | null;
  discount_amount_bdt: number;
  final_amount_bdt: number;
  status: 'pending' | 'approved' | 'rejected';
  verification_mode: string;
  admin_note: string | null;
  created_at: string;
  resolved_at: string | null;
}

function formatBstDateTime(isoOrTs: string | null | undefined): string {
  if (!isoOrTs) return '—';
  const parsed = Date.parse(isoOrTs);
  if (!Number.isFinite(parsed)) return '—';
  try {
    return new Intl.DateTimeFormat('bn-BD', {
      timeZone: MARKET_TIMEZONE,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(parsed));
  } catch {
    return new Date(parsed).toLocaleString();
  }
}

export function DashboardPage() {
  const navigate = useNavigate();
  const {
    user,
    profile,
    platformSettings,
    loading,
    hasFullAccess,
    isTrialActive,
    isPaidActive,
    isAdmin,
    isSuperAdmin,
    isAdminOrSuperAdmin,
    remainingDays,
    refreshProfile,
    signOut,
    openUpgradeModal,
  } = useAuth();
  const {
    items: watchlistItems,
    isLoading: watchlistLoading,
    mutatingTicker,
    addToWatchlist,
    removeFromWatchlist,
    updateWatchlistNotes,
    refreshWatchlist,
  } = useWatchlist();

  const sessionState = useBstMarketClock();
  const {
    data: picksData,
    isFetching: picksFetching,
    isError: picksError,
    refetch: refetchPicks,
  } = useTopPicks();
  const picks = picksData?.picks || [];

  const [newTickerInput, setNewTickerInput] = useState('');
  const [watchlistAddError, setWatchlistAddError] = useState<string | null>(null);
  const [metricsByTicker, setMetricsByTicker] = useState<Record<string, WatchlistSnapshotMetrics>>({});
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [editingNoteTicker, setEditingNoteTicker] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [isRefreshingAll, setIsRefreshingAll] = useState(false);
  const [paymentHistory, setPaymentHistory] = useState<PaymentRequestRecord[]>([]);
  const [paymentHistoryLoading, setPaymentHistoryLoading] = useState(false);

  const loadPaymentHistory = useCallback(async () => {
    if (!user?.id) {
      setPaymentHistory([]);
      return;
    }
    setPaymentHistoryLoading(true);
    try {
      const { data, error } = await supabase
        .from('payment_requests')
        .select(
          'id, sender_number, trx_id, plan_months, base_amount_bdt, coupon_code, discount_amount_bdt, final_amount_bdt, status, verification_mode, admin_note, created_at, resolved_at'
        )
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (!error && data) {
        setPaymentHistory(data as PaymentRequestRecord[]);
      }
    } finally {
      setPaymentHistoryLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadPaymentHistory();
  }, [loadPaymentHistory]);

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`payment-requests-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'payment_requests',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          void loadPaymentHistory();
          void refreshProfile();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user?.id, loadPaymentHistory, refreshProfile]);

  const watchlistTickersKey = useMemo(
    () => watchlistItems.map((i) => i.ticker.toUpperCase()).join(','),
    [watchlistItems]
  );

  useEffect(() => {
    if (!user || watchlistItems.length === 0) {
      setMetricsByTicker({});
      return;
    }
    let active = true;
    const loadAllMetrics = async () => {
      if (document.visibilityState === 'hidden') return;
      if (Object.keys(metricsByTicker).length === 0) {
        setMetricsLoading(true);
      }
      const results = await Promise.all(
        watchlistItems.map((item) =>
          resolveWatchlistTickerMetrics(item.ticker, picks, true, sessionState.isLive)
        )
      );
      if (!active) return;
      const nextMap: Record<string, WatchlistSnapshotMetrics> = {};
      for (const m of results) {
        nextMap[m.symbol] = m;
      }
      setMetricsByTicker(nextMap);
      setMetricsLoading(false);
    };

    void loadAllMetrics();
    const intervalId = sessionState.isLive
      ? window.setInterval(() => {
          void loadAllMetrics();
        }, 15_000)
      : undefined;
    return () => {
      active = false;
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, watchlistTickersKey, picksData?.generated_at_bst, sessionState.isLive]);

  if (loading) {
    return (
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-16 flex-1 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-semibold text-slate-600">
          <Loader2 className="w-5 h-5 text-blue-700 animate-spin" />
          <span>ড্যাশবোর্ড লোড হচ্ছে...</span>
        </div>
      </main>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: '/dashboard' }} />;
  }

  const displayName =
    profile?.full_name?.trim() ||
    (typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim() : '') ||
    (typeof user.user_metadata?.name === 'string' ? user.user_metadata.name.trim() : '') ||
    user.email?.split('@')[0] ||
    'Member';

  const handleRefreshAll = async () => {
    setIsRefreshingAll(true);
    try {
      await Promise.all([refreshProfile(), refreshWatchlist(), refetchPicks(), loadPaymentHistory()]);
    } finally {
      setIsRefreshingAll(false);
    }
  };

  const handleAddWatchlistSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setWatchlistAddError(null);
    const clean = newTickerInput.trim().toUpperCase();
    if (!clean) return;
    const res = await addToWatchlist(clean);
    if (res.error) {
      setWatchlistAddError(res.error);
      return;
    }
    setNewTickerInput('');
  };

  const handleSaveNote = async (ticker: string) => {
    await updateWatchlistNotes(ticker, noteDraft);
    setEditingNoteTicker(null);
    setNoteDraft('');
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/', { replace: true });
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const expiryDisplay = isPaidActive
    ? formatBstDateTime(profile?.subscription_ends_at)
    : isTrialActive
      ? formatBstDateTime(profile?.trial_ends_at)
      : 'মেয়াদোত্তীর্ণ';

  return (
    <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-7 flex-1 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs font-semibold text-blue-700">
            MukiSoft Stock AI · Member Dashboard &amp; Watchlist
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-1">
            স্বাগতম, {displayName}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            আজকের ডেইলি স্ক্রিনার সিগন্যাল, ব্যক্তিগত ওয়াচলিস্ট এবং আপনার অ্যাকাউন্টের মেয়াদ একসাথে দেখুন।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-center">
          <LiveSyncBadge
            isLive={sessionState.isLive}
            isSyncing={picksFetching || metricsLoading}
            isError={picksError}
            isStale={picksData?.source === 'unavailable'}
            lastUpdated={picksData?.generated_at_bst}
          />
          {isAdminOrSuperAdmin && (
            <Link
              to="/admin"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold transition-colors"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Admin Panel / অ্যাডমিন প্যানেল</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            disabled={isRefreshingAll || picksFetching}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingAll || picksFetching ? 'animate-spin' : ''}`} />
            <span>ডেটা রিফ্রেশ</span>
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>লগআউট</span>
          </button>
        </div>
      </div>

      {/* Prominent Subscription & Trial Countdown Banner + Quick Jump Anchors */}
      <section
        className={`rounded-2xl border p-5 shadow-xs space-y-4 ${
          hasFullAccess
            ? 'bg-gradient-to-r from-emerald-50 via-white to-blue-50/70 border-emerald-200'
            : 'bg-gradient-to-r from-amber-50 via-white to-rose-50/50 border-amber-300'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                hasFullAccess
                  ? 'bg-emerald-700 text-white'
                  : 'bg-amber-600 text-white'
              }`}
            >
              {isAdminOrSuperAdmin ? (
                <ShieldCheck className="w-5 h-5" />
              ) : isPaidActive ? (
                <Crown className="w-5 h-5" />
              ) : isTrialActive ? (
                <Clock className="w-5 h-5" />
              ) : (
                <Lock className="w-5 h-5" />
              )}
            </div>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    hasFullAccess
                      ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                      : 'bg-amber-100 text-amber-900 border-amber-300'
                  }`}
                >
                  {isSuperAdmin
                    ? 'Super Admin'
                    : isAdmin
                      ? 'Admin'
                      : isPaidActive
                        ? 'প্রো সাবস্ক্রিপশন সক্রিয়'
                        : isTrialActive
                          ? 'ফ্রি ট্রায়াল সক্রিয়'
                          : 'ফ্রি সীমিত মোড'}
                </span>
                {!isAdminOrSuperAdmin && (
                  <span className="text-xs font-semibold text-slate-600 tabular-nums">
                    মেয়াদ শেষ: <strong className="text-slate-900">{expiryDisplay}</strong>
                  </span>
                )}
              </div>

              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                {isAdminOrSuperAdmin
                  ? `${isSuperAdmin ? 'সুপার অ্যাডমিন' : 'অ্যাডমিন'} আনলিমিটেড অ্যাক্সেস সক্রিয় রয়েছে`
                  : hasFullAccess
                    ? `আপনার ফুল-অ্যাক্সেস মেয়াদ আর ${toBanglaDigits(remainingDays)} দিন বাকি আছে`
                    : 'আপনার ফ্রি ট্রায়াল/সাবস্ক্রিপশন মেয়াদ শেষ — বর্তমানে দৈনিক শীর্ষ ২টি স্টক ফ্রি দেখছেন'}
              </h2>
            </div>
          </div>

          {!isAdminOrSuperAdmin && (
            <button
              type="button"
              onClick={() => openUpgradeModal()}
              className={`inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs sm:text-sm font-bold transition-colors shrink-0 cursor-pointer ${
                hasFullAccess
                  ? 'bg-slate-900 hover:bg-slate-800 text-white'
                  : 'bg-blue-700 hover:bg-blue-800 text-white shadow-xs'
              }`}
            >
              <Crown className="w-4 h-4 text-amber-300" />
              <span>
                {hasFullAccess
                  ? 'মেয়াদ বাড়ান / Extend'
                  : 'সাবস্ক্রিপশন কিনুন / Unlock Full Access'}
              </span>
            </button>
          )}
        </div>

        {/* Quick Jump Anchors */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200/70">
          <span className="text-[11px] font-bold text-slate-500 mr-1">দ্রুত দেখুন:</span>
          <button
            type="button"
            onClick={() => scrollToSection('daily-screener-section')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-blue-50 border border-slate-200 text-xs font-bold text-slate-800 cursor-pointer"
          >
            <Activity className="w-3.5 h-3.5 text-emerald-600" />
            <span>আজকের ডেইলি স্ক্রিনার ({toBanglaDigits(picks.length)})</span>
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('my-watchlist-section')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-amber-50 border border-slate-200 text-xs font-bold text-slate-800 cursor-pointer"
          >
            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
            <span>আমার ওয়াচলিস্ট ({toBanglaDigits(watchlistItems.length)})</span>
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('payment-history-section')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-800 cursor-pointer"
          >
            <Receipt className="w-3.5 h-3.5 text-blue-700" />
            <span>পেমেন্ট ইতিহাস ({toBanglaDigits(paymentHistory.length)})</span>
          </button>
        </div>
      </section>

      {/* Account Summary + Quick AI Tools */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-sky-400 flex items-center justify-center shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-500">অ্যাকাউন্ট</div>
              <div className="text-sm font-extrabold text-slate-900 truncate">{displayName}</div>
              <div className="text-xs text-slate-500 truncate">{user.email}</div>
            </div>
          </div>

          <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-slate-50/50 text-xs">
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
              <dt className="text-slate-500">ফ্রি ট্রায়াল</dt>
              <dd className="font-semibold text-slate-800 tabular-nums">
                {formatBstDateTime(profile?.trial_ends_at)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
              <dt className="text-slate-500">পেইড মেয়াদ</dt>
              <dd className="font-semibold text-slate-800 tabular-nums">
                {profile?.subscription_ends_at
                  ? formatBstDateTime(profile.subscription_ends_at)
                  : 'নেই'}
              </dd>
            </div>
          </dl>

          <div className="text-[11px] text-slate-500 flex items-start gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              আমরা কখনোই BO/CDBL ক্রেডেনশিয়াল চাই না।{' '}
              <Link to="/risk-disclosure" className="text-blue-700 font-semibold underline">
                ঝুঁকি নীতিমালা
              </Link>
            </span>
          </div>
        </section>

        <div className="lg:col-span-8 flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
            <Link
              to="/analyzer"
              className="group bg-white border border-slate-200 hover:border-blue-600/60 rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-3 transition-all"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                  <BarChart3 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                    ২০-ইন্ডিকেটর AI স্টক অ্যানালাইজার
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    XVII-ফিচার গাণিতিক মডেল স্কোর, ২০-ইন্ডিকেটর বাংলা রিপোর্ট, PDF/PNG ও OCR বিশ্লেষণ।
                  </p>
                </div>
              </div>
              <div className="inline-flex items-center gap-1 text-xs font-bold text-blue-700">
                <span>অ্যানালাইজার খুলুন</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>

            <Link
              to="/market"
              className="group bg-white border border-slate-200 hover:border-emerald-600/60 rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-3 transition-all"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-emerald-700 transition-colors">
                    প্রো ক্যান্ডেলস্টিক চার্ট টার্মিনাল
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    ইন্টারেক্টিভ ক্যান্ডেলস্টিক, ভলিউম, SMA/EMA, বলিঞ্জার ব্যান্ড ও RSI(14) চার্ট।
                  </p>
                </div>
              </div>
              <div className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                <span>চার্ট টার্মিনাল খুলুন</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>
          </div>

          <SelfRiskDisclaimerBanner />
        </div>
      </div>

      {/* Primary Split View: Today's Daily Quantitative Signals + Always-Visible My Watchlist */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT / PRIMARY: Today's Quantitative Signals */}
        <section
          id="daily-screener-section"
          className="xl:col-span-8 bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden scroll-mt-20"
        >
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                  আজকের ডেইলি স্ক্রিনার (Today&apos;s Quantitative Signals)
                </h2>
                <p className="text-[11px] text-slate-500">
                  স্ক্রিনার ফিল্টারে {toBanglaDigits(picks.length)}টি টেকনিক্যাল ম্যাচ · আপডেট:{' '}
                  {picksData?.generated_at_bst || `${MARKET_SCHEDULE_LABELS.postMarketReadyBn} BST`}
                </p>
              </div>
            </div>

            {!hasFullAccess && picks.length > 2 && (
              <button
                type="button"
                onClick={() => openUpgradeModal()}
                className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold cursor-pointer"
              >
                বাকি {toBanglaDigits(picks.length - 2)}টি আনলক করুন →
              </button>
            )}
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            {picks.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {picks.map((pick, idx) => {
                  const isLocked = !hasFullAccess && idx >= 2;
                  const totalVotes = pick.total_votes || 20;
                  const votePct = Math.min(100, Math.max(0, (pick.bull_votes / totalVotes) * 100));
                  const upsidePct =
                    pick.price > 0 ? ((pick.target_price - pick.price) / pick.price) * 100 : 0;

                  if (isLocked) {
                    return (
                      <article
                        key={`dash-locked-${idx}`}
                        onClick={() => openUpgradeModal(pick.symbol)}
                        className="relative overflow-hidden border border-slate-200 hover:border-blue-600/60 bg-white rounded-2xl p-4 cursor-pointer group"
                      >
                        <div aria-hidden="true" className="blur-[7px] select-none pointer-events-none opacity-60 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-base font-extrabold text-slate-900">••••••••</span>
                            <span className="text-xs font-mono-num">মডেল স্কোর ••.%</span>
                          </div>
                          <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
                            <div>৳ ••••</div>
                            <div>৳ ••••</div>
                          </div>
                        </div>
                        <div className="absolute inset-0 bg-white/65 backdrop-blur-md flex flex-col items-center justify-center p-4 text-center space-y-2.5">
                          <div className="w-9 h-9 rounded-full bg-slate-900 text-white flex items-center justify-center group-hover:bg-blue-700 transition-colors">
                            <Lock className="w-4 h-4" />
                          </div>
                          <div className="text-xs font-bold text-slate-900">
                            #{toBanglaDigits(idx + 1)} · লকড স্ক্রিনার ম্যাচ
                          </div>
                          <span className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-[11px] font-semibold">
                            সাবস্ক্রিপশন কিনুন / Unlock Full Access
                          </span>
                        </div>
                      </article>
                    );
                  }

                  return (
                    <article
                      key={pick.symbol}
                      className="group flex flex-col justify-between border border-slate-200 hover:border-blue-600/60 bg-white hover:bg-slate-50/40 rounded-2xl p-4 shadow-2xs transition-all space-y-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-800 border border-blue-200 font-mono-num shrink-0">
                            #{toBanglaDigits(idx + 1)}
                          </span>
                          <span className="text-base font-extrabold text-slate-900 tracking-tight truncate">
                            {pick.symbol}
                          </span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                            {pick.exchange}
                          </span>
                        </div>
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200/80 font-mono-num tabular-nums whitespace-nowrap shrink-0">
                          মডেল স্কোর {toBanglaDigits(pick.confidence.toFixed(1))}%
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                            <span>
                              {toBanglaDigits(pick.bull_votes)}/{toBanglaDigits(totalVotes)} পজিটিভ সূচক
                            </span>
                          </span>
                          <span className="text-slate-500 font-medium tabular-nums">
                            RSI {pick.rsi.toFixed(1)} · {toBanglaDigits(Math.round(votePct))}% ঐকমত্য
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-600 transition-all"
                            style={{ width: `${votePct}%` }}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 border border-slate-200/80 p-3 font-mono-num tabular-nums">
                        <div>
                          <div className="text-[10px] font-semibold text-slate-500">বর্তমান দর</div>
                          <div className="text-sm font-bold text-slate-900 mt-0.5">
                            ৳ {pick.price.toFixed(2)}
                          </div>
                        </div>
                        <div className="border-l border-slate-200/80 pl-3">
                          <div className="text-[10px] font-semibold text-slate-500">রেফারেন্স রেজিস্ট্যান্স (R1)</div>
                          <div className="flex flex-wrap items-baseline gap-1.5 mt-0.5">
                            <span className="text-sm font-bold text-emerald-700">
                              ৳ {pick.target_price.toFixed(2)}
                            </span>
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100/80 text-emerald-800">
                              {upsidePct >= 0 ? '+' : ''}
                              {upsidePct.toFixed(2)}%
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs font-semibold">
                        <WatchlistButton ticker={pick.symbol} variant="compact" />
                        <div className="flex items-center gap-3">
                          <Link
                            to={`/market?symbol=${encodeURIComponent(pick.symbol)}&exchange=${pick.exchange}`}
                            className="text-slate-600 hover:text-slate-900"
                          >
                            চার্ট
                          </Link>
                          <Link
                            to={`/analyzer?symbol=${encodeURIComponent(pick.symbol)}&exchange=${pick.exchange}&pick=buy`}
                            className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-800"
                          >
                            <span>রিপোর্ট</span>
                            <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                          </Link>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-600 leading-relaxed">{LIVE_FEED_WAITING_BN}</p>
            )}
          </div>
        </section>

        {/* RIGHT / SIDE PANEL: Always-Visible My Personal Watchlist */}
        <aside
          id="my-watchlist-section"
          className="xl:col-span-4 bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden scroll-mt-20"
        >
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Star className="w-4 h-4 text-amber-500 fill-amber-500 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                  আমার পার্সোনাল ওয়াচলিস্ট
                </h2>
                <p className="text-[11px] text-slate-500 truncate">
                  স্থায়ী তালিকা · ডেইলি আপডেটে মুছে যায় না
                </p>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-200 font-mono-num shrink-0">
              {toBanglaDigits(watchlistItems.length)}
            </span>
          </div>

          <div className="p-4 space-y-4">
            <form onSubmit={handleAddWatchlistSubmit} className="flex gap-2">
              <StockSearchAutocomplete
                value={newTickerInput}
                onChange={setNewTickerInput}
                onSelect={(sym) => {
                  setNewTickerInput(sym);
                  void addToWatchlist(sym).then((res) => {
                    if (!res.error) setNewTickerInput('');
                    else setWatchlistAddError(res.error);
                  });
                }}
                placeholder="স্টক যোগ করুন (SQURPHARMA)"
                inputClassName="bg-slate-50 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={!newTickerInput.trim() || mutatingTicker !== null}
                aria-label="Add to watchlist"
                className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </form>

            {watchlistAddError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700">
                {watchlistAddError}
              </div>
            )}

            {watchlistLoading ? (
              <div className="py-8 text-center space-y-2">
                <Loader2 className="w-5 h-5 text-blue-700 animate-spin mx-auto" />
                <p className="text-xs text-slate-500">ওয়াচলিস্ট লোড হচ্ছে...</p>
              </div>
            ) : watchlistItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center space-y-2">
                <Bookmark className="w-6 h-6 text-slate-400 mx-auto" />
                <p className="text-xs font-bold text-slate-800">ওয়াচলিস্ট এখনো ফাঁকা</p>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  বাম পাশের স্ক্রিনার কার্ড বা সার্চ থেকে স্টক সেভ করুন।
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[680px] overflow-y-auto pr-0.5">
                {watchlistItems.map((item) => {
                  const sym = item.ticker.toUpperCase();
                  const metrics = metricsByTicker[sym];
                  const sector = findSectorBySymbol(sym);
                  const hasPrice = Boolean(metrics && metrics.price > 0);
                  const isPos = (metrics?.change_pct ?? 0) >= 0;
                  const isEditingNote = editingNoteTicker === sym;

                  return (
                    <article
                      key={item.id}
                      className="border border-slate-200 hover:border-blue-400 rounded-xl p-3.5 bg-slate-50/40 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                            <h3 className="text-sm font-extrabold text-slate-900 truncate">{sym}</h3>
                            <span className="text-[10px] font-semibold text-slate-500">
                              ({metrics?.exchange || 'DSE'})
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">{sector}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void removeFromWatchlist(sym)}
                          disabled={mutatingTicker === sym}
                          title="ওয়াচলিস্ট থেকে সরান"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {metricsLoading && !metrics ? (
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5 py-1">
                          <Loader2 className="w-3 h-3 animate-spin text-blue-600" />
                          <span>দর লোড হচ্ছে...</span>
                        </div>
                      ) : hasPrice ? (
                        <div className="space-y-2">
                          <div className="flex items-baseline justify-between font-mono-num">
                            <span className="text-base font-extrabold text-slate-900">
                              ৳ {metrics.price.toFixed(2)}
                            </span>
                            <span
                              className={`text-xs font-bold ${
                                isPos ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {isPos ? '+' : ''}
                              {metrics.change_pct.toFixed(2)}% · RSI {metrics.rsi.toFixed(1)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] font-mono-num bg-white border border-slate-200/80 rounded-lg px-2.5 py-1.5">
                            <span className="text-rose-700 font-semibold">
                              S1: ৳{metrics.s1.toFixed(2)}
                            </span>
                            <span className="text-emerald-700 font-semibold">
                              R1: ৳{metrics.r1.toFixed(2)}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-500">
                          স্ন্যাপশট পাওয়া যায়নি—অ্যানালাইজারে দেখুন।
                        </div>
                      )}

                      {isEditingNote ? (
                        <div className="space-y-1.5">
                          <input
                            type="text"
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="নোট লিখুন..."
                            className="w-full bg-white border border-blue-300 rounded-lg px-2 py-1 text-[11px] outline-none"
                          />
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingNoteTicker(null)}
                              className="px-2 py-0.5 rounded border border-slate-200 text-[10px] text-slate-600 cursor-pointer"
                            >
                              বাতিল
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSaveNote(sym)}
                              className="px-2 py-0.5 rounded bg-blue-700 text-white text-[10px] font-semibold cursor-pointer"
                            >
                              সেভ
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-600 bg-white rounded-lg px-2 py-1 border border-slate-200/70">
                          <span className="truncate">{item.notes || 'নোট যোগ করুন...'}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteTicker(sym);
                              setNoteDraft(item.notes || '');
                            }}
                            className="text-blue-700 font-semibold hover:underline shrink-0 cursor-pointer"
                          >
                            {item.notes ? 'Edit' : '+ Note'}
                          </button>
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[11px] font-semibold pt-1 border-t border-slate-200/70">
                        <Link
                          to={`/market?symbol=${encodeURIComponent(sym)}&exchange=${metrics?.exchange || 'DSE'}`}
                          className="text-slate-600 hover:text-slate-900"
                        >
                          চার্ট
                        </Link>
                        <Link
                          to={`/analyzer?symbol=${encodeURIComponent(sym)}&exchange=${metrics?.exchange || 'DSE'}`}
                          className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-800"
                        >
                          <span>অ্যানালাইজ</span>
                          <ArrowRight className="w-3 h-3" />
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* My Payment History Section */}
      <section
        id="payment-history-section"
        className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden scroll-mt-20"
      >
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 text-blue-700 flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                My Payment History / আমার পেমেন্ট ইতিহাস
              </h2>
              <p className="text-[11px] text-slate-500">
                আপনার সাবমিট করা প্রতিটি Send Money রিকোয়েস্ট, TrxID এবং অনুমোদন অবস্থা এখানে দেখা যাবে।
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadPaymentHistory()}
            disabled={paymentHistoryLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${paymentHistoryLoading ? 'animate-spin' : ''}`} />
            <span>রিফ্রেশ</span>
          </button>
        </div>

        <div className="p-4 sm:p-6">
          {paymentHistoryLoading && paymentHistory.length === 0 ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
              <span>পেমেন্ট ইতিহাস লোড হচ্ছে...</span>
            </div>
          ) : paymentHistory.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center space-y-2">
              <p className="text-xs font-semibold text-slate-700">
                আপনি এখনো কোনো সাবস্ক্রিপশন পেমেন্ট রিকোয়েস্ট সাবমিট করেননি।
              </p>
              {!isAdminOrSuperAdmin && (
                <button
                  type="button"
                  onClick={() => openUpgradeModal()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer"
                >
                  <Crown className="w-3.5 h-3.5" />
                  <span>
                    {hasFullAccess
                      ? 'মেয়াদ বাড়ান / Extend Subscription'
                      : 'সাবস্ক্রিপশন কিনুন / Unlock Full Access'}
                  </span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {paymentHistory.map((req) => {
                const statusBadge =
                  req.status === 'approved' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Approved</span>
                    </span>
                  ) : req.status === 'rejected' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-800 border border-rose-200">
                      <XCircle className="w-3 h-3" />
                      <span>Rejected</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                      <Clock className="w-3 h-3" />
                      <span>Pending</span>
                    </span>
                  );

                const supportText = [
                  'MukiSoft Stock AI — Payment Verification Support',
                  `User Email: ${user.email || ''}`,
                  `Sender Number: ${req.sender_number}`,
                  `Plan Months: ${req.plan_months} Month(s)`,
                  `Net Amount: ${req.final_amount_bdt} BDT`,
                  `TrxID: ${req.trx_id}`,
                ].join('\n');

                return (
                  <div
                    key={req.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-slate-900 font-mono-num">
                          TrxID: {req.trx_id}
                        </span>
                        {statusBadge}
                        {req.coupon_code && (
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-bold font-mono-num">
                            Coupon: {req.coupon_code}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span>
                          প্ল্যান: <strong className="text-slate-800">{toBanglaDigits(req.plan_months)} মাস</strong>
                        </span>
                        <span>
                          প্রদেয়:{' '}
                          <strong className="text-emerald-700 font-mono-num">
                            ৳ {toBanglaDigits(req.final_amount_bdt)}
                          </strong>
                        </span>
                        <span>
                          প্রেরক: <strong className="font-mono-num text-slate-800">{req.sender_number}</strong>
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {formatBstDateTime(req.created_at)}
                        </span>
                      </div>
                      {req.admin_note && (
                        <div className="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 mt-1">
                          অ্যাডমিন নোট: {req.admin_note}
                        </div>
                      )}
                    </div>

                    {req.status === 'pending' && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <a
                          href={`https://wa.me/${platformSettings.support_whatsapp_number}?text=${encodeURIComponent(
                            supportText
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </a>
                        <a
                          href={`mailto:${platformSettings.support_email}?subject=${encodeURIComponent(
                            `Payment Verification — TrxID: ${req.trx_id}`
                          )}&body=${encodeURIComponent(supportText)}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          <span>Email</span>
                        </a>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
