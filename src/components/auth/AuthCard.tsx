import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { toBanglaDigits } from '../../utils/quantConsensus';

interface AuthCardProps {
  initialMode?: 'signup' | 'login';
  embeddedInHero?: boolean;
  onSuccess?: () => void;
}

export function AuthCard({
  initialMode = 'signup',
  embeddedInHero = false,
  onSuccess,
}: AuthCardProps) {
  const {
    user,
    profile,
    platformSettings,
    hasFullAccess,
    isTrialActive,
    isPaidActive,
    isAdmin,
    isSuperAdmin,
    isAdminOrSuperAdmin,
    remainingDays,
    openUpgradeModal,
    signUpWithEmail,
    signInWithEmail,
  } = useAuth();

  const trialDays = Math.max(0, Number(platformSettings.free_trial_days || 0));

  const [mode, setMode] = useState<'signup' | 'login'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [consentAgreed, setConsentAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // If already logged in and shown in Hero, display compact Member Access Card
  if (user && embeddedInHero) {
    const displayName =
      profile?.full_name?.trim() ||
      (typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : '') ||
      user.email ||
      'Member';

    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                hasFullAccess
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
            >
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-500">
                স্বাগতম · Logged In Member
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
                {displayName}
              </h2>
              <p className="text-xs text-slate-500 truncate">{user.email}</p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap shrink-0 ${
              hasFullAccess
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {isSuperAdmin
              ? 'Super Admin'
              : isAdmin
                ? 'Admin'
                : isPaidActive
                  ? `প্রো · ${toBanglaDigits(remainingDays)} দিন বাকি`
                  : isTrialActive
                    ? `ট্রায়াল · ${toBanglaDigits(remainingDays)} দিন বাকি`
                    : 'ট্রায়াল শেষ'}
          </span>
        </div>

        {hasFullAccess ? (
          <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                {isPaidActive
                  ? `আপনার প্রো সাবস্ক্রিপশন সক্রিয় (${toBanglaDigits(remainingDays)} দিন বাকি)`
                  : isSuperAdmin
                    ? 'সুপার অ্যাডমিন ফুল অ্যাক্সেস সক্রিয়'
                    : isAdmin
                      ? 'অ্যাডমিন ফুল অ্যাক্সেস সক্রিয়'
                      : `ফ্রি ট্রায়াল সক্রিয় — সকল স্ক্রিনার ও টুল আনলক (${toBanglaDigits(remainingDays)} দিন বাকি)`}
              </span>
            </div>
            <p className="text-xs text-emerald-900/80 leading-relaxed">
              ডেইলি স্ক্রিনারের সকল ম্যাচ, ২০-ইন্ডিকেটর AI অ্যানালাইজার, চার্ট টার্মিনাল ও আপনার ব্যক্তিগত ওয়াচলিস্ট এখন সম্পূর্ণ আনলকড।
            </p>
            {!isAdminOrSuperAdmin && (
              <button
                type="button"
                onClick={() => openUpgradeModal()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800 text-xs font-bold transition-colors cursor-pointer"
              >
                <span>মেয়াদ বাড়ান / Extend Subscription</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ) : (
          <div className="rounded-xl bg-amber-50/80 border border-amber-200 p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
              <Lock className="w-4 h-4 text-amber-700 shrink-0" />
              <span>আপনার ফ্রি ট্রায়াল মেয়াদ শেষ হয়েছে</span>
            </div>
            <p className="text-xs text-amber-900/90 leading-relaxed">
              প্রতিদিন শীর্ষ ২টি স্টক ফ্রি দেখার পাশাপাশি সকল স্ক্রিনার ম্যাচ ও আনলিমিটেড অ্যানালাইজার আনলক করতে সাবস্ক্রিপশন নিন।
            </p>
            <button
              type="button"
              onClick={() => openUpgradeModal()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <span>সাবস্ক্রিপশন কিনুন / Unlock Full Access</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Link
            to="/dashboard"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors text-center"
          >
            <span>ড্যাশবোর্ড ও ওয়াচলিস্ট</span>
          </Link>
          <Link
            to="/analyzer"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors text-center"
          >
            <span>AI অ্যানালাইজার →</span>
          </Link>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (mode === 'signup') {
      if (fullName.trim().length < 2) {
        setErrorMsg('অনুগ্রহ করে আপনার পূর্ণ নাম লিখুন।');
        return;
      }
      if (!consentAgreed) {
        setErrorMsg(
          'অ্যাকাউন্ট তৈরি করতে বাধ্যতামূলক শিক্ষামূলক ও ঝুঁকি সতর্কতা সম্মতি বক্সে (I Agree) টিক দিন।'
        );
        return;
      }
    }

    if (password.length < 6) {
      setErrorMsg('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        const res = await signUpWithEmail({
          fullName,
          email,
          password,
        });
        if (res.error) {
          setErrorMsg(res.error);
          return;
        }
        if (res.needsEmailConfirmation) {
          setInfoMsg(
            'অ্যাকাউন্ট তৈরি হয়েছে! আপনার ইমেইল ইনবক্স/স্প্যাম ফোল্ডারে পাঠানো কনফার্মেশন লিংকে ক্লিক করে লগইন করুন।'
          );
          return;
        }
        onSuccess?.();
      } else {
        const res = await signInWithEmail({ email, password });
        if (res.error) {
          setErrorMsg(res.error);
          return;
        }
        onSuccess?.();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4 w-full min-w-0">
      {/* Header Badge */}
      <div className="space-y-1.5">
        {trialDays > 0 && (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>
              {toBanglaDigits(trialDays)} দিনের ফ্রি ফুল-অ্যাক্সেস ট্রায়াল · Free Trial
            </span>
          </div>
        )}
        <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
          {mode === 'signup'
            ? 'নতুন অ্যাকাউন্ট খুলুন (Sign Up)'
            : 'অ্যাকাউন্টে লগইন করুন (Login)'}
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          {mode === 'signup'
            ? trialDays > 0
              ? `নাম, ইমেইল ও পাসওয়ার্ড দিয়ে যোগ দিন—সাথে পাচ্ছেন ${toBanglaDigits(trialDays)} দিনের সম্পূর্ণ ফ্রি ট্রায়াল ও ব্যক্তিগত ওয়াচলিস্ট।`
              : 'নাম, ইমেইল ও পাসওয়ার্ড দিয়ে যোগ দিন এবং আপনার ব্যক্তিগত ওয়াচলিস্ট ও দৈনিক ২টি ফ্রি স্ক্রিনার ব্যবহার করুন।'
            : 'আপনার রেজিস্টার্ড ইমেইল ও পাসওয়ার্ড দিয়ে ড্যাশবোর্ড ও ওয়াচলিস্টে প্রবেশ করুন।'}
        </p>
      </div>

      {/* Mode Switch Tabs */}
      <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-xl border border-slate-200">
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setErrorMsg(null);
            setInfoMsg(null);
          }}
          className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            mode === 'signup'
              ? 'bg-white text-blue-700 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          সাইন-আপ (Sign Up)
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setErrorMsg(null);
            setInfoMsg(null);
          }}
          className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            mode === 'login'
              ? 'bg-white text-blue-700 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          লগইন (Login)
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 leading-relaxed">
          {errorMsg}
        </div>
      )}

      {infoMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 leading-relaxed">
          {infoMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        {mode === 'signup' && (
          <div>
            <label
              htmlFor={embeddedInHero ? 'hero-full-name' : 'auth-full-name'}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              পূর্ণ নাম (Full Name) *
            </label>
            <input
              id={embeddedInHero ? 'hero-full-name' : 'auth-full-name'}
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="আপনার পূর্ণ নাম লিখুন"
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
            />
          </div>
        )}

        <div>
          <label
            htmlFor={embeddedInHero ? 'hero-email' : 'auth-email'}
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            ইমেইল ঠিকানা (Email) *
          </label>
          <input
            id={embeddedInHero ? 'hero-email' : 'auth-email'}
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
          />
        </div>

        <div>
          <label
            htmlFor={embeddedInHero ? 'hero-password' : 'auth-password'}
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            পাসওয়ার্ড (Password) *
          </label>
          <div className="relative">
            <input
              id={embeddedInHero ? 'hero-password' : 'auth-password'}
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড"
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 pr-10 text-sm text-slate-900 outline-none focus:border-blue-700 focus:bg-white"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mode === 'signup' && (
          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-[11px] sm:text-xs text-slate-700 leading-relaxed cursor-pointer">
            <input
              type="checkbox"
              required
              checked={consentAgreed}
              onChange={(e) => setConsentAgreed(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700 shrink-0 cursor-pointer"
            />
            <span>
              <strong className="text-slate-900">I Agree (সম্মতি):</strong> এটি কেবল একটি শিক্ষামূলক ও নিজস্ব রিসার্চ কোয়ান্টিটেটিভ সফটওয়্যার—কোনো বিনিয়োগ পরামর্শ বা নিশ্চিত মুনাফার গ্যারান্টি নয়। আমার সকল বিনিয়োগ সিদ্ধান্ত ও ঝুঁকি সম্পূর্ণ নিজস্ব।{' '}
              <Link
                to="/risk-disclosure"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-700 font-semibold underline hover:text-blue-800"
              >
                শর্তাবলি ও ঝুঁকি নীতিমালা
              </Link>
            </span>
          </label>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{mode === 'signup' ? 'অ্যাকাউন্ট তৈরি হচ্ছে...' : 'লগইন হচ্ছে...'}</span>
            </>
          ) : (
            <>
              <span>
                {mode === 'signup'
                  ? trialDays > 0
                    ? `ফ্রি ট্রায়াল শুরু করুন (${toBanglaDigits(trialDays)} দিন)`
                    : 'ফ্রি অ্যাকাউন্ট তৈরি করুন (Sign Up)'
                  : 'লগইন করুন (Sign In)'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </form>

      <div className="flex items-center gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
        <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
        <span>
          কোনো BO অ্যাকাউন্ট বা CDBL ক্রেডেনশিয়াল চাওয়া হয় না · Supabase সুরক্ষিত অথেনটিকেশন
        </span>
      </div>
    </div>
  );
}
