import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { SelfRiskDisclaimerBanner } from '../components/common/SelfRiskDisclaimerBanner';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabaseClient';

function mapPasswordUpdateError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('same_password') || lower.includes('different from the old password')) {
    return 'নতুন পাসওয়ার্ডটি আগের পাসওয়ার্ডের মতো হতে পারবে না। অনুগ্রহ করে ভিন্ন একটি পাসওয়ার্ড দিন।';
  }
  if (lower.includes('password should be at least') || lower.includes('weak')) {
    return 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।';
  }
  if (
    lower.includes('session missing') ||
    lower.includes('jwt expired') ||
    lower.includes('expired')
  ) {
    return 'রিসেট লিংকটির মেয়াদ শেষ হয়ে গেছে। অনুগ্রহ করে আবার নতুন রিসেট লিংক অনুরোধ করুন।';
  }
  if (lower.includes('rate limit')) {
    return 'অনেকবার চেষ্টা করা হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।';
  }
  return message || 'পাসওয়ার্ড আপডেট করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।';
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const { user, loading, oauthError, clearOAuthError } = useAuth();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [recoveryDetected, setRecoveryDetected] = useState(false);

  const redirectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryDetected(true);
        clearOAuthError();
      }
    });

    return () => {
      subscription.unsubscribe();
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, [clearOAuthError]);

  const activeError = errorMsg || oauthError;
  const canSetPassword = Boolean(user || recoveryDetected);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    clearOAuthError();

    if (newPassword.length < 6) {
      setErrorMsg('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMsg('দুটি পাসওয়ার্ড এক হয়নি। অনুগ্রহ করে একই পাসওয়ার্ড লিখুন।');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setErrorMsg(mapPasswordUpdateError(error.message));
        return;
      }

      setSuccessMsg('আপনার পাসওয়ার্ড সফলভাবে আপডেট হয়েছে! ড্যাশবোর্ডে নিয়ে যাওয়া হচ্ছে...');
      setNewPassword('');
      setConfirmPassword('');
      redirectTimerRef.current = window.setTimeout(() => {
        navigate('/dashboard', { replace: true });
      }, 1500);
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      setErrorMsg(mapPasswordUpdateError(message));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="max-w-lg w-full mx-auto px-4 sm:px-6 py-16 flex-1 flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-600">
          <Loader2 className="w-5 h-5 text-blue-700 animate-spin" />
          <span>রিসেট লিংক যাচাই হচ্ছে...</span>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-lg w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 flex-1 space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4 w-full min-w-0">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-bold">
            <KeyRound className="w-3.5 h-3.5 shrink-0" />
            <span>পাসওয়ার্ড রিকভারি · Password Reset</span>
          </div>
          <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
            নতুন পাসওয়ার্ড সেট করুন
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            আপনার অ্যাকাউন্টের জন্য কমপক্ষে ৬ অক্ষরের একটি নতুন পাসওয়ার্ড নির্ধারণ করুন।
          </p>
        </div>

        {activeError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 leading-relaxed"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{activeError}</span>
          </div>
        )}

        {successMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs font-semibold text-emerald-800 leading-relaxed space-y-2.5">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900 underline hover:text-emerald-700"
            >
              <span>এখনই ড্যাশবোর্ডে যান</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {!canSetPassword && !successMsg ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 leading-relaxed">
              বৈধ পাসওয়ার্ড রিসেট সেশন পাওয়া যায়নি। ইমেইলের রিসেট লিংকটির মেয়াদ শেষ হয়ে যেতে পারে অথবা আপনি সরাসরি এই পেজে এসেছেন। অনুগ্রহ করে লগইন পেজ থেকে নতুন রিসেট লিংক অনুরোধ করুন।
            </div>
            <Link
              to="/login"
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-bold transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>লগইনে ফিরে যান</span>
            </Link>
          </div>
        ) : (
          !successMsg && (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label
                  htmlFor="reset-new-password"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  নতুন পাসওয়ার্ড (New Password) *
                </label>
                <div className="relative">
                  <input
                    id="reset-new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="কমপক্ষে ৬ অক্ষরের নতুন পাসওয়ার্ড"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 pr-10 text-sm text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="reset-confirm-password"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  নতুন পাসওয়ার্ড নিশ্চিত করুন (Confirm Password) *
                </label>
                <div className="relative">
                  <input
                    id="reset-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="একই পাসওয়ার্ড পুনরায় লিখুন"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 pr-10 text-sm text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>পাসওয়ার্ড সেভ হচ্ছে...</span>
                  </>
                ) : (
                  <>
                    <span>নতুন পাসওয়ার্ড সেভ করুন</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <div className="text-center pt-1">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>লগইনে ফিরে যান</span>
                </Link>
              </div>
            </form>
          )
        )}

        <div className="flex items-center gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>
            কোনো BO অ্যাকাউন্ট বা CDBL ক্রেডেনশিয়াল চাওয়া হয় না · Supabase সুরক্ষিত অথেনটিকেশন
          </span>
        </div>
      </div>

      <SelfRiskDisclaimerBanner />
    </main>
  );
}
