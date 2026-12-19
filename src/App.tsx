import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Analytics } from '@vercel/analytics/react';
import { AuthProvider } from './context/AuthContext';
import { WatchlistProvider } from './context/WatchlistContext';
import { MarketTickerBar } from './components/layout/MarketTickerBar';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { FloatingWhatsAppButton } from './components/common/WhatsAppCommunity';
import { CheckoutModal } from './components/subscription/CheckoutModal';
import { HomePage } from './pages/HomePage';
import { AnalyzerPage } from './pages/AnalyzerPage';
import { MarketTerminalPage } from './pages/MarketTerminalPage';
import { DashboardPage } from './pages/DashboardPage';
import { AdminPage } from './pages/AdminPage';
import { AuthPage } from './pages/AuthPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { AboutPage } from './pages/AboutPage';
import { ContactPage } from './pages/ContactPage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';
import { RiskDisclosurePage } from './pages/RiskDisclosurePage';
import { TermsPage } from './pages/TermsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function ScrollToTop() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname, search]);
  return null;
}

function AnalyticsIgnoreSync() {
  const { search } = useLocation();
  useEffect(() => {
    try {
      const params = new URLSearchParams(search);
      const ignoreFlag = params.get('ignore_analytics');
      if (ignoreFlag === 'true') {
        localStorage.setItem('ms_ignore_analytics', '1');
      } else if (ignoreFlag === 'false') {
        localStorage.removeItem('ms_ignore_analytics');
      }
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, [search]);
  return null;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <WatchlistProvider>
          <BrowserRouter>
            <ScrollToTop />
            <AnalyticsIgnoreSync />
            <Analytics
              beforeSend={(event) => {
                try {
                  return localStorage.getItem('ms_ignore_analytics') === '1' ? null : event;
                } catch {
                  return event;
                }
              }}
            />
            <div className="min-h-screen w-full max-w-full overflow-x-hidden flex flex-col bg-slate-50 text-slate-900">
              <MarketTickerBar />
              <Navbar />
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/auth" element={<AuthPage initialMode="login" />} />
                <Route path="/login" element={<AuthPage initialMode="login" />} />
                <Route path="/signup" element={<AuthPage initialMode="signup" />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/admin" element={<AdminPage />} />
                <Route path="/analyzer" element={<AnalyzerPage />} />
                <Route path="/market" element={<MarketTerminalPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/privacy" element={<PrivacyPolicyPage />} />
                <Route path="/terms" element={<TermsPage />} />
                <Route path="/disclaimer" element={<RiskDisclosurePage />} />
                <Route path="/risk-disclosure" element={<RiskDisclosurePage />} />
                <Route path="/risk-policy" element={<RiskDisclosurePage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              <Footer />
              <FloatingWhatsAppButton />
              <CheckoutModal />
            </div>
          </BrowserRouter>
        </WatchlistProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
