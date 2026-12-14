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
  const redirectTarget =
    ((location.state as { from?: string } | null)?.from || '').trim() || '/dashboard';

  if (!loading && user) {
    return <Navigate to={redirectTarget} replace />;
  }

  return (
    <main className="max-w-lg w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 flex-1 space-y-6">
      <AuthCard
        initialMode={initialMode}
        onSuccess={() => navigate(redirectTarget, { replace: true })}
      />
      <SelfRiskDisclaimerBanner />
    </main>
  );
}
