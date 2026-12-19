import { Loader2 } from 'lucide-react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthCard } from '../components/auth/AuthCard';
import { SelfRiskDisclaimerBanner } from '../components/common/SelfRiskDisclaimerBanner';
import { useAuth } from '../context/AuthContext';

interface AuthPageProps {
  initialMode?: 'login' | 'signup';
}

export function AuthPage({ initialMode = 'login' }: AuthPageProps) {
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const rawFrom = ((location.state as { from?: string } | null)?.from || '').trim();
  const redirectTarget =
    rawFrom &&
    rawFrom !== '/login' &&
    rawFrom !== '/signup' &&
    rawFrom !== '/auth' &&
    rawFrom !== '/reset-password'
      ? rawFrom
      : '/dashboard';

  if (loading) {
    return (
      <main className="max-w-lg w-full mx-auto px-4 sm:px-6 py-16 flex-1 flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-600">
          <Loader2 className="w-5 h-5 text-blue-700 animate-spin" />
          <span>অ্যাকাউন্ট যাচাই হচ্ছে...</span>
        </div>
      </main>
    );
  }

  if (user) {
    return <Navigate to={redirectTarget} replace />;
  }

  return (
    <main className="max-w-lg w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 flex-1 space-y-6">
      <AuthCard
        key={initialMode}
        initialMode={initialMode}
        onSuccess={() => navigate(redirectTarget, { replace: true })}
      />
      <SelfRiskDisclaimerBanner />
    </main>
  );
}
