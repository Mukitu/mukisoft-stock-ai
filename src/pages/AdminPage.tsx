import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Crown,
  Download,
  FileSpreadsheet,
  Gift,
  Loader2,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Tag,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import {
  DEFAULT_PLATFORM_SETTINGS,
  useAuth,
  type PlatformSettings,
  type UserProfile,
  type UserRole,
} from '../context/AuthContext';
import { MARKET_TIMEZONE } from '../config/marketSchedule';
import { toBanglaDigits } from '../utils/quantConsensus';
import {
  ConfirmActionModal,
  type ConfirmActionConfig,
} from '../components/common/ConfirmActionModal';

type AdminTab = 'settings' | 'payments' | 'coupons' | 'users';
type PaymentFilter = 'all' | 'pending' | 'approved' | 'rejected';
type TimeframeFilter =
  | 'all'
  | 'this_month'
  | 'last_month'
  | 'last_2_months'
  | 'last_3_months'
  | 'specific_month';

const PROTECTED_OWNER_EMAIL = 'mukituislamnishat@gmail.com';

interface AdminPaymentRequest {
  id: string;
  user_id: string;
  user_email: string;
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

interface PromoCouponRecord {
  id: string;
  code: string;
  discount_percent: number;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
}

function formatBstDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: MARKET_TIMEZONE,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function getBstYearMonth(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: MARKET_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
    }).format(d);
  } catch {
    const m = String(d.getMonth() + 1).padStart(2, '0');
    return `${d.getFullYear()}-${m}`;
  }
}

function shiftYearMonth(ym: string, deltaMonths: number): string {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return ym;
  const d = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@]/.test(str) && !/^-[0-9]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadUtf8Csv(
  filename: string,
  headers: string[],
  rows: (string | number)[][]
) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function computeUserRemainingDays(u: UserProfile, nowMs: number): {
  days: number;
  kind: 'paid' | 'trial' | 'expired';
} {
  const subMs = u.subscription_ends_at ? Date.parse(u.subscription_ends_at) : 0;
  if (Number.isFinite(subMs) && subMs > nowMs) {
    return { days: Math.max(1, Math.ceil((subMs - nowMs) / 86_400_000)), kind: 'paid' };
  }
  const trialMs = u.trial_ends_at ? Date.parse(u.trial_ends_at) : 0;
  if (Number.isFinite(trialMs) && trialMs > nowMs) {
    return { days: Math.max(1, Math.ceil((trialMs - nowMs) / 86_400_000)), kind: 'trial' };
  }
  return { days: 0, kind: 'expired' };
}

export function AdminPage() {
  const {
    user,
    profile,
    loading,
    profileLoading,
    isSuperAdmin,
    isAdminOrSuperAdmin,
    refreshProfile,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [dataLoading, setDataLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Core datasets
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [payments, setPayments] = useState<AdminPaymentRequest[]>([]);
  const [coupons, setCoupons] = useState<PromoCouponRecord[]>([]);

  // Tab 1: Platform Settings form (Super Admin only)
  const [settingsForm, setSettingsForm] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);

  // Tab 2: Payments filter & actions
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('pending');
  const [timeframeFilter, setTimeframeFilter] = useState<TimeframeFilter>('all');
  const [selectedMonthYm, setSelectedMonthYm] = useState<string>(() =>
    getBstYearMonth(new Date())
  );
  const [couponFilter, setCouponFilter] = useState<string>('all');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [copiedTrxId, setCopiedTrxId] = useState<string | null>(null);
  const [processingPaymentId, setProcessingPaymentId] = useState<string | null>(null);
  const [bulkDeletingPayments, setBulkDeletingPayments] = useState(false);

  // Tab 3: Coupon Manager (Super Admin only)
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponDiscount, setNewCouponDiscount] = useState('20');
  const [newCouponMaxUses, setNewCouponMaxUses] = useState('');
  const [newCouponExpiresAt, setNewCouponExpiresAt] = useState('');
  const [newCouponActive, setNewCouponActive] = useState(true);
  const [creatingCoupon, setCreatingCoupon] = useState(false);
  const [busyCouponId, setBusyCouponId] = useState<string | null>(null);

  // Tab 4: User Directory + Grant Free Access + Role/Delete
  const [userSearch, setUserSearch] = useState('');
  const [customDaysByUser, setCustomDaysByUser] = useState<Record<string, string>>({});
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [roleModalUser, setRoleModalUser] = useState<UserProfile | null>(null);
  const [selectedNewRole, setSelectedNewRole] = useState<UserRole>('user');
  const [grantUser, setGrantUser] = useState<UserProfile | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmActionConfig | null>(null);
  const [grantExpiryInput, setGrantExpiryInput] = useState<string>(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 7 * 86_400_000))
  );
  const [grantField, setGrantField] = useState<'trial_ends_at' | 'subscription_ends_at'>(
    'trial_ends_at'
  );

  const showToast = useCallback((tone: 'success' | 'error', text: string) => {
    setToast({ tone, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const loadAdminData = useCallback(async () => {
    if (!user || !isAdminOrSuperAdmin) return;
    setDataLoading(true);
    setLoadError(null);
    try {
      const requests: PromiseLike<unknown>[] = [
        supabase.from('user_profiles').select('*').order('created_at', { ascending: false }),
        supabase.from('payment_requests').select('*').order('created_at', { ascending: false }),
      ];

      if (isSuperAdmin) {
        requests.push(
          supabase.from('platform_settings').select('*').eq('id', 1).maybeSingle(),
          supabase.from('promo_coupons').select('*').order('created_at', { ascending: false })
        );
      }

      const results = await Promise.all(requests);
      const usersRes = results[0] as { data: UserProfile[] | null; error: Error | null };
      const paymentsRes = results[1] as {
        data: AdminPaymentRequest[] | null;
        error: Error | null;
      };

      if (usersRes.error) throw usersRes.error;
      if (paymentsRes.error) throw paymentsRes.error;

      setUsers(usersRes.data || []);
      setPayments(paymentsRes.data || []);

      if (isSuperAdmin) {
        const settingsRes = results[2] as {
          data: PlatformSettings | null;
          error: Error | null;
        };
        const couponsRes = results[3] as {
          data: PromoCouponRecord[] | null;
          error: Error | null;
        };
        if (settingsRes.error) throw settingsRes.error;
        if (couponsRes.error) throw couponsRes.error;
        if (settingsRes.data) setSettingsForm(settingsRes.data);
        setCoupons(couponsRes.data || []);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'অ্যাডমিন ডেটা লোড করা যায়নি।');
    } finally {
      setDataLoading(false);
    }
  }, [user, isAdminOrSuperAdmin, isSuperAdmin]);

  useEffect(() => {
    if (isAdminOrSuperAdmin) {
      void loadAdminData();
    }
  }, [isAdminOrSuperAdmin, loadAdminData]);

  // Keep non-super-admins off restricted tabs
  useEffect(() => {
    if (!isSuperAdmin && (activeTab === 'settings' || activeTab === 'coupons')) {
      setActiveTab('users');
    }
  }, [isSuperAdmin, activeTab]);

  // Executive KPIs
  const kpis = useMemo(() => {
    const nowMs = Date.now();
    let activeTrials = 0;
    let activePaid = 0;
    for (const u of users) {
      const subMs = u.subscription_ends_at ? Date.parse(u.subscription_ends_at) : 0;
      const trialMs = u.trial_ends_at ? Date.parse(u.trial_ends_at) : 0;
      const hasPaid = Number.isFinite(subMs) && subMs > nowMs;
      const hasTrial = Number.isFinite(trialMs) && trialMs > nowMs;
      if (hasPaid) activePaid += 1;
      else if (hasTrial) activeTrials += 1;
    }

    let pendingCount = 0;
    let approvedCount = 0;
    let rejectedCount = 0;
    let approvedRevenueBdt = 0;
    for (const p of payments) {
      if (p.status === 'pending') pendingCount += 1;
      else if (p.status === 'approved') {
        approvedCount += 1;
        approvedRevenueBdt += Number(p.final_amount_bdt || 0);
      } else if (p.status === 'rejected') {
        rejectedCount += 1;
      }
    }

    return {
      totalUsers: users.length,
      activeTrials,
      activePaid,
      pendingCount,
      approvedCount,
      rejectedCount,
      approvedRevenueBdt: Math.round(approvedRevenueBdt),
    };
  }, [users, payments]);

  const senderNumbersByUserId = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const p of payments) {
      if (!p.user_id || !p.sender_number) continue;
      const list = map.get(p.user_id) || [];
      if (!list.includes(p.sender_number)) {
        list.push(p.sender_number);
        map.set(p.user_id, list);
      }
    }
    return map;
  }, [payments]);

  const totalPaidBdtByUserId = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of payments) {
      if (!p.user_id || p.status !== 'approved') continue;
      map.set(p.user_id, (map.get(p.user_id) || 0) + Number(p.final_amount_bdt || 0));
    }
    return map;
  }, [payments]);

  const couponOptions = useMemo(() => {
    const codeStats = new Map<string, { count: number; approvedRevenue: number }>();
    for (const c of coupons) {
      const code = c.code.trim().toUpperCase();
      if (code && !codeStats.has(code)) {
        codeStats.set(code, { count: 0, approvedRevenue: 0 });
      }
    }
    for (const p of payments) {
      const code = (p.coupon_code || '').trim().toUpperCase();
      if (!code) continue;
      const cur = codeStats.get(code) || { count: 0, approvedRevenue: 0 };
      cur.count += 1;
      if (p.status === 'approved') {
        cur.approvedRevenue += Number(p.final_amount_bdt || 0);
      }
      codeStats.set(code, cur);
    }
    return Array.from(codeStats.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([code, stats]) => ({
        code,
        count: stats.count,
        approvedRevenue: Math.round(stats.approvedRevenue),
      }));
  }, [coupons, payments]);

  const currentBstYm = useMemo(() => getBstYearMonth(new Date()), []);

  const filteredPayments = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    const lastMonthYm = shiftYearMonth(currentBstYm, -1);
    const twoMonthsStartYm = shiftYearMonth(currentBstYm, -1);
    const threeMonthsStartYm = shiftYearMonth(currentBstYm, -2);

    return payments.filter((p) => {
      if (paymentFilter !== 'all' && p.status !== paymentFilter) return false;

      if (timeframeFilter !== 'all') {
        const rowYm = getBstYearMonth(p.created_at);
        if (!rowYm) return false;
        if (timeframeFilter === 'this_month' && rowYm !== currentBstYm) return false;
        if (timeframeFilter === 'last_month' && rowYm !== lastMonthYm) return false;
        if (
          timeframeFilter === 'last_2_months' &&
          (rowYm < twoMonthsStartYm || rowYm > currentBstYm)
        ) {
          return false;
        }
        if (
          timeframeFilter === 'last_3_months' &&
          (rowYm < threeMonthsStartYm || rowYm > currentBstYm)
        ) {
          return false;
        }
        if (
          timeframeFilter === 'specific_month' &&
          selectedMonthYm &&
          rowYm !== selectedMonthYm
        ) {
          return false;
        }
      }

      if (couponFilter === 'none') {
        if ((p.coupon_code || '').trim() !== '') return false;
      } else if (couponFilter !== 'all') {
        if ((p.coupon_code || '').trim().toUpperCase() !== couponFilter) return false;
      }

      if (!q) return true;
      return (
        p.user_email.toLowerCase().includes(q) ||
        p.sender_number.toLowerCase().includes(q) ||
        p.trx_id.toLowerCase().includes(q) ||
        (p.coupon_code || '').toLowerCase().includes(q)
      );
    });
  }, [
    payments,
    paymentFilter,
    timeframeFilter,
    selectedMonthYm,
    couponFilter,
    paymentSearch,
    currentBstYm,
  ]);

  const filteredPaymentSummary = useMemo(() => {
    let approvedCount = 0;
    let pendingCount = 0;
    let rejectedCount = 0;
    let approvedGrossBdt = 0;
    let approvedDiscountBdt = 0;
    let approvedNetBdt = 0;
    let allFilteredGrossBdt = 0;
    let allFilteredDiscountBdt = 0;
    let allFilteredNetBdt = 0;

    for (const p of filteredPayments) {
      const base = Number(p.base_amount_bdt || 0);
      const disc = Number(p.discount_amount_bdt || 0);
      const net = Number(p.final_amount_bdt || 0);

      allFilteredGrossBdt += base;
      allFilteredDiscountBdt += disc;
      allFilteredNetBdt += net;

      if (p.status === 'approved') {
        approvedCount += 1;
        approvedGrossBdt += base;
        approvedDiscountBdt += disc;
        approvedNetBdt += net;
      } else if (p.status === 'pending') {
        pendingCount += 1;
      } else if (p.status === 'rejected') {
        rejectedCount += 1;
      }
    }

    return {
      totalCount: filteredPayments.length,
      approvedCount,
      pendingCount,
      rejectedCount,
      approvedGrossBdt: Math.round(approvedGrossBdt),
      approvedDiscountBdt: Math.round(approvedDiscountBdt),
      approvedNetBdt: Math.round(approvedNetBdt),
      allFilteredGrossBdt: Math.round(allFilteredGrossBdt),
      allFilteredDiscountBdt: Math.round(allFilteredDiscountBdt),
      allFilteredNetBdt: Math.round(allFilteredNetBdt),
    };
  }, [filteredPayments]);

  const hasActivePaymentFilter =
    paymentFilter !== 'all' ||
    timeframeFilter !== 'all' ||
    couponFilter !== 'all' ||
    paymentSearch.trim() !== '';

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      const phones = senderNumbersByUserId.get(u.id) || [];
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        phones.some((num) => num.toLowerCase().includes(q))
      );
    });
  }, [users, userSearch, senderNumbersByUserId]);

  const activePaidFilteredUsers = useMemo(() => {
    const nowMs = Date.now();
    return filteredUsers.filter((u) => {
      const subMs = u.subscription_ends_at ? Date.parse(u.subscription_ends_at) : 0;
      return Number.isFinite(subMs) && subMs > nowMs;
    });
  }, [filteredUsers]);

  if (loading || (user && profileLoading && !profile)) {
    return (
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-16 flex-1 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-semibold text-slate-600">
          <Loader2 className="w-5 h-5 text-blue-700 animate-spin" />
          <span>অ্যাডমিন প্যানেল যাচাই হচ্ছে...</span>
        </div>
      </main>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: '/admin' }} />;
  }

  if (!isAdminOrSuperAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  // Tab 1: Save Platform Settings (Super Admin only)
  const executeSaveSettings = async (payload: {
    free_trial_days: number;
    monthly_price_bdt: number;
    yearly_price_bdt: number;
    payment_method_label: string;
    payment_receiver_number: string;
    support_whatsapp_number: string;
    support_email: string;
  }) => {
    if (!isSuperAdmin) return;
    setSavingSettings(true);
    try {
      const { data, error } = await supabase
        .from('platform_settings')
        .update(payload)
        .eq('id', 1)
        .select('*')
        .single();

      if (error) {
        showToast('error', `সেটিংস সেভ করা যায়নি: ${error.message}`);
        return;
      }

      if (data) {
        setSettingsForm(data as PlatformSettings);
      }
      await refreshProfile();
      showToast(
        'success',
        'প্ল্যাটফর্ম সেটিংস সফলভাবে সংরক্ষিত হয়েছে — এখন চেকআউট ও নতুন সাইন-আপে তাৎক্ষণিক কার্যকর হবে।'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveSettings = (e: FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    const payload = {
      free_trial_days: Math.max(0, Math.floor(Number(settingsForm.free_trial_days) || 0)),
      monthly_price_bdt: Math.max(0, Number(settingsForm.monthly_price_bdt) || 0),
      yearly_price_bdt: Math.max(0, Number(settingsForm.yearly_price_bdt) || 0),
      payment_method_label: settingsForm.payment_method_label.trim(),
      payment_receiver_number: settingsForm.payment_receiver_number.trim(),
      support_whatsapp_number: settingsForm.support_whatsapp_number.replace(/\D/g, ''),
      support_email: settingsForm.support_email.trim(),
    };

    setConfirmAction({
      tone: 'warning',
      title: 'প্ল্যাটফর্ম সেটিংস পরিবর্তন নিশ্চিত করুন',
      message:
        'আপনি কি নিশ্চিত যে নতুন মূল্য, ফ্রি ট্রায়াল ও পেমেন্ট রিসিভার তথ্য সংরক্ষণ করতে চান? সংরক্ষণ করলে সাথে সাথে সব ব্যবহারকারীর চেকআউট ও সাইন-আপে কার্যকর হবে।',
      details: [
        { label: 'Free Trial', value: `${payload.free_trial_days} দিন`, mono: true },
        { label: 'Monthly Price', value: `৳ ${payload.monthly_price_bdt}`, mono: true },
        { label: 'Yearly Price', value: `৳ ${payload.yearly_price_bdt}`, mono: true },
        { label: 'Payment Method', value: payload.payment_method_label },
        { label: 'Receiver Number', value: payload.payment_receiver_number, mono: true },
        { label: 'WhatsApp / Email', value: `${payload.support_whatsapp_number} · ${payload.support_email}` },
      ],
      confirmLabel: 'সেটিংস সেভ নিশ্চিত করুন',
      onConfirm: () => executeSaveSettings(payload),
    });
  };

  // Tab 2: Approve / Reject Payments (Super Admin only)
  const handleCopyTrx = async (trxId: string) => {
    try {
      await navigator.clipboard.writeText(trxId);
      setCopiedTrxId(trxId);
      window.setTimeout(() => setCopiedTrxId(null), 2000);
    } catch {
      // Ignore clipboard error
    }
  };

  const executeApprovePayment = async (req: AdminPaymentRequest) => {
    if (!isSuperAdmin) return;
    setProcessingPaymentId(req.id);
    try {
      const { error } = await supabase.rpc('approve_verified_payment_request', {
        p_request_id: req.id,
        p_mode: 'manual_admin',
      });

      if (error) {
        showToast('error', `অ্যাপ্রুভ করা যায়নি: ${error.message}`);
        return;
      }

      // Non-blocking sync back to payment.skillproof.top so manually approved TrxID is marked claimed
      void fetch(
        `https://payment.skillproof.top/verify_stock_payment.php?verify=${encodeURIComponent(
          req.trx_id
        )}&sender=${encodeURIComponent(req.sender_number)}&claim=1`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        }
      ).catch(() => {});

      showToast(
        'success',
        `TrxID ${req.trx_id} অনুমোদিত হয়েছে এবং ${req.user_email}-এর মেয়াদ +${req.plan_months * 30} দিন বাড়ানো হয়েছে।`
      );
      await Promise.all([loadAdminData(), refreshProfile()]);
    } finally {
      setProcessingPaymentId(null);
    }
  };

  const requestApprovePayment = (req: AdminPaymentRequest) => {
    if (!isSuperAdmin) return;
    setConfirmAction({
      tone: 'primary',
      title: 'পেমেন্ট অ্যাপ্রুভ নিশ্চিত করুন (Approve Payment)',
      message:
        'আপনি কি নিশ্চিতভাবে এই পেমেন্ট রিকোয়েস্টটি অ্যাপ্রুভ করতে চান? নিশ্চিত করলে ইউজারের সাবস্ক্রিপশন স্বয়ংক্রিয়ভাবে চালু হয়ে যাবে।',
      details: [
        { label: 'User Email', value: req.user_email },
        { label: 'Sender Number', value: req.sender_number, mono: true },
        { label: 'Transaction ID', value: req.trx_id, mono: true },
        { label: 'Plan Duration', value: `${req.plan_months} মাস (+${req.plan_months * 30} দিন)`, mono: true },
        { label: 'Net Amount', value: `৳ ${req.final_amount_bdt}`, mono: true },
      ],
      confirmLabel: 'অ্যাপ্রুভ নিশ্চিত করুন',
      onConfirm: () => executeApprovePayment(req),
    });
  };

  const executeRejectPayment = async (req: AdminPaymentRequest, note: string) => {
    if (!isSuperAdmin) return;
    setProcessingPaymentId(req.id);
    try {
      const { error } = await supabase
        .from('payment_requests')
        .update({
          status: 'rejected',
          resolved_at: new Date().toISOString(),
          admin_note: note.trim() || null,
        })
        .eq('id', req.id);

      if (error) {
        showToast('error', `বাতিল করা যায়নি: ${error.message}`);
        return;
      }

      showToast('success', `TrxID ${req.trx_id} বাতিল (Rejected) করা হয়েছে।`);
      await loadAdminData();
    } finally {
      setProcessingPaymentId(null);
    }
  };

  const requestRejectPayment = (req: AdminPaymentRequest) => {
    if (!isSuperAdmin) return;
    setConfirmAction({
      tone: 'danger',
      title: 'পেমেন্ট রিকোয়েস্ট বাতিল (Reject) করুন',
      message:
        'আপনি কি নিশ্চিত যে এই পেমেন্ট রিকোয়েস্টটি বাতিল (Reject) করতে চান? চাইলে নিচে বাতিলের কারণ উল্লেখ করতে পারেন।',
      details: [
        { label: 'User Email', value: req.user_email },
        { label: 'Sender Number', value: req.sender_number, mono: true },
        { label: 'Transaction ID', value: req.trx_id, mono: true },
        { label: 'Net Amount', value: `৳ ${req.final_amount_bdt}`, mono: true },
      ],
      noteLabel: 'বাতিলের কারণ (ঐচ্ছিক Admin Note)',
      notePlaceholder: 'যেমন: TrxID পাওয়া যায়নি বা টাকা কম পাঠানো হয়েছে...',
      confirmLabel: 'Reject নিশ্চিত করুন',
      onConfirm: (note) => executeRejectPayment(req, note),
    });
  };

  // Exports & Bulk Delete for Payments
  const timeframeLabelMap: Record<TimeframeFilter, string> = {
    all: 'সব সময় (All Time)',
    this_month: `এই মাস (${currentBstYm})`,
    last_month: `গত মাস (${shiftYearMonth(currentBstYm, -1)})`,
    last_2_months: `গত ২ মাস (${shiftYearMonth(currentBstYm, -1)} – ${currentBstYm})`,
    last_3_months: `গত ৩ মাস (${shiftYearMonth(currentBstYm, -2)} – ${currentBstYm})`,
    specific_month: `মাস: ${selectedMonthYm}`,
  };

  const handleExportPaidSubscribersCsv = () => {
    const nowMs = Date.now();
    const rows = activePaidFilteredUsers.map((u) => {
      const phones = senderNumbersByUserId.get(u.id) || [];
      const rem = computeUserRemainingDays(u, nowMs);
      const totalPaid = Math.round(totalPaidBdtByUserId.get(u.id) || 0);
      return [
        u.full_name || '—',
        u.email,
        phones.length > 0 ? phones.join(' / ') : '—',
        u.role,
        formatBstDate(u.subscription_ends_at),
        rem.days,
        totalPaid,
      ];
    });

    if (rows.length === 0) {
      showToast('error', 'ডাউনলোড করার মতো কোনো সক্রিয় পেইড সাবস্ক্রাইবার পাওয়া যায়নি।');
      return;
    }

    const totalRevenue = rows.reduce((sum, r) => sum + Number(r[6] || 0), 0);
    rows.push(['TOTAL ACTIVE PAID', `${rows.length} users`, '', '', '', '', totalRevenue]);

    downloadUtf8Csv(
      `mukisoft-paid-subscribers-${currentBstYm}.csv`,
      [
        'Full Name',
        'Email',
        'Phone / Sender Number',
        'Role',
        'Subscription Ends (BST)',
        'Remaining Days',
        'Total Paid BDT',
      ],
      rows
    );
    showToast('success', `${activePaidFilteredUsers.length} জন সক্রিয় পেইড সাবস্ক্রাইবারের CSV ডাউনলোড হয়েছে।`);
  };

  const handleExportFilteredPaymentsCsv = () => {
    if (filteredPayments.length === 0) {
      showToast('error', 'এক্সপোর্ট করার মতো কোনো পেমেন্ট রেকর্ড নেই।');
      return;
    }

    const rows: (string | number)[][] = filteredPayments.map((p) => [
      formatBstDate(p.created_at),
      p.user_email,
      p.sender_number,
      p.trx_id,
      p.plan_months,
      p.coupon_code || '—',
      Math.round(Number(p.base_amount_bdt || 0)),
      Math.round(Number(p.discount_amount_bdt || 0)),
      Math.round(Number(p.final_amount_bdt || 0)),
      p.status,
      p.verification_mode,
    ]);

    rows.push([
      `FILTERED TOTAL (${filteredPaymentSummary.totalCount} txns)`,
      `Approved: ${filteredPaymentSummary.approvedCount} | Pending: ${filteredPaymentSummary.pendingCount} | Rejected: ${filteredPaymentSummary.rejectedCount}`,
      '',
      '',
      '',
      couponFilter === 'all' ? 'All' : couponFilter,
      filteredPaymentSummary.allFilteredGrossBdt,
      filteredPaymentSummary.allFilteredDiscountBdt,
      filteredPaymentSummary.allFilteredNetBdt,
      '',
      '',
    ]);

    rows.push([
      `APPROVED COLLECTED REVENUE (${filteredPaymentSummary.approvedCount} txns)`,
      timeframeLabelMap[timeframeFilter],
      '',
      '',
      '',
      '',
      filteredPaymentSummary.approvedGrossBdt,
      filteredPaymentSummary.approvedDiscountBdt,
      filteredPaymentSummary.approvedNetBdt,
      'approved',
      '',
    ]);

    const slug = `${timeframeFilter}${couponFilter !== 'all' ? `-${couponFilter.toLowerCase()}` : ''}`;
    downloadUtf8Csv(
      `mukisoft-payments-report-${slug}-${currentBstYm}.csv`,
      [
        'Date (BST)',
        'User Email',
        'Sender Number',
        'TrxID',
        'Plan Months',
        'Coupon Code',
        'Base BDT',
        'Discount BDT',
        'Net Paid BDT',
        'Status',
        'Verification Mode',
      ],
      rows
    );
    showToast('success', `${filteredPayments.length}-টি পেমেন্ট রেকর্ডের CSV রিপোর্ট ডাউনলোড হয়েছে।`);
  };

  const handlePrintPaymentsReport = () => {
    if (filteredPayments.length === 0) {
      showToast('error', 'প্রিন্ট করার মতো কোনো পেমেন্ট রেকর্ড নেই।');
      return;
    }

    const printWin = window.open('', '_blank', 'width=1050,height=780');
    if (!printWin) {
      showToast('error', 'পপ-আপ ব্লক করা আছে — অনুগ্রহ করে ব্রাউজারে পপ-আপ অনুমতি দিন।');
      return;
    }

    const rowsHtml = filteredPayments
      .map(
        (p) => `
        <tr>
          <td>${escapeHtml(formatBstDate(p.created_at))}</td>
          <td>${escapeHtml(p.user_email)}<br/><small style="color:#64748b">${escapeHtml(p.sender_number)}</small></td>
          <td style="font-family:monospace;font-weight:700">${escapeHtml(p.trx_id)}</td>
          <td style="text-align:center">${escapeHtml(p.plan_months)}m</td>
          <td>${escapeHtml(p.coupon_code || '—')}</td>
          <td style="text-align:right">৳${Math.round(Number(p.base_amount_bdt || 0))}</td>
          <td style="text-align:right">৳${Math.round(Number(p.discount_amount_bdt || 0))}</td>
          <td style="text-align:right;font-weight:700">৳${Math.round(Number(p.final_amount_bdt || 0))}</td>
          <td>${escapeHtml(p.status)} (${escapeHtml(p.verification_mode)})</td>
        </tr>`
      )
      .join('');

    const html = `<!doctype html>
<html lang="bn">
<head>
  <meta charset="utf-8" />
  <title>MukiSoft Stock AI — Payment & Coupon Financial Report</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 24px; font-size: 12px; }
    h1 { font-size: 18px; margin: 0 0 4px 0; }
    .meta { color: #475569; font-size: 11px; margin-bottom: 16px; }
    .summary { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
    .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; background: #f8fafc; }
    .card .lbl { font-size: 10px; color: #64748b; text-transform: uppercase; }
    .card .val { font-size: 16px; font-weight: 800; margin-top: 3px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th, td { border: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 700; }
    tfoot td { background: #ecfdf5; font-weight: 800; }
    @media print { body { margin: 10mm; } }
  </style>
</head>
<body>
  <h1>MukiSoft Stock AI — Payment &amp; Coupon Financial Report</h1>
  <div class="meta">
    Generated: ${escapeHtml(formatBstDate(new Date().toISOString()))} (BST) &nbsp;|&nbsp;
    Timeframe: ${escapeHtml(timeframeLabelMap[timeframeFilter])} &nbsp;|&nbsp;
    Coupon: ${escapeHtml(couponFilter === 'all' ? 'All Coupons' : couponFilter === 'none' ? 'No Coupon' : couponFilter)} &nbsp;|&nbsp;
    Status: ${escapeHtml(paymentFilter.toUpperCase())}
  </div>
  <div class="summary">
    <div class="card"><div class="lbl">Transactions</div><div class="val">${filteredPaymentSummary.totalCount}</div><div style="font-size:10px;color:#475569">App: ${filteredPaymentSummary.approvedCount} · Pen: ${filteredPaymentSummary.pendingCount} · Rej: ${filteredPaymentSummary.rejectedCount}</div></div>
    <div class="card"><div class="lbl">Approved Gross</div><div class="val">৳ ${filteredPaymentSummary.approvedGrossBdt}</div></div>
    <div class="card"><div class="lbl">Coupon Discount</div><div class="val">-৳ ${filteredPaymentSummary.approvedDiscountBdt}</div></div>
    <div class="card"><div class="lbl">Net Collected Revenue</div><div class="val" style="color:#047857">৳ ${filteredPaymentSummary.approvedNetBdt}</div></div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Date (BST)</th><th>User &amp; Sender</th><th>TrxID</th><th>Plan</th><th>Coupon</th><th>Base</th><th>Discount</th><th>Net Paid</th><th>Status / Mode</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
    <tfoot>
      <tr>
        <td colspan="5">Approved Collected Revenue Total (${filteredPaymentSummary.approvedCount} approved txns)</td>
        <td style="text-align:right">৳${filteredPaymentSummary.approvedGrossBdt}</td>
        <td style="text-align:right">-৳${filteredPaymentSummary.approvedDiscountBdt}</td>
        <td style="text-align:right">৳${filteredPaymentSummary.approvedNetBdt}</td>
        <td>—</td>
      </tr>
    </tfoot>
  </table>
</body>
</html>`;

    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    printWin.focus();
    window.setTimeout(() => {
      printWin.print();
    }, 250);
  };

  const executeBulkDeletePayments = async (rowsToDelete: AdminPaymentRequest[]) => {
    if (!isSuperAdmin || rowsToDelete.length === 0) return;
    setBulkDeletingPayments(true);
    try {
      const ids = rowsToDelete.map((r) => r.id);
      const chunkSize = 200;
      for (let i = 0; i < ids.length; i += chunkSize) {
        const batch = ids.slice(i, i + chunkSize);
        const { error } = await supabase.from('payment_requests').delete().in('id', batch);
        if (error) {
          showToast('error', `পেমেন্ট ডিলিট করা যায়নি: ${error.message}`);
          return;
        }
      }
      showToast(
        'success',
        `${rowsToDelete.length}-টি পেমেন্ট রিকোয়েস্ট স্থায়ীভাবে মুছে ফেলা হয়েছে (ইউজারের সাবস্ক্রিপশন মেয়াদ অপরিবর্তিত রয়েছে)।`
      );
      await loadAdminData();
    } finally {
      setBulkDeletingPayments(false);
    }
  };

  const requestBulkDeletePayments = (scope: 'all' | 'filtered') => {
    if (!isSuperAdmin) return;
    const targets = scope === 'all' ? payments : filteredPayments;
    if (targets.length === 0) return;

    setConfirmAction({
      tone: 'danger',
      title:
        scope === 'all'
          ? 'সব পেমেন্ট রিকোয়েস্ট ডিলিট সতর্কতা (Delete All)'
          : 'ফিল্টার করা পেমেন্ট ডিলিট সতর্কতা (Delete Filtered)',
      message: `আপনি কি নিশ্চিত যে ${targets.length}-টি পেমেন্ট রিকোয়েস্ট স্থায়ীভাবে মুছে ফেলতে চান? এটি আর ফিরিয়ে আনা যাবে না।`,
      details: [
        { label: 'Scope', value: scope === 'all' ? 'All Payment Requests' : 'Currently Filtered Requests' },
        { label: 'Records to Delete', value: `${targets.length} টি`, mono: true },
        {
          label: 'User Access Impact',
          value: 'কোনো ইউজারের সক্রিয় সাবস্ক্রিপশন মেয়াদ কমবে না বা রিসেট হবে না',
        },
      ],
      confirmLabel: `হ্যাঁ, ${targets.length}-টি মুছে ফেলুন`,
      onConfirm: () => executeBulkDeletePayments(targets),
    });
  };

  // Tab 3: Promo Coupons (Super Admin only)
  const handleCreateCoupon = async (e: FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    const cleanCode = newCouponCode.trim().toUpperCase();
    const pct = Number(newCouponDiscount);
    const maxUses = newCouponMaxUses.trim()
      ? Math.max(1, Math.floor(Number(newCouponMaxUses)))
      : null;
    const expiresIso = newCouponExpiresAt.trim()
      ? new Date(newCouponExpiresAt).toISOString()
      : null;

    if (!cleanCode) {
      showToast('error', 'অনুগ্রহ করে একটি কুপন কোড লিখুন।');
      return;
    }
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      showToast('error', 'ডিসকাউন্ট অবশ্যই ১ থেকে ১০০ এর মধ্যে হতে হবে।');
      return;
    }

    setCreatingCoupon(true);
    try {
      const { error } = await supabase.from('promo_coupons').insert({
        code: cleanCode,
        discount_percent: pct,
        max_uses: maxUses,
        expires_at: expiresIso,
        is_active: newCouponActive,
      });

      if (error) {
        showToast(
          'error',
          error.code === '23505'
            ? 'এই কুপন কোডটি ইতিমধ্যেই বিদ্যমান।'
            : `কুপন তৈরি করা যায়নি: ${error.message}`
        );
        return;
      }

      setNewCouponCode('');
      setNewCouponDiscount('20');
      setNewCouponMaxUses('');
      setNewCouponExpiresAt('');
      setNewCouponActive(true);
      showToast('success', `নতুন কুপন ${cleanCode} (${pct}% ছাড়) তৈরি হয়েছে।`);
      await loadAdminData();
    } finally {
      setCreatingCoupon(false);
    }
  };

  const executeToggleCouponActive = async (coupon: PromoCouponRecord) => {
    if (!isSuperAdmin) return;
    setBusyCouponId(coupon.id);
    try {
      const { error } = await supabase
        .from('promo_coupons')
        .update({ is_active: !coupon.is_active })
        .eq('id', coupon.id);

      if (error) {
        showToast('error', `স্ট্যাটাস পরিবর্তন করা যায়নি: ${error.message}`);
        return;
      }
      setCoupons((prev) =>
        prev.map((c) => (c.id === coupon.id ? { ...c, is_active: !coupon.is_active } : c))
      );
      showToast(
        'success',
        `কুপন ${coupon.code} ${!coupon.is_active ? 'সক্রিয়' : 'নিষ্ক্রিয়'} করা হয়েছে।`
      );
    } finally {
      setBusyCouponId(null);
    }
  };

  const requestToggleCouponActive = (coupon: PromoCouponRecord) => {
    if (!isSuperAdmin) return;
    const nextStatusLabel = !coupon.is_active ? 'সক্রিয় (Active)' : 'নিষ্ক্রিয় (Inactive)';
    setConfirmAction({
      tone: 'warning',
      title: 'প্রোমো কুপন স্ট্যাটাস পরিবর্তন',
      message: `আপনি কি কুপন ${coupon.code}-কে ${nextStatusLabel} করতে চান?`,
      details: [
        { label: 'Coupon Code', value: coupon.code, mono: true },
        { label: 'Discount', value: `-${coupon.discount_percent}%`, mono: true },
        { label: 'New Status', value: nextStatusLabel },
      ],
      confirmLabel: 'স্ট্যাটাস পরিবর্তন নিশ্চিত করুন',
      onConfirm: () => executeToggleCouponActive(coupon),
    });
  };

  const executeDeleteCoupon = async (coupon: PromoCouponRecord) => {
    if (!isSuperAdmin) return;
    setBusyCouponId(coupon.id);
    try {
      const { error } = await supabase.from('promo_coupons').delete().eq('id', coupon.id);
      if (error) {
        showToast('error', `কুপন মুছে ফেলা যায়নি: ${error.message}`);
        return;
      }
      setCoupons((prev) => prev.filter((c) => c.id !== coupon.id));
      showToast('success', `কুপন ${coupon.code} ডিলিট করা হয়েছে।`);
    } finally {
      setBusyCouponId(null);
    }
  };

  const requestDeleteCoupon = (coupon: PromoCouponRecord) => {
    if (!isSuperAdmin) return;
    setConfirmAction({
      tone: 'danger',
      title: 'প্রোমো কুপন ডিলিট নিশ্চিতকরণ',
      message: `আপনি কি নিশ্চিতভাবে কুপন ${coupon.code} স্থায়ীভাবে মুছে ফেলতে চান? এটি আর পুনরুদ্ধার করা যাবে না।`,
      details: [
        { label: 'Coupon Code', value: coupon.code, mono: true },
        { label: 'Discount', value: `-${coupon.discount_percent}%`, mono: true },
        {
          label: 'Usage',
          value: `${coupon.used_count} / ${coupon.max_uses === null ? '∞' : coupon.max_uses}`,
          mono: true,
        },
      ],
      confirmLabel: 'হ্যাঁ, ডিলিট করুন',
      onConfirm: () => executeDeleteCoupon(coupon),
    });
  };

  // Tab 4: User Day Adjustments, Grant Free Access, Role Toggle & Delete
  const executeAdjustUserDays = async (
    targetUser: UserProfile,
    deltaDays: number,
    nextIso: string,
    nextMs: number
  ) => {
    setBusyUserId(targetUser.id);
    try {
      const nowMs = Date.now();
      const updateFields: Partial<UserProfile> = {
        subscription_ends_at: nextIso,
      };
      if (deltaDays < 0 && nextMs <= nowMs) {
        updateFields.trial_ends_at = new Date(nowMs - 1000).toISOString();
      }

      const { error } = await supabase
        .from('user_profiles')
        .update(updateFields)
        .eq('id', targetUser.id);

      if (error) {
        showToast('error', `মেয়াদ আপডেট করা যায়নি: ${error.message}`);
        return;
      }

      setCustomDaysByUser((prev) => ({ ...prev, [targetUser.id]: '' }));
      showToast(
        'success',
        `${targetUser.email}-এর সাবস্ক্রিপশন ${deltaDays > 0 ? `+${deltaDays}` : deltaDays} দিন আপডেট হয়েছে।`
      );
      await Promise.all([loadAdminData(), refreshProfile()]);
    } finally {
      setBusyUserId(null);
    }
  };

  const requestAdjustUserDays = (targetUser: UserProfile, deltaDays: number) => {
    if (!Number.isFinite(deltaDays) || deltaDays === 0) {
      showToast('error', 'সঠিক দিন সংখ্যা লিখুন (০ ব্যতীত)।');
      return;
    }
    const cleanDays = Math.trunc(deltaDays);
    if (cleanDays === 0) return;

    const nowMs = Date.now();
    const subMs = targetUser.subscription_ends_at ? Date.parse(targetUser.subscription_ends_at) : 0;
    const baseMs = Number.isFinite(subMs) && subMs > nowMs ? subMs : nowMs;
    const nextMs = baseMs + cleanDays * 86_400_000;
    const nextIso = new Date(nextMs).toISOString();

    setConfirmAction({
      tone: cleanDays < 0 ? 'danger' : 'primary',
      title:
        cleanDays > 0
          ? `সাবস্ক্রিপশন +${cleanDays} দিন বাড়ানো নিশ্চিত করুন`
          : `সাবস্ক্রিপশন ${cleanDays} দিন কমানো নিশ্চিত করুন`,
      message: `আপনি কি নিশ্চিত যে এই ব্যবহারকারীর সাবস্ক্রিপশন মেয়াদ ${cleanDays > 0 ? `+${cleanDays}` : cleanDays} দিন পরিবর্তন করতে চান?`,
      details: [
        { label: 'Full Name', value: targetUser.full_name || '—' },
        { label: 'Email', value: targetUser.email },
        { label: 'Adjustment', value: `${cleanDays > 0 ? `+${cleanDays}` : cleanDays} দিন`, mono: true },
        { label: 'New Expiry Date', value: formatBstDate(nextIso), mono: true },
      ],
      confirmLabel: 'নিশ্চিত করুন (Confirm)',
      onConfirm: () => executeAdjustUserDays(targetUser, cleanDays, nextIso, nextMs),
    });
  };

  const handleOpenGrantModal = (targetUser: UserProfile) => {
    setGrantUser(targetUser);
    setGrantField('trial_ends_at');
    setGrantExpiryInput(toLocalDateTimeInputValue(new Date(Date.now() + 7 * 86_400_000)));
  };

  const handleApplyGrantPreset = (days: number) => {
    setGrantExpiryInput(toLocalDateTimeInputValue(new Date(Date.now() + days * 86_400_000)));
  };

  const executeGrantAccess = async (
    targetUser: UserProfile,
    field: 'trial_ends_at' | 'subscription_ends_at',
    targetIso: string
  ) => {
    setBusyUserId(targetUser.id);
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({ [field]: targetIso })
        .eq('id', targetUser.id);

      if (error) {
        showToast('error', `ফ্রি অ্যাক্সেস প্রদান করা যায়নি: ${error.message}`);
        return;
      }

      showToast(
        'success',
        `${targetUser.email}-কে ${formatBstDate(targetIso)} পর্যন্ত ফুল অ্যাক্সেস দেওয়া হয়েছে।`
      );
      setGrantUser(null);
      await Promise.all([loadAdminData(), refreshProfile()]);
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmGrantAccess = (e: FormEvent) => {
    e.preventDefault();
    if (!grantUser) return;
    const parsed = new Date(grantExpiryInput);
    if (Number.isNaN(parsed.getTime())) {
      showToast('error', 'সঠিক মেয়াদ উত্তীর্ণের তারিখ ও সময় নির্বাচন করুন।');
      return;
    }
    const targetUser = grantUser;
    const targetField = grantField;
    const targetIso = parsed.toISOString();

    setConfirmAction({
      tone: 'primary',
      title: 'ফ্রি অ্যাক্সেস প্রদান নিশ্চিত করুন (Grant Access)',
      message:
        'নির্ধারিত তারিখ ও সময় পর্যন্ত এই ব্যবহারকারীর ফুল প্রিমিয়াম অ্যাক্সেস চালু হবে এবং সময় শেষে স্বয়ংক্রিয়ভাবে বন্ধ হবে।',
      details: [
        { label: 'Full Name', value: targetUser.full_name || '—' },
        { label: 'Email', value: targetUser.email },
        {
          label: 'Target Field',
          value: targetField === 'trial_ends_at' ? 'Free Trial (trial_ends_at)' : 'Pro Access (subscription_ends_at)',
        },
        { label: 'New Expiry Date', value: formatBstDate(targetIso), mono: true },
      ],
      confirmLabel: 'অ্যাক্সেস চালু নিশ্চিত করুন',
      onConfirm: () => executeGrantAccess(targetUser, targetField, targetIso),
    });
  };

  const executeRevokeUserAccess = async (targetUser: UserProfile) => {
    setBusyUserId(targetUser.id);
    try {
      const pastIso = new Date(Date.now() - 1000).toISOString();
      const { error } = await supabase
        .from('user_profiles')
        .update({
          subscription_ends_at: null,
          trial_ends_at: pastIso,
        })
        .eq('id', targetUser.id);

      if (error) {
        showToast('error', `অ্যাক্সেস রিসেট করা যায়নি: ${error.message}`);
        return;
      }

      showToast('success', `${targetUser.email}-এর প্রো ও ট্রায়াল অ্যাক্সেস রিসেট করা হয়েছে।`);
      await Promise.all([loadAdminData(), refreshProfile()]);
    } finally {
      setBusyUserId(null);
    }
  };

  const requestRevokeUserAccess = (targetUser: UserProfile) => {
    const rem = computeUserRemainingDays(targetUser, Date.now());
    setConfirmAction({
      tone: 'danger',
      title: 'সাবস্ক্রিপশন ও ট্রায়াল রিসেট সতর্কতা (Reset Access)',
      message: `আপনি কি নিশ্চিত যে এই ইউজারের (${targetUser.email}) সাবস্ক্রিপশন ও ট্রায়াল মেয়াদ রিসেট (0 দিন) করতে চান? নিশ্চিত করলে ইউজারের প্রিমিয়াম অ্যাক্সেস সাথে সাথে বন্ধ হয়ে যাবে।`,
      details: [
        { label: 'Full Name', value: targetUser.full_name || '—' },
        { label: 'Email', value: targetUser.email },
        {
          label: 'Current Access',
          value:
            rem.kind === 'paid'
              ? `${rem.days}d left (Paid)`
              : rem.kind === 'trial'
                ? `${rem.days}d trial`
                : '0d expired',
          mono: true,
        },
        { label: 'Result After Reset', value: '0 দিন (সব প্রো অ্যাক্সেস বন্ধ)', mono: true },
      ],
      confirmLabel: 'হ্যাঁ, রিসেট করুন',
      onConfirm: () => executeRevokeUserAccess(targetUser),
    });
  };

  const executeRoleUpdate = async (targetUser: UserProfile, newRole: UserRole) => {
    if (!isSuperAdmin) return;
    const isProtected = targetUser.email.trim().toLowerCase() === PROTECTED_OWNER_EMAIL;
    if (isProtected || targetUser.id === user.id) {
      showToast('error', 'সুরক্ষিত ওনার বা নিজের রোল পরিবর্তন করা যাবে না।');
      setRoleModalUser(null);
      return;
    }

    setBusyUserId(targetUser.id);
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({ role: newRole })
        .eq('id', targetUser.id);

      if (error) {
        showToast('error', `রোল আপডেট করা যায়নি: ${error.message}`);
        return;
      }

      showToast('success', `${targetUser.email}-এর রোল এখন ${newRole}।`);
      setRoleModalUser(null);
      await loadAdminData();
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmRoleUpdate = () => {
    if (!roleModalUser || !isSuperAdmin) return;
    const isProtected = roleModalUser.email.trim().toLowerCase() === PROTECTED_OWNER_EMAIL;
    if (isProtected || roleModalUser.id === user.id) {
      showToast('error', 'সুরক্ষিত ওনার বা নিজের রোল পরিবর্তন করা যাবে না।');
      setRoleModalUser(null);
      return;
    }

    const targetUser = roleModalUser;
    const nextRole = selectedNewRole;
    setConfirmAction({
      tone: 'warning',
      title: 'ইউজার রোল পরিবর্তন নিশ্চিত করুন (Change Role)',
      message: `আপনি কি নিশ্চিতভাবে ${targetUser.email}-এর রোল "${targetUser.role}" থেকে "${nextRole}"-এ পরিবর্তন করতে চান?`,
      details: [
        { label: 'Full Name', value: targetUser.full_name || '—' },
        { label: 'Email', value: targetUser.email },
        { label: 'Current Role', value: targetUser.role, mono: true },
        { label: 'New Role', value: nextRole, mono: true },
      ],
      confirmLabel: 'রোল পরিবর্তন নিশ্চিত করুন',
      onConfirm: () => executeRoleUpdate(targetUser, nextRole),
    });
  };

  const executeDeleteUser = async (targetUser: UserProfile) => {
    if (!isSuperAdmin) return;
    const isProtected = targetUser.email.trim().toLowerCase() === PROTECTED_OWNER_EMAIL;
    if (isProtected || targetUser.id === user.id) {
      showToast('error', 'সুরক্ষিত ওনার বা নিজের অ্যাকাউন্ট ডিলিট করা যাবে না।');
      return;
    }

    setBusyUserId(targetUser.id);
    try {
      const { error } = await supabase
        .from('user_profiles')
        .delete()
        .eq('id', targetUser.id);

      if (error) {
        showToast('error', `ব্যবহারকারী ডিলিট করা যায়নি: ${error.message}`);
        return;
      }

      showToast('success', `${targetUser.email}-এর প্রোফাইল ডিলিট করা হয়েছে।`);
      await loadAdminData();
    } finally {
      setBusyUserId(null);
    }
  };

  const requestDeleteUser = (targetUser: UserProfile) => {
    if (!isSuperAdmin) return;
    const isProtected = targetUser.email.trim().toLowerCase() === PROTECTED_OWNER_EMAIL;
    if (isProtected || targetUser.id === user.id) {
      showToast('error', 'সুরক্ষিত ওনার বা নিজের অ্যাকাউন্ট ডিলিট করা যাবে না।');
      return;
    }
    setConfirmAction({
      tone: 'danger',
      title: 'ব্যবহারকারী ডিলিট নিশ্চিতকরণ (Delete User)',
      message: `আপনি কি নিশ্চিতভাবে ${targetUser.email}-এর প্রোফাইল ও সংশ্লিষ্ট ওয়াচলিস্ট/পেমেন্ট রেকর্ড স্থায়ীভাবে ডিলিট করতে চান?`,
      details: [
        { label: 'Full Name', value: targetUser.full_name || '—' },
        { label: 'Email', value: targetUser.email },
        { label: 'Role', value: targetUser.role, mono: true },
      ],
      confirmLabel: 'হ্যাঁ, ডিলিট করুন',
      onConfirm: () => executeDeleteUser(targetUser),
    });
  };

  return (
    <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-0.5 rounded-full border ${
                isSuperAdmin
                  ? 'text-indigo-800 bg-indigo-50 border-indigo-200'
                  : 'text-sky-800 bg-sky-50 border-sky-200'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>{isSuperAdmin ? 'Super Admin' : 'Admin (Limited)'}</span>
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-2">
            MukiSoft Stock AI — অ্যাডমিন কন্ট্রোল প্যানেল
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {isSuperAdmin
              ? 'প্ল্যাটফর্মের মূল্য, ফ্রি ট্রায়াল, প্রোমো কুপন, ব্যবহারকারী এবং পেমেন্ট অনুমোদন নিয়ন্ত্রণ করুন।'
              : 'ব্যবহারকারীদের খুঁজুন, সাময়িক ফ্রি অ্যাক্সেস দিন এবং পেমেন্ট রিকোয়েস্ট পর্যবেক্ষণ করুন।'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-center">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>ইউজার ড্যাশবোর্ড</span>
          </Link>
          <button
            type="button"
            onClick={() => void loadAdminData()}
            disabled={dataLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${dataLoading ? 'animate-spin' : ''}`} />
            <span>রিফ্রেশ ডেটা</span>
          </button>
        </div>
      </div>

      {/* Feedback Toast / Error */}
      {toast && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs sm:text-sm font-semibold ${
            toast.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 rounded-md hover:bg-black/5 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loadError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-800">
          {loadError}
        </div>
      )}

      {/* 4 Executive KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>মোট নিবন্ধিত ব্যবহারকারী</span>
            <Users className="w-4 h-4 text-blue-700" />
          </div>
          <div className="text-3xl font-extrabold text-slate-900 font-mono-num">
            {toBanglaDigits(kpis.totalUsers)}
          </div>
          <div className="text-[11px] text-slate-500">Total Registered Users</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>সক্রিয় ফ্রি ট্রায়াল</span>
            <Clock className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-3xl font-extrabold text-sky-700 font-mono-num">
            {toBanglaDigits(kpis.activeTrials)}
          </div>
          <div className="text-[11px] text-slate-500">Active Free Trials (Non-Paid)</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>সক্রিয় পেইড সাবস্ক্রাইবার</span>
            <Crown className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-3xl font-extrabold text-emerald-700 font-mono-num">
            {toBanglaDigits(kpis.activePaid)}
          </div>
          <div className="text-[11px] text-slate-500">Active Paid Subscribers</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>পেন্ডিং রিকোয়েস্ট ও আয়</span>
            <CreditCard className="w-4 h-4 text-amber-600" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-3xl font-extrabold text-amber-700 font-mono-num">
              {toBanglaDigits(kpis.pendingCount)}
            </span>
            <span className="text-sm font-extrabold text-emerald-700 font-mono-num">
              ৳ {toBanglaDigits(kpis.approvedRevenueBdt)}
            </span>
          </div>
          <div className="text-[11px] text-slate-500">
            Pending ({kpis.pendingCount}) · Approved Revenue ({kpis.approvedCount} txns)
          </div>
        </div>
      </section>

      {/* Executive Reports & Quick Export Control Bar */}
      <section className="bg-gradient-to-r from-slate-900 via-slate-800 to-blue-950 text-white rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-300 uppercase tracking-wider">
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>রিপোর্ট ও এক্সপোর্ট (Reports &amp; Export)</span>
          </div>
          <p className="text-xs text-slate-200">
            মাসিক ও কুপন-ভিত্তিক আর্থিক রিপোর্ট, সক্রিয় পেইড সাবস্ক্রাইবার CSV এবং প্রিন্ট-রেডি PDF এক্সপোর্ট করুন।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportPaidSubscribersCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>সক্রিয় পেইড সাবস্ক্রাইবার ({toBanglaDigits(activePaidFilteredUsers.length)}) CSV</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('payments');
              handleExportFilteredPaymentsCsv();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>পেমেন্ট/কুপন রিপোর্ট CSV</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('payments');
              handlePrintPaymentsReport();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>প্রিন্ট / PDF রিপোর্ট</span>
          </button>
        </div>
      </section>

      {/* Main Navigation Tabs */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="border-b border-slate-200 bg-slate-50/70 px-3 sm:px-6 pt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'users'
                ? 'border-blue-700 text-blue-700 bg-white rounded-t-xl'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>ব্যবহারকারী তালিকা ({toBanglaDigits(users.length)})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('payments')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'payments'
                ? 'border-blue-700 text-blue-700 bg-white rounded-t-xl'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <CreditCard className="w-4 h-4" />
            <span>পেমেন্ট রিকোয়েস্ট (Payments)</span>
            {kpis.pendingCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300 font-mono-num">
                {toBanglaDigits(kpis.pendingCount)}
              </span>
            )}
          </button>

          {isSuperAdmin && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'settings'
                    ? 'border-blue-700 text-blue-700 bg-white rounded-t-xl'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Settings className="w-4 h-4" />
                <span>প্ল্যাটফর্ম সেটিংস (Settings)</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('coupons')}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'coupons'
                    ? 'border-blue-700 text-blue-700 bg-white rounded-t-xl'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Tag className="w-4 h-4" />
                <span>প্রোমো কুপন ({toBanglaDigits(coupons.length)})</span>
              </button>
            </>
          )}
        </div>

        {/* TAB 1: PLATFORM SETTINGS (Super Admin only) */}
        {activeTab === 'settings' && isSuperAdmin && (
          <form onSubmit={handleSaveSettings} className="p-5 sm:p-7 max-w-3xl space-y-6">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-slate-900">
                মূল্য, ফ্রি ট্রায়াল এবং পেমেন্ট সেটিংস
              </h2>
              <p className="text-xs text-slate-500">
                এখানে করা যেকোনো পরিবর্তন সাথে সাথে নতুন সাইন-আপ, হোমপেজ এবং চেকআউট মডালে প্রদর্শিত হবে।
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ফ্রি ট্রায়াল (দিন) · Free Trial Days
                </label>
                <input
                  type="number"
                  min={0}
                  max={365}
                  required
                  value={settingsForm.free_trial_days}
                  onChange={(e) =>
                    setSettingsForm((s) => ({
                      ...s,
                      free_trial_days: Number(e.target.value),
                    }))
                  }
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono-num text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  মাসিক মূল্য (BDT) · Monthly Price
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  required
                  value={settingsForm.monthly_price_bdt}
                  onChange={(e) =>
                    setSettingsForm((s) => ({
                      ...s,
                      monthly_price_bdt: Number(e.target.value),
                    }))
                  }
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono-num text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  বার্ষিক মূল্য (BDT) · Yearly Price
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  required
                  value={settingsForm.yearly_price_bdt}
                  onChange={(e) =>
                    setSettingsForm((s) => ({
                      ...s,
                      yearly_price_bdt: Number(e.target.value),
                    }))
                  }
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono-num text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  পেমেন্ট মাধ্যমের লেবেল · Payment Method Label
                </label>
                <input
                  type="text"
                  required
                  value={settingsForm.payment_method_label}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, payment_method_label: e.target.value }))
                  }
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Send Money রিসিভার নম্বর · Receiver Number
                </label>
                <input
                  type="text"
                  required
                  value={settingsForm.payment_receiver_number}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, payment_receiver_number: e.target.value }))
                  }
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono-num text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  সাপোর্ট WhatsApp নম্বর (880... ফরম্যাট)
                </label>
                <input
                  type="text"
                  required
                  value={settingsForm.support_whatsapp_number}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, support_whatsapp_number: e.target.value }))
                  }
                  placeholder="8801303595062"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono-num text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  সাপোর্ট ইমেইল · Support Email
                </label>
                <input
                  type="email"
                  required
                  value={settingsForm.support_email}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, support_email: e.target.value }))
                  }
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between gap-4">
              <span className="text-[11px] text-slate-500">
                সর্বশেষ আপডেট: {formatBstDate(settingsForm.updated_at)}
              </span>
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                {savingSettings ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>সংরক্ষণ হচ্ছে...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>সেটিংস সেভ করুন</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* TAB 2: PAYMENT REQUESTS */}
        {activeTab === 'payments' && (
          <div className="p-4 sm:p-6 space-y-4">
            {/* Status Filter + Search + Export/Bulk Delete Toolbar */}
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: 'all', label: `All (${payments.length})` },
                    { key: 'pending', label: `Pending (${kpis.pendingCount})` },
                    { key: 'approved', label: `Approved (${kpis.approvedCount})` },
                    { key: 'rejected', label: `Rejected (${kpis.rejectedCount})` },
                  ] as { key: PaymentFilter; label: string }[]
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setPaymentFilter(f.key)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      paymentFilter === f.key
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={paymentSearch}
                    onChange={(e) => setPaymentSearch(e.target.value)}
                    placeholder="Email, Sender, TrxID বা Coupon..."
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-9 pr-3.5 py-2 text-xs text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleExportFilteredPaymentsCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>রিপোর্ট ডাউনলোড (CSV)</span>
                </button>

                <button
                  type="button"
                  onClick={handlePrintPaymentsReport}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>প্রিন্ট / PDF রিপোর্ট</span>
                </button>

                {isSuperAdmin && hasActivePaymentFilter && filteredPayments.length > 0 && (
                  <button
                    type="button"
                    disabled={bulkDeletingPayments}
                    onClick={() => requestBulkDeletePayments('filtered')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 text-xs font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>ফিল্টার করাগুলো মুছুন ({filteredPayments.length})</span>
                  </button>
                )}

                {isSuperAdmin && payments.length > 0 && (
                  <button
                    type="button"
                    disabled={bulkDeletingPayments}
                    onClick={() => requestBulkDeletePayments('all')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>সব পেমেন্ট মুছুন (Delete All)</span>
                  </button>
                )}
              </div>
            </div>

            {/* Monthly, Multi-Month & Promo Coupon Filters */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-slate-600 mr-1 inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-blue-700" />
                  <span>সময়কাল:</span>
                </span>
                {(
                  [
                    { key: 'this_month', label: 'এই মাস (This Month)' },
                    { key: 'last_month', label: 'গত মাস (Last Month)' },
                    { key: 'last_2_months', label: 'গত ২ মাস (Last 2 Months)' },
                    { key: 'last_3_months', label: 'গত ৩ মাস (Last 3 Months)' },
                    { key: 'all', label: 'সব সময় (All Time)' },
                  ] as { key: TimeframeFilter; label: string }[]
                ).map((tf) => (
                  <button
                    key={tf.key}
                    type="button"
                    onClick={() => setTimeframeFilter(tf.key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      timeframeFilter === tf.key
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tf.label}
                  </button>
                ))}

                <div className="inline-flex items-center gap-1.5 ml-1">
                  <input
                    type="month"
                    value={selectedMonthYm}
                    onChange={(e) => {
                      setSelectedMonthYm(e.target.value);
                      setTimeframeFilter('specific_month');
                    }}
                    aria-label="নির্দিষ্ট মাস নির্বাচন (YYYY-MM)"
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono-num border outline-none ${
                      timeframeFilter === 'specific_month'
                        ? 'border-blue-700 bg-blue-50 text-blue-900 font-bold'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="coupon-filter-select"
                  className="text-[11px] font-bold text-slate-600 inline-flex items-center gap-1"
                >
                  <Tag className="w-3.5 h-3.5 text-indigo-700" />
                  <span>কুপন ফিল্টার:</span>
                </label>
                <select
                  id="coupon-filter-select"
                  value={couponFilter}
                  onChange={(e) => setCouponFilter(e.target.value)}
                  className="bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-blue-700"
                >
                  <option value="all">All Coupons (সব কুপন)</option>
                  <option value="none">No Coupon (কুপন ছাড়া)</option>
                  {couponOptions.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.code} ({opt.count} txns · ৳{opt.approvedRevenue})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Live Filtered Financial Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                <div className="text-[11px] font-semibold text-slate-500">
                  ফিল্টারকৃত লেনদেন (Transactions)
                </div>
                <div className="text-xl font-extrabold text-slate-900 font-mono-num mt-0.5">
                  {toBanglaDigits(filteredPaymentSummary.totalCount)} টি
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Approved: <strong className="text-emerald-700">{filteredPaymentSummary.approvedCount}</strong> · Pending:{' '}
                  <strong className="text-amber-700">{filteredPaymentSummary.pendingCount}</strong> · Rejected:{' '}
                  <strong className="text-rose-700">{filteredPaymentSummary.rejectedCount}</strong>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                <div className="text-[11px] font-semibold text-slate-500">
                  মোট গ্রস মূল্য (Approved Gross BDT)
                </div>
                <div className="text-xl font-extrabold text-slate-900 font-mono-num mt-0.5">
                  ৳ {toBanglaDigits(filteredPaymentSummary.approvedGrossBdt)}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  All filtered sum: ৳{filteredPaymentSummary.allFilteredGrossBdt}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                <div className="text-[11px] font-semibold text-slate-500">
                  মোট কুপন ছাড় (Coupon Discount BDT)
                </div>
                <div className="text-xl font-extrabold text-indigo-700 font-mono-num mt-0.5">
                  -৳ {toBanglaDigits(filteredPaymentSummary.approvedDiscountBdt)}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {couponFilter === 'all' ? 'All coupons combined' : `Coupon: ${couponFilter}`}
                </div>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
                <div className="text-[11px] font-bold text-emerald-900">
                  নিট আদায়কৃত আয় (Net Collected Revenue)
                </div>
                <div className="text-xl font-extrabold text-emerald-700 font-mono-num mt-0.5">
                  ৳ {toBanglaDigits(filteredPaymentSummary.approvedNetBdt)}
                </div>
                <div className="text-[11px] text-emerald-800/80 mt-0.5">
                  {timeframeLabelMap[timeframeFilter]}
                </div>
              </div>
            </div>

            {filteredPayments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center text-xs text-slate-500">
                এই ফিল্টারে কোনো পেমেন্ট রিকোয়েস্ট পাওয়া যায়নি।
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                      <th className="py-3 px-3.5">User &amp; Sender</th>
                      <th className="py-3 px-3.5">TrxID</th>
                      <th className="py-3 px-3.5">Plan &amp; Amount</th>
                      <th className="py-3 px-3.5">Coupon</th>
                      <th className="py-3 px-3.5">Status / Mode</th>
                      <th className="py-3 px-3.5">Time (BST)</th>
                      <th className="py-3 px-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredPayments.map((req) => {
                      const isBusy = processingPaymentId === req.id;
                      return (
                        <tr key={req.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-3.5 align-top">
                            <div className="font-semibold text-slate-900">{req.user_email}</div>
                            <div className="text-[11px] font-mono-num text-slate-500 mt-0.5">
                              {req.sender_number}
                            </div>
                          </td>

                          <td className="py-3 px-3.5 align-top">
                            <div className="inline-flex items-center gap-1.5">
                              <span className="font-extrabold font-mono-num text-slate-900">
                                {req.trx_id}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleCopyTrx(req.trx_id)}
                                title="Copy TrxID"
                                className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
                              >
                                {copiedTrxId === req.trx_id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </td>

                          <td className="py-3 px-3.5 align-top font-mono-num">
                            <div className="font-bold text-emerald-700">
                              ৳ {req.final_amount_bdt} ({req.plan_months}m)
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Base ৳{req.base_amount_bdt}
                              {req.discount_amount_bdt > 0 ? ` · -৳${req.discount_amount_bdt}` : ''}
                            </div>
                          </td>

                          <td className="py-3 px-3.5 align-top">
                            {req.coupon_code ? (
                              <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-bold font-mono-num">
                                {req.coupon_code}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>

                          <td className="py-3 px-3.5 align-top space-y-1">
                            <div>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                  req.status === 'approved'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : req.status === 'rejected'
                                      ? 'bg-rose-50 text-rose-800 border-rose-200'
                                      : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                              >
                                {req.status}
                              </span>
                            </div>
                            <div className="text-[10px] font-mono-num text-slate-500">
                              mode: {req.verification_mode}
                            </div>
                            {req.admin_note && (
                              <div className="text-[10px] text-slate-600 max-w-[160px] truncate" title={req.admin_note}>
                                {req.admin_note}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3.5 align-top text-[11px] text-slate-600 whitespace-nowrap">
                            <div>{formatBstDate(req.created_at)}</div>
                            {req.resolved_at && (
                              <div className="text-[10px] text-slate-400">
                                Res: {formatBstDate(req.resolved_at)}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3.5 align-top text-right whitespace-nowrap">
                            {req.status === 'pending' ? (
                              isSuperAdmin ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => requestApprovePayment(req)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    {isBusy ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <CheckCircle2 className="w-3 h-3" />
                                    )}
                                    <span>Approve / অ্যাপ্রুভ</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => requestRejectPayment(req)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 text-[11px] font-bold cursor-pointer"
                                  >
                                    <XCircle className="w-3 h-3" />
                                    <span>Reject</span>
                                  </button>
                                </div>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                  <Lock className="w-3 h-3" />
                                  <span>Super Admin Only</span>
                                </span>
                              )
                            ) : (
                              <span className="text-[11px] text-slate-400">সম্পন্ন</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: PROMO COUPON MANAGER (Super Admin only) */}
        {activeTab === 'coupons' && isSuperAdmin && (
          <div className="p-4 sm:p-6 space-y-6">
            <form
              onSubmit={handleCreateCoupon}
              className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4"
            >
              <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Plus className="w-4 h-4 text-blue-700" />
                <span>নতুন প্রোমো কুপন তৈরি করুন</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    কুপন কোড *
                  </label>
                  <input
                    type="text"
                    required
                    value={newCouponCode}
                    onChange={(e) => setNewCouponCode(e.target.value.toUpperCase())}
                    placeholder="NISHAT20"
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs sm:text-sm font-mono-num uppercase outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    ডিসকাউন্ট (%) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    required
                    value={newCouponDiscount}
                    onChange={(e) => setNewCouponDiscount(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs sm:text-sm font-mono-num outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    সর্বোচ্চ ব্যবহার (ফাঁকা = অসীম)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={newCouponMaxUses}
                    onChange={(e) => setNewCouponMaxUses(e.target.value)}
                    placeholder="Unlimited"
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs sm:text-sm font-mono-num outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    মেয়াদ শেষ (ফাঁকা = আজীবন)
                  </label>
                  <input
                    type="datetime-local"
                    value={newCouponExpiresAt}
                    onChange={(e) => setNewCouponExpiresAt(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-blue-700"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newCouponActive}
                      onChange={(e) => setNewCouponActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-700"
                    />
                    <span>Active</span>
                  </label>

                  <button
                    type="submit"
                    disabled={creatingCoupon}
                    className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    {creatingCoupon ? 'তৈরি হচ্ছে...' : 'কুপন যোগ করুন'}
                  </button>
                </div>
              </div>
            </form>

            {coupons.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                কোনো প্রোমো কুপন তৈরি করা হয়নি।
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4">Discount</th>
                      <th className="py-3 px-4">Usage</th>
                      <th className="py-3 px-4">Expires</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {coupons.map((c) => {
                      const isExpired = Boolean(c.expires_at && Date.parse(c.expires_at) <= Date.now());
                      const isBusy = busyCouponId === c.id;
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4 font-extrabold font-mono-num text-slate-900">
                            {c.code}
                          </td>
                          <td className="py-3 px-4 font-bold text-emerald-700 font-mono-num">
                            -{c.discount_percent}%
                          </td>
                          <td className="py-3 px-4 font-mono-num text-slate-700">
                            {c.used_count} / {c.max_uses === null ? '∞' : c.max_uses}
                          </td>
                          <td className="py-3 px-4 text-[11px] text-slate-600">
                            {c.expires_at ? (
                              <span className={isExpired ? 'text-rose-700 font-semibold' : ''}>
                                {formatBstDate(c.expires_at)} {isExpired ? '(Expired)' : ''}
                              </span>
                            ) : (
                              <span className="text-slate-400">Never expires</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => requestToggleCouponActive(c)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                                c.is_active
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  c.is_active ? 'bg-emerald-500' : 'bg-slate-400'
                                }`}
                              />
                              <span>{c.is_active ? 'Active' : 'Inactive'}</span>
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => requestDeleteCoupon(c)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: USER DIRECTORY & GRANT FREE ACCESS */}
        {activeTab === 'users' && (
          <div className="p-4 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                মোট {toBanglaDigits(filteredUsers.length)} জন ব্যবহারকারী প্রদর্শিত হচ্ছে (সক্রিয় পেইড:{' '}
                <strong className="text-emerald-700">{toBanglaDigits(activePaidFilteredUsers.length)}</strong> জন)
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleExportPaidSubscribersCsv}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>সক্রিয় পেইড সাবস্ক্রাইবার ডাউনলোড (Export Paid CSV)</span>
                </button>
                <div className="relative w-full sm:w-80">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Gmail/ইমেইল, নাম বা প্রেরক ফোন নম্বর দিয়ে খুঁজুন..."
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-9 pr-3.5 py-2 text-xs sm:text-sm text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                    <th className="py-3 px-3.5">User</th>
                    <th className="py-3 px-3.5">Role</th>
                    <th className="py-3 px-3.5">Trial Ends</th>
                    <th className="py-3 px-3.5">Subscription Ends</th>
                    <th className="py-3 px-3.5">Remaining</th>
                    <th className="py-3 px-3.5 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredUsers.map((u) => {
                    const rem = computeUserRemainingDays(u, Date.now());
                    const phones = senderNumbersByUserId.get(u.id) || [];
                    const isSelf = u.id === user.id;
                    const isProtectedOwner =
                      u.email.trim().toLowerCase() === PROTECTED_OWNER_EMAIL;
                    const isBusy = busyUserId === u.id;
                    const customVal = customDaysByUser[u.id] ?? '';

                    return (
                      <tr key={u.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-3.5 align-top">
                          <div className="font-bold text-slate-900">
                            {u.full_name || '—'}{' '}
                            {isSelf && (
                              <span className="text-[10px] font-bold text-blue-700">(You)</span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-600">{u.email}</div>
                          {phones.length > 0 && (
                            <div className="text-[10px] font-mono-num text-slate-400 mt-0.5">
                              Phone: {phones.join(', ')}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3.5 align-top">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                              u.role === 'super_admin'
                                ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                : u.role === 'admin'
                                  ? 'bg-sky-50 text-sky-800 border-sky-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {(u.role === 'super_admin' || u.role === 'admin') && (
                              <ShieldCheck className="w-3 h-3" />
                            )}
                            <span>{u.role}</span>
                          </span>
                          {isProtectedOwner && (
                            <div className="text-[10px] text-indigo-700 font-semibold mt-0.5">
                              Protected Owner
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3.5 align-top text-[11px] text-slate-600 whitespace-nowrap">
                          {formatBstDate(u.trial_ends_at)}
                        </td>

                        <td className="py-3 px-3.5 align-top text-[11px] text-slate-600 whitespace-nowrap">
                          {formatBstDate(u.subscription_ends_at)}
                        </td>

                        <td className="py-3 px-3.5 align-top whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold font-mono-num border ${
                              rem.kind === 'paid'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : rem.kind === 'trial'
                                  ? 'bg-sky-50 text-sky-800 border-sky-200'
                                  : 'bg-slate-100 text-slate-500 border-slate-200'
                            }`}
                          >
                            <Calendar className="w-3 h-3" />
                            <span>
                              {rem.kind === 'paid'
                                ? `${rem.days}d left`
                                : rem.kind === 'trial'
                                  ? `${rem.days}d trial`
                                  : '0d expired'}
                            </span>
                          </span>
                        </td>

                        <td className="py-3 px-3.5 align-top">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleOpenGrantModal(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold cursor-pointer"
                            >
                              <Gift className="w-3 h-3" />
                              <span>ফ্রি অ্যাক্সেস দিন</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => requestAdjustUserDays(u, 7)}
                              className="px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-bold cursor-pointer"
                            >
                              +7d
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => requestAdjustUserDays(u, 30)}
                              className="px-2 py-1 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-[11px] font-bold cursor-pointer"
                            >
                              +30d
                            </button>

                            <div className="inline-flex items-center border border-slate-300 rounded-md overflow-hidden bg-white">
                              <input
                                type="number"
                                value={customVal}
                                onChange={(e) =>
                                  setCustomDaysByUser((prev) => ({
                                    ...prev,
                                    [u.id]: e.target.value,
                                  }))
                                }
                                placeholder="+/-"
                                className="w-12 px-1.5 py-1 text-[11px] font-mono-num text-center outline-none"
                              />
                              <button
                                type="button"
                                disabled={isBusy || !customVal.trim()}
                                onClick={() => requestAdjustUserDays(u, Number(customVal))}
                                className="px-2 py-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Set
                              </button>
                            </div>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => requestRevokeUserAccess(u)}
                              title="Revoke / Reset Access"
                              className="px-2 py-1 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                            >
                              Reset
                            </button>

                            {isSuperAdmin && !isProtectedOwner && !isSelf && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setRoleModalUser(u);
                                    setSelectedNewRole(u.role === 'admin' ? 'user' : 'admin');
                                  }}
                                  className="px-2 py-1 rounded-md border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-[11px] font-bold cursor-pointer"
                                >
                                  Role
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => requestDeleteUser(u)}
                                  title="Delete User Profile"
                                  className="p-1 rounded-md border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Grant Free Access Until Exact Date & Time Modal */}
      {grantUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmGrantAccess}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Gift className="w-4 h-4 text-blue-700" />
                  <span>Grant Free Access / ফ্রি অ্যাক্সেস দিন</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{grantUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setGrantUser(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700">দ্রুত মেয়াদ নির্বাচন (Presets):</div>
              <div className="grid grid-cols-4 gap-2">
                {[3, 7, 15, 30].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleApplyGrantPreset(d)}
                    className="py-1.5 px-2 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold cursor-pointer"
                  >
                    +{d}d
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                কোন ফিল্ড আপডেট হবে? (Access Type)
              </label>
              <select
                value={grantField}
                onChange={(e) =>
                  setGrantField(e.target.value as 'trial_ends_at' | 'subscription_ends_at')
                }
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-700"
              >
                <option value="trial_ends_at">Free Trial (trial_ends_at)</option>
                <option value="subscription_ends_at">Pro Access (subscription_ends_at)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                মেয়াদ শেষ হওয়ার তারিখ ও সময় (Expiry Date &amp; Time) *
              </label>
              <input
                type="datetime-local"
                required
                value={grantExpiryInput}
                onChange={(e) => setGrantExpiryInput(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                নির্ধারিত সময় পার হলেই ব্যবহারকারীর ফুল অ্যাক্সেস স্বয়ংক্রিয়ভাবে বন্ধ হয়ে যাবে।
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setGrantUser(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={busyUserId === grantUser.id}
                className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {busyUserId === grantUser.id ? 'সংরক্ষণ হচ্ছে...' : 'অ্যাক্সেস চালু করুন'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Role Management Modal (Super Admin only) */}
      {roleModalUser && isSuperAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              ব্যবহারকারীর রোল পরিবর্তন (Role Management)
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              <strong className="text-slate-900">{roleModalUser.email}</strong>-এর নতুন রোল নির্বাচন করুন:
            </p>
            <select
              value={selectedNewRole}
              onChange={(e) => setSelectedNewRole(e.target.value as UserRole)}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-700"
            >
              <option value="user">user (Regular User)</option>
              <option value="admin">admin (Simple Admin — User Search &amp; Grant Access)</option>
              <option value="super_admin">super_admin (Full Control)</option>
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRoleModalUser(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={busyUserId === roleModalUser.id}
                onClick={handleConfirmRoleUpdate}
                className="px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                রোল সেভ করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Bilingual Confirmation Modal across all state-changing & destructive actions */}
      <ConfirmActionModal
        config={confirmAction}
        onClose={() => setConfirmAction(null)}
      />
    </main>
  );
}
