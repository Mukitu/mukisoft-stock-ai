import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import {
  DEFAULT_PLATFORM_SETTINGS,
  useAuth,
  type PlatformSettings,
} from '../../context/AuthContext';
import { supabase } from '../../lib/supabaseClient';
import {
  verifyDirectCpanelGateway,
  type PaymentClaimResponse,
} from '../../services/apiClient';
import { AuthCard } from '../auth/AuthCard';
import { toBanglaDigits } from '../../utils/quantConsensus';

interface CheckoutModalProps {
  isOpen?: boolean;
  requestedSymbol?: string;
  onClose?: () => void;
  onPaymentSuccess?: () => void;
}

interface AppliedCoupon {
  code: string;
  discount_percent: number;
}

type VerificationPhase = 'validating' | 'syncing' | 'activating';

const POLL_MAX_ATTEMPTS = 5;
const POLL_INTERVAL_MS = 3_000;
const VERIFICATION_TOTAL_SECONDS = 15;

const PRESET_MONTHS = [1, 3, 6, 12] as const;
const BD_MOBILE_REGEX = /^01[3-9]\d{8}$/;
const TRX_ID_REGEX = /^[A-Z0-9_-]{4,64}$/;

export function normalizeSenderMobile(raw: string): string | null {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('8801') && digits.length === 13) {
    digits = digits.slice(2);
  } else if (digits.startsWith('1') && digits.length === 10) {
    digits = `0${digits}`;
  }
  return BD_MOBILE_REGEX.test(digits) ? digits : null;
}

export function computeBaseAmountBdt(
  months: number,
  monthlyPrice: number,
  yearlyPrice: number
): number {
  const safeMonths = Math.max(1, Math.min(24, Math.floor(months)));
  if (safeMonths >= 12) {
    const years = Math.floor(safeMonths / 12);
    const rem = safeMonths % 12;
    return Math.round(years * yearlyPrice + rem * monthlyPrice);
  }
  return Math.round(safeMonths * monthlyPrice);
}

export function CheckoutModal({
  isOpen: propIsOpen,
  requestedSymbol: propSymbol,
  onClose: propOnClose,
  onPaymentSuccess,
}: CheckoutModalProps) {
  const {
    session,
    user,
    hasFullAccess,
    platformSettings,
    upgradeModalOpen,
    upgradePromptSymbol,
    closeUpgradeModal,
    refreshProfile,
  } = useAuth();

  const isOpen = propIsOpen !== undefined ? propIsOpen : upgradeModalOpen;
  const requestedSymbol = propSymbol ?? upgradePromptSymbol;
  const handleClose = propOnClose ?? closeUpgradeModal;

  const [liveSettings, setLiveSettings] = useState<PlatformSettings>(platformSettings);
  const [planMonths, setPlanMonths] = useState<number>(1);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);

  const [senderNumber, setSenderNumber] = useState('');
  const [trxId, setTrxId] = useState('');
  const [consentAgreed, setConsentAgreed] = useState(false);
  const [copiedNumber, setCopiedNumber] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [verifyingGateway, setVerifyingGateway] = useState(false);
  const [verificationSecondsLeft, setVerificationSecondsLeft] = useState(
    VERIFICATION_TOTAL_SECONDS
  );
  const [pollAttempt, setPollAttempt] = useState(1);
  const [verificationPhase, setVerificationPhase] =
    useState<VerificationPhase>('validating');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [claimResult, setClaimResult] = useState<PaymentClaimResponse | null>(null);
  const [resubmittedPending, setResubmittedPending] = useState(false);
  const abortPollingRef = useRef(false);
  const countdownTimerRef = useRef<number | null>(null);

  // Sync live platform_settings whenever modal opens
  useEffect(() => {
    setLiveSettings(platformSettings);
  }, [platformSettings]);

  useEffect(() => {
    if (!isOpen) return;

    let active = true;
    const fetchLiveSettings = async () => {
      try {
        const { data } = await supabase
          .from('platform_settings')
          .select(
            'id, free_trial_days, monthly_price_bdt, yearly_price_bdt, payment_method_label, payment_receiver_number, support_whatsapp_number, support_email, updated_at'
          )
          .eq('id', 1)
          .maybeSingle();
        if (active && data) {
          setLiveSettings(data as PlatformSettings);
        }
      } catch {
        // Keep context settings fallback
      }
    };

    if (user) {
      void fetchLiveSettings();
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !verifyingGateway) handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, user, verifyingGateway, handleClose]);

  const stopVerificationTimers = () => {
    abortPollingRef.current = true;
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  };

  // Reset transient submission result when modal closes & cleanup polling timers
  useEffect(() => {
    if (!isOpen) {
      stopVerificationTimers();
      setVerifyingGateway(false);
      setClaimResult(null);
      setResubmittedPending(false);
      setSubmitError(null);
      setCopiedNumber(false);
    }
    return () => {
      stopVerificationTimers();
    };
  }, [isOpen]);

  const effectiveSettings = liveSettings || DEFAULT_PLATFORM_SETTINGS;
  const trialDays = Math.max(0, Number(effectiveSettings.free_trial_days || 0));
  const monthlyPrice = Number(effectiveSettings.monthly_price_bdt || 199);
  const yearlyPrice = Number(effectiveSettings.yearly_price_bdt || 1999);

  const baseAmountBdt = useMemo(
    () => computeBaseAmountBdt(planMonths, monthlyPrice, yearlyPrice),
    [planMonths, monthlyPrice, yearlyPrice]
  );

  const regularTotalBdt = Math.round(planMonths * monthlyPrice);
  const multiMonthSavingsBdt = Math.max(0, regularTotalBdt - baseAmountBdt);

  const discountAmountBdt = useMemo(() => {
    if (!appliedCoupon) return 0;
    return Math.round(baseAmountBdt * (appliedCoupon.discount_percent / 100));
  }, [baseAmountBdt, appliedCoupon]);

  const finalAmountBdt = Math.max(0, baseAmountBdt - discountAmountBdt);

  if (!isOpen) return null;

  const handleCopyReceiverNumber = async () => {
    const num = effectiveSettings.payment_receiver_number;
    try {
      await navigator.clipboard.writeText(num);
      setCopiedNumber(true);
      window.setTimeout(() => setCopiedNumber(false), 2500);
    } catch {
      // Fallback copy method
      const el = document.createElement('textarea');
      el.value = num;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedNumber(true);
      window.setTimeout(() => setCopiedNumber(false), 2500);
    }
  };

  const handleApplyCoupon = async () => {
    setCouponError(null);
    const cleanCode = couponInput.trim().toUpperCase();
    if (!cleanCode) {
      setCouponError('অনুগ্রহ করে একটি কুপন কোড লিখুন।');
      return;
    }

    setCouponLoading(true);
    try {
      const { data, error } = await supabase
        .from('promo_coupons')
        .select('code, discount_percent, max_uses, used_count, expires_at, is_active')
        .ilike('code', cleanCode)
        .eq('is_active', true)
        .maybeSingle();

      if (error || !data) {
        setAppliedCoupon(null);
        setCouponError('কুপন কোডটি সঠিক নয় বা বর্তমানে নিষ্ক্রিয়।');
        return;
      }

      if (data.expires_at && Date.parse(data.expires_at) <= Date.now()) {
        setAppliedCoupon(null);
        setCouponError('এই কুপন কোডটির মেয়াদ শেষ হয়ে গেছে।');
        return;
      }

      if (data.max_uses !== null && Number(data.used_count || 0) >= Number(data.max_uses)) {
        setAppliedCoupon(null);
        setCouponError('এই কুপন কোডটির ব্যবহার সীমা শেষ হয়ে গেছে।');
        return;
      }

      const pct = Number(data.discount_percent || 0);
      if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
        setAppliedCoupon(null);
        setCouponError('কুপন ডিসকাউন্ট মান সঠিক নয়।');
        return;
      }

      setAppliedCoupon({
        code: String(data.code).toUpperCase(),
        discount_percent: pct,
      });
    } finally {
      setCouponLoading(false);
    }
  };

  const handleSubmitClaim = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!user || !session?.access_token) {
      setSubmitError('সাবমিট করার জন্য অনুগ্রহ করে প্রথমে লগইন করুন।');
      return;
    }

    const normalizedSender = normalizeSenderMobile(senderNumber);
    if (!normalizedSender) {
      setSubmitError('সঠিক বাংলাদেশি মোবাইল নম্বর লিখুন (যেমন: 017XXXXXXXX বা 013XXXXXXXX)।');
      return;
    }

    const cleanTrx = trxId.trim().toUpperCase();
    if (!TRX_ID_REGEX.test(cleanTrx)) {
      setSubmitError('সঠিক Transaction ID (TrxID) লিখুন (শুধুমাত্র ইংরেজি অক্ষর ও সংখ্যা)।');
      return;
    }

    if (!consentAgreed) {
      setSubmitError('অগ্রসর হতে অনুগ্রহ করে বাধ্যতামূলক I Agree সম্মতি বক্সে টিক দিন।');
      return;
    }

    setSubmitting(true);
    setResubmittedPending(false);
    try {
      // 1. Smart TrxID lookup: distinguish 'approved' vs caller's own 'pending' re-submission
      interface TrxLookupResult {
        exists: boolean;
        status: string | null;
        is_owner: boolean;
        matches_sender: boolean;
        request_id?: string | null;
        plan_months?: number | null;
        base_amount_bdt?: number | null;
        discount_amount_bdt?: number | null;
        final_amount_bdt?: number | null;
        coupon_code?: string | null;
      }

      let lookup: TrxLookupResult = {
        exists: false,
        status: null,
        is_owner: false,
        matches_sender: false,
      };

      const { data: lookupData, error: lookupErr } = await supabase.rpc(
        'lookup_trx_id_for_claim',
        {
          p_trx_id: cleanTrx,
          p_sender_number: normalizedSender,
        }
      );

      if (!lookupErr && lookupData && typeof lookupData === 'object') {
        lookup = lookupData as TrxLookupResult;
      } else {
        // Fallback when lookup_trx_id_for_claim RPC is not yet deployed:
        // first check user's own rows via RLS, then global check_trx_id_exists
        const { data: ownRow } = await supabase
          .from('payment_requests')
          .select(
            'id, sender_number, status, plan_months, base_amount_bdt, discount_amount_bdt, final_amount_bdt, coupon_code'
          )
          .ilike('trx_id', cleanTrx)
          .eq('user_id', user.id)
          .maybeSingle();

        if (ownRow) {
          const ownSender = normalizeSenderMobile(String(ownRow.sender_number || ''));
          lookup = {
            exists: true,
            status: String(ownRow.status || 'pending'),
            is_owner: true,
            matches_sender: ownSender === normalizedSender,
            request_id: String(ownRow.id),
            plan_months: Number(ownRow.plan_months || planMonths),
            base_amount_bdt: Number(ownRow.base_amount_bdt ?? baseAmountBdt),
            discount_amount_bdt: Number(ownRow.discount_amount_bdt ?? discountAmountBdt),
            final_amount_bdt: Number(ownRow.final_amount_bdt ?? finalAmountBdt),
            coupon_code: ownRow.coupon_code ? String(ownRow.coupon_code) : null,
          };
        } else {
          const { data: dupRpc } = await supabase.rpc('check_trx_id_exists', {
            p_trx_id: cleanTrx,
          });
          if (dupRpc === true) {
            lookup = {
              exists: true,
              status: 'approved',
              is_owner: false,
              matches_sender: false,
            };
          }
        }
      }

      let requestId = '';
      let isPendingResubmission = false;
      let effectivePlanMonths = planMonths;
      let effectiveBaseAmount = baseAmountBdt;
      let effectiveDiscountAmount = discountAmountBdt;
      let effectiveFinalAmount = finalAmountBdt;
      let effectiveCouponCode: string | null = appliedCoupon?.code || null;

      if (lookup.exists) {
        if (lookup.status === 'approved') {
          setSubmitError('এই Transaction ID-টি ইতিমধ্যে ব্যবহৃত ও অনুমোদিত হয়েছে।');
          return;
        }
        if (lookup.status === 'rejected') {
          setSubmitError(
            'এই Transaction ID-টি ইতিমধ্যে বাতিল (Rejected) হয়েছে। সহায়তার জন্য WhatsApp বা ইমেইলে যোগাযোগ করুন।'
          );
          return;
        }
        if (
          lookup.status === 'pending' &&
          lookup.is_owner &&
          lookup.matches_sender &&
          lookup.request_id
        ) {
          // Re-submitted same pending TrxID + Sender Number: reuse existing pending row and re-verify
          isPendingResubmission = true;
          requestId = String(lookup.request_id);
          effectivePlanMonths = Number(lookup.plan_months || planMonths);
          effectiveBaseAmount = Number(lookup.base_amount_bdt ?? baseAmountBdt);
          effectiveDiscountAmount = Number(lookup.discount_amount_bdt ?? discountAmountBdt);
          effectiveFinalAmount = Number(lookup.final_amount_bdt ?? finalAmountBdt);
          effectiveCouponCode = lookup.coupon_code || null;
        } else {
          setSubmitError(
            lookup.is_owner
              ? 'এই Transaction ID-টি ইতিমধ্যে ভিন্ন প্রেরক নম্বর দিয়ে জমা দেওয়া হয়েছে।'
              : 'এই Transaction ID-টি ইতিমধ্যে ব্যবহৃত হয়েছে।'
          );
          return;
        }
      } else {
        // 2. Insert brand-new claim row into public.payment_requests as status = 'pending'
        const { data: inserted, error: insertErr } = await supabase
          .from('payment_requests')
          .insert({
            user_id: user.id,
            user_email: user.email || '',
            sender_number: normalizedSender,
            trx_id: cleanTrx,
            plan_months: planMonths,
            base_amount_bdt: baseAmountBdt,
            coupon_code: appliedCoupon?.code || null,
            discount_amount_bdt: discountAmountBdt,
            final_amount_bdt: finalAmountBdt,
            status: 'pending',
            verification_mode: 'auto',
          })
          .select('id')
          .single();

        if (insertErr) {
          if (insertErr.code === '23505') {
            setSubmitError('এই Transaction ID-টি ইতিমধ্যে ব্যবহৃত হয়েছে।');
          } else {
            setSubmitError(insertErr.message || 'পেমেন্ট রিকোয়েস্ট জমা দিতে সমস্যা হয়েছে।');
          }
          return;
        }

        requestId = inserted?.id || '';
      }

      // 3. Transition to SSLCommerz-style Secure Verification Overlay & 15s Auto-Polling (5 x 3s)
      abortPollingRef.current = false;
      setVerifyingGateway(true);
      setPollAttempt(1);
      setVerificationPhase('validating');
      setVerificationSecondsLeft(VERIFICATION_TOTAL_SECONDS);

      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
      }
      countdownTimerRef.current = window.setInterval(() => {
        setVerificationSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);

      let matchedAndApproved = false;
      let approvedEndsAt: string | null = null;

      for (let attempt = 1; attempt <= POLL_MAX_ATTEMPTS; attempt++) {
        if (abortPollingRef.current) break;
        setPollAttempt(attempt);
        setVerificationPhase(attempt === 1 ? 'validating' : 'syncing');

        const gatewayResult = await verifyDirectCpanelGateway({
          trxId: cleanTrx,
          senderNumber: normalizedSender,
          expectedAmount: effectiveFinalAmount,
        });

        if (abortPollingRef.current) break;

        if (gatewayResult.verified && requestId) {
          setVerificationPhase('activating');
          const { data: rpcData, error: rpcErr } = await supabase.rpc(
            'approve_verified_payment_request',
            {
              p_request_id: requestId,
              p_mode: 'auto',
            }
          );

          if (!rpcErr) {
            let resolvedEndsAt =
              rpcData && typeof rpcData === 'object' && 'subscription_ends_at' in rpcData
                ? String((rpcData as { subscription_ends_at?: string | null }).subscription_ends_at || '').trim()
                : '';

            if (!resolvedEndsAt) {
              const { data: freshProfile } = await supabase
                .from('user_profiles')
                .select('subscription_ends_at')
                .eq('id', user.id)
                .maybeSingle();
              if (freshProfile && typeof freshProfile === 'object' && 'subscription_ends_at' in freshProfile) {
                resolvedEndsAt = String(
                  (freshProfile as { subscription_ends_at?: string | null }).subscription_ends_at || ''
                ).trim();
              }
            }

            const endsAtMs = resolvedEndsAt ? Date.parse(resolvedEndsAt) : 0;
            if (Number.isFinite(endsAtMs) && endsAtMs > Date.now()) {
              approvedEndsAt = resolvedEndsAt;
              await refreshProfile();
              matchedAndApproved = true;
              break;
            }
          }
        }

        if (attempt < POLL_MAX_ATTEMPTS && !abortPollingRef.current) {
          await new Promise<void>((resolve) => {
            window.setTimeout(resolve, POLL_INTERVAL_MS);
          });
        }
      }

      const wasCancelledByClose = abortPollingRef.current;
      stopVerificationTimers();
      setVerifyingGateway(false);

      if (wasCancelledByClose && !matchedAndApproved) {
        return;
      }

      if (matchedAndApproved) {
        setResubmittedPending(false);
        setClaimResult({
          status: 'approved',
          request_id: requestId,
          trx_id: cleanTrx,
          sender_number: normalizedSender,
          plan_months: effectivePlanMonths,
          base_amount_bdt: effectiveBaseAmount,
          discount_amount_bdt: effectiveDiscountAmount,
          final_amount_bdt: effectiveFinalAmount,
          coupon_code: effectiveCouponCode,
          subscription_ends_at: approvedEndsAt,
          support_whatsapp_number: effectiveSettings.support_whatsapp_number,
          support_email: effectiveSettings.support_email,
        });
        onPaymentSuccess?.();
        return;
      }

      // 4. All attempts completed without match -> keep row 'pending' & show WhatsApp/Email support banner
      setResubmittedPending(isPendingResubmission);
      setClaimResult({
        status: 'pending',
        request_id: requestId,
        trx_id: cleanTrx,
        sender_number: normalizedSender,
        plan_months: effectivePlanMonths,
        base_amount_bdt: effectiveBaseAmount,
        discount_amount_bdt: effectiveDiscountAmount,
        final_amount_bdt: effectiveFinalAmount,
        coupon_code: effectiveCouponCode,
        support_whatsapp_number: effectiveSettings.support_whatsapp_number,
        support_email: effectiveSettings.support_email,
      });
      onPaymentSuccess?.();
    } catch (err) {
      stopVerificationTimers();
      setVerifyingGateway(false);
      setSubmitError(
        err instanceof Error ? err.message : 'পেমেন্ট সাবমিট করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const buildSupportDetailsText = (res: PaymentClaimResponse) =>
    [
      'MukiSoft Stock AI — Payment Verification Request',
      `User Email: ${user?.email || ''}`,
      `Sender Number: ${res.sender_number}`,
      `Plan Months: ${res.plan_months} Month(s)`,
      `Net Amount: ${res.final_amount_bdt} BDT${res.coupon_code ? ` (Coupon: ${res.coupon_code})` : ''}`,
      `TrxID: ${res.trx_id}`,
    ].join('\n');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col">
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-4 flex items-start justify-between gap-3 shrink-0">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-300 uppercase tracking-wider">
              {user ? <Crown className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>
                {!user
                  ? trialDays > 0
                    ? `${toBanglaDigits(trialDays)} দিনের ফ্রি ট্রায়াল আনলক`
                    : 'ফ্রি অ্যাকাউন্ট তৈরি ও আনলক'
                  : hasFullAccess
                    ? 'মেয়াদ বাড়ান · Extend Subscription'
                    : 'সাবস্ক্রিপশন কিনুন · Unlock Full Access'}
              </span>
            </div>
            <h2 id="checkout-modal-title" className="text-base sm:text-lg font-extrabold leading-snug">
              {!user
                ? requestedSymbol
                  ? `${requestedSymbol} সহ সকল স্ক্রিনার ও AI অ্যানালাইজার আনলক করুন`
                  : 'ফ্রি অ্যাকাউন্ট তৈরি করুন অথবা লগইন করুন'
                : 'MukiSoft Stock AI প্রো সাবস্ক্রিপশন চেকআউট'}
            </h2>
          </div>
          <button
            type="button"
            disabled={verifyingGateway}
            onClick={handleClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
          {!user ? (
            <>
              <div className="rounded-xl bg-blue-50/80 border border-blue-200 px-4 py-3 text-xs text-blue-950 leading-relaxed flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                <span>
                  {trialDays > 0 ? (
                    <>
                      লগআউট অবস্থায় প্রতিদিন কেবল শীর্ষ ২টি স্ক্রিনার স্টক ফ্রি দেখা যায়। বিনামূল্যে অ্যাকাউন্ট খুললেই{' '}
                      <strong>{toBanglaDigits(trialDays)} দিনের ফ্রি ফুল-অ্যাক্সেস ট্রায়াল</strong> ও ব্যক্তিগত ওয়াচলিস্ট সাথে সাথে চালু হবে।
                    </>
                  ) : (
                    <>
                      লগআউট অবস্থায় প্রতিদিন কেবল শীর্ষ ২টি স্ক্রিনার স্টক ফ্রি দেখা যায়। বিনামূল্যে অ্যাকাউন্ট খুলে ব্যক্তিগত ওয়াচলিস্ট ব্যবহার করুন অথবা প্রো সাবস্ক্রিপশন নিন।
                    </>
                  )}
                </span>
              </div>
              <AuthCard initialMode="signup" onSuccess={handleClose} />
            </>
          ) : verifyingGateway ? (
            <div className="space-y-5 py-1">
              {/* Encrypted Gateway Header Badge */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900 text-white px-4 py-3 border border-slate-800">
                <div className="inline-flex items-center gap-2 text-xs font-extrabold tracking-wide text-emerald-300">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>MukiSoft Secure Pay • Verified Gateway</span>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-bold text-emerald-300">
                  <Lock className="w-3 h-3" />
                  <span>256-Bit Encrypted</span>
                </span>
              </div>

              {/* Circular 15-Second Countdown Timer */}
              <div className="flex flex-col items-center justify-center py-2 space-y-2.5">
                {(() => {
                  const radius = 44;
                  const circumference = 2 * Math.PI * radius;
                  const progress = Math.max(
                    0,
                    Math.min(1, verificationSecondsLeft / VERIFICATION_TOTAL_SECONDS)
                  );
                  const strokeDashoffset = circumference * (1 - progress);
                  return (
                    <div className="relative w-28 h-28 flex items-center justify-center">
                      <svg className="w-28 h-28 -rotate-90" viewBox="0 0 100 100">
                        <circle
                          cx="50"
                          cy="50"
                          r={radius}
                          fill="none"
                          stroke="#e2e8f0"
                          strokeWidth="7"
                        />
                        <circle
                          cx="50"
                          cy="50"
                          r={radius}
                          fill="none"
                          stroke="#1d4ed8"
                          strokeWidth="7"
                          strokeLinecap="round"
                          strokeDasharray={circumference}
                          strokeDashoffset={strokeDashoffset}
                          style={{ transition: 'stroke-dashoffset 0.9s linear' }}
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-2xl font-extrabold text-slate-900 font-mono-num tabular-nums">
                          {toBanglaDigits(verificationSecondsLeft)}s
                        </span>
                        <span className="text-[10px] font-bold text-blue-700">
                          ধাপ {toBanglaDigits(pollAttempt)}/{toBanglaDigits(POLL_MAX_ATTEMPTS)}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                <div className="inline-flex items-center gap-2 text-[11px] font-mono-num text-slate-600 bg-slate-100 px-3 py-1 rounded-full">
                  <span>TrxID: <strong className="text-slate-900">{trxId.trim().toUpperCase()}</strong></span>
                  <span>·</span>
                  <span>৳ <strong className="text-emerald-700">{toBanglaDigits(finalAmountBdt)}</strong></span>
                </div>
              </div>

              {/* Live 3-Step Gateway Verification Indicators */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                {[
                  {
                    key: 'validating' as const,
                    label: 'লেনদেন তথ্য যাচাই হচ্ছে (Validating TrxID)...',
                    done: verificationPhase === 'syncing' || verificationPhase === 'activating',
                    active: verificationPhase === 'validating',
                  },
                  {
                    key: 'syncing' as const,
                    label: 'পেমেন্ট সার্ভারের সাথে সংযোগ স্থাপন (Syncing with Gateway)...',
                    done: verificationPhase === 'activating',
                    active: verificationPhase === 'syncing',
                  },
                  {
                    key: 'activating' as const,
                    label: 'সাবস্ক্রিপশন সক্রিয় করা হচ্ছে (Activating Pro Access)...',
                    done: false,
                    active: verificationPhase === 'activating',
                  },
                ].map((step) => (
                  <div key={step.key} className="flex items-center gap-3 text-xs">
                    {step.done ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : step.active ? (
                      <Loader2 className="w-4 h-4 text-blue-700 animate-spin shrink-0" />
                    ) : (
                      <span className="w-4 h-4 rounded-full border-2 border-slate-300 shrink-0" />
                    )}
                    <span
                      className={
                        step.done
                          ? 'font-bold text-emerald-800'
                          : step.active
                            ? 'font-bold text-blue-900'
                            : 'font-medium text-slate-400'
                      }
                    >
                      {step.label}
                    </span>
                  </div>
                ))}
              </div>

              {/* Polite Bengali Do-Not-Close Notice */}
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950 text-center leading-relaxed">
                অনুগ্রহ করে পেজটি রিফ্রেশ বা বন্ধ করবেন না — স্বয়ংক্রিয়ভাবে পেমেন্ট নিশ্চিত করা হচ্ছে।
              </div>
            </div>
          ) : claimResult?.status === 'approved' ? (
            <div className="space-y-5 py-3 text-center">
              <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
                <span className="absolute inset-0 rounded-full bg-emerald-200 animate-ping opacity-60" />
                <div className="relative w-16 h-16 rounded-full bg-emerald-100 border-2 border-emerald-500 text-emerald-700 flex items-center justify-center shadow-sm">
                  <CheckCircle2 className="w-9 h-9" />
                </div>
              </div>
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>MukiSoft Secure Pay · Auto Verified</span>
                </div>
                <h3 className="text-lg sm:text-xl font-extrabold text-slate-900">
                  পেমেন্ট সফল হয়েছে! আপনার প্রো সাবস্ক্রিপশন চালু হয়েছে
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Transaction ID <strong className="font-mono-num text-slate-900">{claimResult.trx_id}</strong> যাচাই সম্পন্ন হয়েছে এবং আপনার অ্যাকাউন্টে{' '}
                  <strong>{toBanglaDigits(claimResult.plan_months)} মাস</strong> ({toBanglaDigits(claimResult.plan_months * 30)} দিন) প্রো অ্যাক্সেস যুক্ত করা হয়েছে।
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <Link
                  to="/dashboard"
                  onClick={handleClose}
                  className="flex-1 px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold text-center"
                >
                  ড্যাশবোর্ডে যান / Go to Dashboard
                </Link>
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-5 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  বন্ধ করুন
                </button>
              </div>
            </div>
          ) : claimResult?.status === 'pending' ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-4 sm:p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-200/80 text-amber-950 text-[11px] font-bold">
                      Status: Pending Verification
                    </div>
                    <p className="text-xs sm:text-sm font-semibold text-amber-950 leading-relaxed">
                      {resubmittedPending
                        ? 'আপনার এই পেমেন্ট রিকোয়েস্টটি ইতিমধ্যে জমা হয়েছে এবং বর্তমানে প্রক্রিয়াধীন (Pending) রয়েছে। দ্রুত যাচাইয়ের জন্য নিচের WhatsApp বাটনে ক্লিক করে আমাদের সাথে যোগাযোগ করুন।'
                        : 'আপনার পেমেন্ট রিকোয়েস্টটি জমা হয়েছে এবং বর্তমানে প্রক্রিয়াধীন (Pending) রয়েছে। পেমেন্ট তথ্য স্বয়ংক্রিয়ভাবে যাচাই না হওয়ায় দ্রুত অ্যাপ্রুভালের জন্য নিচের WhatsApp বাটনে ক্লিক করে আমাদের সাথে যোগাযোগ করুন (অথবা ইমেইলে আপনার TrxID পাঠিয়ে দিন)।'}
                    </p>
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-2.5 rounded-xl bg-white/90 border border-amber-200/80 p-3 text-xs">
                  <div>
                    <dt className="text-[11px] text-slate-500">Transaction ID (TrxID)</dt>
                    <dd className="font-bold text-slate-900 font-mono-num">{claimResult.trx_id}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">নিট পেমেন্ট (Net Paid)</dt>
                    <dd className="font-bold text-emerald-700 font-mono-num">
                      ৳ {toBanglaDigits(claimResult.final_amount_bdt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">প্রেরক নম্বর (Sender)</dt>
                    <dd className="font-semibold text-slate-800 font-mono-num">
                      {claimResult.sender_number}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">প্ল্যান মেয়াদ</dt>
                    <dd className="font-semibold text-slate-800">
                      {toBanglaDigits(claimResult.plan_months)} মাস
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Pre-filled Direct WhatsApp & Email Support Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <a
                  href={`https://wa.me/${claimResult.support_whatsapp_number || effectiveSettings.support_whatsapp_number}?text=${encodeURIComponent(
                    buildSupportDetailsText(claimResult)
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors text-center"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>WhatsApp-এ TrxID পাঠান</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>

                <a
                  href={`mailto:${claimResult.support_email || effectiveSettings.support_email}?subject=${encodeURIComponent(
                    `MukiSoft Stock AI Payment Verification — TrxID: ${claimResult.trx_id}`
                  )}&body=${encodeURIComponent(buildSupportDetailsText(claimResult))}`}
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors text-center"
                >
                  <Mail className="w-4 h-4 shrink-0" />
                  <span>Email-এ TrxID পাঠান</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              </div>

              <div className="flex items-center justify-between pt-1">
                <Link
                  to="/dashboard"
                  onClick={handleClose}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  ড্যাশবোর্ডে পেমেন্ট ইতিহাস দেখুন →
                </Link>
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  বন্ধ করুন
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitClaim} className="space-y-4">
              {/* Step 1: Smart Month Selector */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-800">
                    ১. সাবস্ক্রিপশন মেয়াদ নির্বাচন করুন (Months)
                  </label>
                  {multiMonthSavingsBdt > 0 && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                      সাশ্রয় ৳ {toBanglaDigits(multiMonthSavingsBdt)}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {PRESET_MONTHS.map((m) => {
                    const active = planMonths === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPlanMonths(m)}
                        className={`py-2 px-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-blue-700 text-white border-blue-700 shadow-2xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-blue-400'
                        }`}
                      >
                        {toBanglaDigits(m)} মাস
                        <span className="block text-[10px] font-normal opacity-80">
                          {m} {m === 1 ? 'Month' : 'Months'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Incremental Stepper (1 to 24 months) */}
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2">
                  <span className="text-xs font-medium text-slate-600">
                    কাস্টম মেয়াদ (১–২৪ মাস):
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPlanMonths((m) => Math.max(1, m - 1))}
                      disabled={planMonths <= 1}
                      aria-label="Decrease months"
                      className="w-8 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center text-slate-700 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="min-w-[68px] text-center text-sm font-extrabold text-slate-900 font-mono-num">
                      {toBanglaDigits(planMonths)} মাস
                    </span>
                    <button
                      type="button"
                      onClick={() => setPlanMonths((m) => Math.min(24, m + 1))}
                      disabled={planMonths >= 24}
                      aria-label="Increase months"
                      className="w-8 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center text-slate-700 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Step 2: Promo Coupon Code */}
              <div className="space-y-2">
                <label
                  htmlFor="checkout-coupon-input"
                  className="block text-xs font-bold text-slate-800"
                >
                  Promo Coupon Code / কুপন কোড (যদি থাকে)
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Tag className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="checkout-coupon-input"
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      placeholder="যেমন: MUKISOFT20"
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-8 pr-3 py-2 text-xs sm:text-sm font-mono-num uppercase text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
                    />
                  </div>
                  {appliedCoupon ? (
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedCoupon(null);
                        setCouponInput('');
                        setCouponError(null);
                      }}
                      className="px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold cursor-pointer whitespace-nowrap"
                    >
                      সরান
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={couponLoading || !couponInput.trim()}
                      onClick={() => void handleApplyCoupon()}
                      className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                    >
                      {couponLoading ? 'যাচাই...' : 'Apply / প্রয়োগ করুন'}
                    </button>
                  )}
                </div>
                {couponError && (
                  <p className="text-[11px] font-semibold text-rose-700">{couponError}</p>
                )}
              </div>

              {/* Price Breakdown Box */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-700">
                  <span>Base Price ({toBanglaDigits(planMonths)} মাস)</span>
                  <span className="font-mono-num font-semibold">
                    ৳ {toBanglaDigits(baseAmountBdt)}
                  </span>
                </div>
                {appliedCoupon && (
                  <div className="flex items-center justify-between text-emerald-800 font-semibold">
                    <span>
                      Coupon Discount ({appliedCoupon.code} · -{toBanglaDigits(appliedCoupon.discount_percent)}%)
                    </span>
                    <span className="font-mono-num">- ৳ {toBanglaDigits(discountAmountBdt)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between pt-1.5 border-t border-emerald-200/80 text-sm font-extrabold text-slate-900">
                  <span>Net Payable BDT (সর্বমোট প্রদেয়)</span>
                  <span className="font-mono-num text-emerald-800 text-base">
                    ৳ {toBanglaDigits(finalAmountBdt)}
                  </span>
                </div>
              </div>

              {/* Step 3: Send Money Receiver Box with Copy Button */}
              <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-blue-950">
                    ২. Send Money পেমেন্ট নম্বর
                  </span>
                  <span className="text-[11px] font-semibold text-blue-800 bg-white border border-blue-200 px-2 py-0.5 rounded-md">
                    {effectiveSettings.payment_method_label}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 bg-white border border-blue-200 rounded-xl px-3.5 py-2.5">
                  <span className="text-lg font-extrabold text-slate-900 font-mono-num tracking-wider select-all">
                    {effectiveSettings.payment_receiver_number}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyReceiverNumber()}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                      copiedNumber
                        ? 'bg-emerald-600 text-white'
                        : 'bg-blue-700 hover:bg-blue-800 text-white'
                    }`}
                  >
                    {copiedNumber ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>কপি হয়েছে!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>নম্বর কপি করুন</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Prominent 1-2 Minute Bengali Instruction Notice */}
                <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] sm:text-xs font-semibold text-amber-950 leading-relaxed">
                  উপরের নম্বরে নির্ধারিত টাকা Send Money করার ১–২ মিনিট পর নিচে আপনার প্রেরক মোবাইল নম্বর এবং Transaction ID (TrxID) সাবমিট করুন।
                </div>
              </div>

              {/* Step 4: Sender Number & TrxID Submission Form */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="checkout-sender-number"
                    className="block text-xs font-bold text-slate-700 mb-1"
                  >
                    যে নম্বর থেকে টাকা পাঠিয়েছেন *
                  </label>
                  <input
                    id="checkout-sender-number"
                    type="tel"
                    required
                    value={senderNumber}
                    onChange={(e) => setSenderNumber(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono-num text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="checkout-trx-id"
                    className="block text-xs font-bold text-slate-700 mb-1"
                  >
                    Transaction ID (TrxID) *
                  </label>
                  <input
                    id="checkout-trx-id"
                    type="text"
                    required
                    value={trxId}
                    onChange={(e) => setTrxId(e.target.value.toUpperCase())}
                    placeholder="যেমন: BKA8X92K1M"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono-num uppercase text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
                  />
                </div>
              </div>

              {/* Mandatory Legal Clickwrap */}
              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-700 leading-relaxed cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={consentAgreed}
                  onChange={(e) => setConsentAgreed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700 shrink-0 cursor-pointer"
                />
                <span>
                  <strong className="text-slate-900">I Agree (সম্মতি):</strong> এটি সফটওয়্যার ও মার্কেট রিসার্চ ড্যাশবোর্ড অ্যাক্সেস ফি (SaaS Tool Fee)—কোনো বিনিয়োগ আমানত বা BSEC পরামর্শ সেবা নয় এবং প্ল্যাটফর্মটি কোনো BO/CDBL ক্রেডেনশিয়াল চায় না।{' '}
                  <Link
                    to="/risk-disclosure"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-700 font-semibold underline"
                  >
                    শর্তাবলি ও ঝুঁকি নীতিমালা
                  </Link>
                </span>
              </label>

              {submitError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 leading-relaxed">
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>যাচাই ও সাবমিট হচ্ছে...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      ৳ {toBanglaDigits(finalAmountBdt)} পেমেন্ট সাবমিট ও যাচাই করুন
                    </span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
