import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Clock, Crown, LogIn, LogOut, Menu, Shield, UserPlus, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { toBanglaDigits } from '../../utils/quantConsensus';

const PRIMARY_LINKS = [
  { to: '/', label: 'হোম' },
  { to: '/analyzer', label: 'AI অ্যানালাইজার' },
  { to: '/market', label: 'মার্কেট চার্ট' },
  { to: '/about', label: 'আমাদের সম্পর্কে' },
  { to: '/contact', label: 'যোগাযোগ' },
];

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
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
    signOut,
  } = useAuth();

  const trialDays = Math.max(0, Number(platformSettings.free_trial_days || 0));

  const displayName =
    profile?.full_name?.trim() ||
    (typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim() : '') ||
    user?.email?.split('@')[0] ||
    'সদস্য';

  const handleLogout = async () => {
    setMobileOpen(false);
    await signOut();
    navigate('/');
  };

  const renderStatusBadge = () => {
    if (!user) return null;
    if (isSuperAdmin) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 whitespace-nowrap">
          <Shield className="w-3 h-3 shrink-0" />
          <span>Super Admin</span>
        </span>
      );
    }
    if (isAdmin) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-sky-50 text-sky-800 border border-sky-200 whitespace-nowrap">
          <Shield className="w-3 h-3 shrink-0" />
          <span>Admin</span>
        </span>
      );
    }
    if (isPaidActive) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap">
          <Crown className="w-3 h-3 shrink-0" />
          <span>প্রো · {toBanglaDigits(remainingDays)} দিন</span>
        </span>
      );
    }
    if (isTrialActive) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-800 border border-blue-200 whitespace-nowrap">
          <Clock className="w-3 h-3 shrink-0" />
          <span>ট্রায়াল · {toBanglaDigits(remainingDays)} দিন</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
        <span>ট্রায়াল শেষ</span>
      </span>
    );
  };

  return (
    <header className="sticky top-0 z-40 w-full max-w-full bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-3 lg:gap-6 min-w-0">
        {/* Zone 1: Single Brand Lockup */}
        <Link to="/" className="flex items-center shrink-0 min-w-0 max-w-[65%]" aria-label="MukiSoft AI Home">
          <img
            src="/assets/logo.svg"
            alt="MukiSoft AI"
            referrerPolicy="no-referrer"
            className="h-8 sm:h-9 w-auto max-w-full"
          />
        </Link>

        {/* Zone 2: Clean Single-Line Nav Links */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600" aria-label="Main Navigation">
          {PRIMARY_LINKS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                  isActive
                    ? 'text-blue-700 border-blue-700 font-semibold'
                    : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Zone 3: Auth & Subscription Status Controls */}
        <div className="hidden lg:flex items-center gap-2.5 shrink-0">
          {loading ? (
            <div className="h-9 w-36 rounded-lg bg-slate-100 animate-pulse" />
          ) : user ? (
            <>
              <div className="flex items-center gap-2 pr-1">
                <span className="text-xs font-semibold text-slate-700 max-w-[130px] truncate" title={user.email || ''}>
                  {displayName}
                </span>
                {renderStatusBadge()}
              </div>
              {isAdminOrSuperAdmin && (
                <Link
                  to="/admin"
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Admin Panel</span>
                </Link>
              )}
              <Link
                to="/dashboard"
                className={`px-3.5 py-2 rounded-lg text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  hasFullAccess
                    ? 'bg-emerald-700 hover:bg-emerald-800'
                    : 'bg-blue-700 hover:bg-blue-800'
                }`}
              >
                ড্যাশবোর্ড ও ওয়াচলিস্ট
              </Link>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="লগআউট করুন"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>লগআউট</span>
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>লগইন</span>
              </Link>
              <Link
                to="/signup"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>
                  {trialDays > 0
                    ? `ফ্রি ট্রায়াল (${toBanglaDigits(trialDays)} দিন)`
                    : 'সাইন-আপ করুন'}
                </span>
              </Link>
            </>
          )}
        </div>

        {/* Mobile Drawer Toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label="Toggle navigation menu"
          className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="lg:hidden bg-white border-t border-slate-200 px-4 py-4 space-y-1.5 shadow-sm">
          {user && (
            <div className="mb-3 p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">{displayName}</div>
                <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
              </div>
              {renderStatusBadge()}
            </div>
          )}

          {PRIMARY_LINKS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `block px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-50 text-blue-700 font-semibold'
                    : 'text-slate-700 hover:bg-slate-50'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
          <NavLink
            to="/risk-disclosure"
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `block px-3.5 py-2.5 rounded-lg text-sm font-medium ${
                isActive ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-700 hover:bg-slate-50'
              }`
            }
          >
            বিনিয়োগ ঝুঁকি ও শর্তাবলি
          </NavLink>

          <div className="pt-3 mt-2 border-t border-slate-200 space-y-2">
            {user ? (
              <>
                {isAdminOrSuperAdmin && (
                  <Link
                    to="/admin"
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center justify-center gap-1.5 w-full text-center px-4 py-2.5 rounded-lg bg-indigo-700 text-white text-sm font-bold"
                  >
                    <Shield className="w-4 h-4" />
                    <span>Admin Panel / অ্যাডমিন প্যানেল</span>
                  </Link>
                )}
                <Link
                  to="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className="block w-full text-center px-4 py-2.5 rounded-lg bg-emerald-700 text-white text-sm font-semibold"
                >
                  ড্যাশবোর্ড ও ওয়াচলিস্ট
                </Link>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-semibold cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>লগআউট করুন</span>
                </button>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="text-center px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-semibold"
                >
                  লগইন
                </Link>
                <Link
                  to="/signup"
                  onClick={() => setMobileOpen(false)}
                  className="text-center px-4 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-semibold"
                >
                  {trialDays > 0 ? `ফ্রি ট্রায়াল (${toBanglaDigits(trialDays)} দিন)` : 'সাইন-আপ'}
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
