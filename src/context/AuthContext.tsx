import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabaseClient';

export type UserRole = 'user' | 'admin' | 'super_admin';

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  trial_ends_at: string | null;
  subscription_ends_at: string | null;
  created_at: string;
}

export interface PlatformSettings {
  id: number;
  free_trial_days: number;
  monthly_price_bdt: number;
  yearly_price_bdt: number;
  payment_method_label: string;
  payment_receiver_number: string;
  support_whatsapp_number: string;
  support_email: string;
  updated_at: string;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  id: 1,
  free_trial_days: 7,
  monthly_price_bdt: 199,
  yearly_price_bdt: 1999,
  payment_method_label: 'Mobile Banking (Send Money)',
  payment_receiver_number: '01303595062',
  support_whatsapp_number: '8801303595062',
  support_email: 'contact@mukisoft.tech',
  updated_at: new Date().toISOString(),
};

interface SignUpParams {
  fullName: string;
  email: string;
  password: string;
}

interface SignInParams {
  email: string;
  password: string;
}

interface AuthActionResult {
  error: string | null;
  needsEmailConfirmation?: boolean;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  platformSettings: PlatformSettings;
  loading: boolean;
  profileLoading: boolean;
  oauthError: string | null;
  clearOAuthError: () => void;
  isTrialActive: boolean;
  isPaidActive: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isAdminOrSuperAdmin: boolean;
  hasFullAccess: boolean;
  remainingDays: number;
  accessLabelBn: string;
  upgradeModalOpen: boolean;
  upgradePromptSymbol?: string;
  openUpgradeModal: (symbol?: string) => void;
  closeUpgradeModal: () => void;
  signUpWithEmail: (params: SignUpParams) => Promise<AuthActionResult>;
  signInWithEmail: (params: SignInParams) => Promise<AuthActionResult>;
  signInWithGoogle: () => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function computeRemainingDays(endIso: string | null | undefined, nowMs: number): number {
  if (!endIso) return 0;
  const endMs = Date.parse(endIso);
  if (!Number.isFinite(endMs) || endMs <= nowMs) return 0;
  return Math.max(1, Math.ceil((endMs - nowMs) / 86_400_000));
}

function mapSupabaseAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'ইমেইল বা পাসওয়ার্ড সঠিক নয়। অনুগ্রহ করে আবার চেষ্টা করুন।';
  }
  if (lower.includes('email not confirmed')) {
    return 'আপনার ইমেইল এখনো ভেরিফাই করা হয়নি। অনুগ্রহ করে ইনবক্স/স্প্যাম ফোল্ডার থেকে কনফার্মেশন লিংকে ক্লিক করুন।';
  }
  if (lower.includes('user already registered')) {
    return 'এই ইমেইল দিয়ে ইতিমধ্যেই একটি অ্যাকাউন্ট তৈরি করা আছে। অনুগ্রহ করে লগইন করুন।';
  }
  if (lower.includes('password should be at least')) {
    return 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।';
  }
  if (lower.includes('rate limit')) {
    return 'অনেকবার চেষ্টা করা হয়েছে। অনুগ্রহ করে কয়েক মিনিট পর আবার চেষ্টা করুন।';
  }
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'গুগল লগইন এই মুহূর্তে সক্রিয় নেই। অনুগ্রহ করে ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন অথবা অ্যাডমিনের সাথে যোগাযোগ করুন।';
  }
  if (
    lower.includes('access_denied') ||
    lower.includes('denied access') ||
    lower.includes('cancel')
  ) {
    return 'গুগল লগইন বাতিল করা হয়েছে। আবার চেষ্টা করতে "Continue with Google" বাটনে ক্লিক করুন।';
  }
  if (
    lower.includes('oauth') ||
    lower.includes('external code') ||
    lower.includes('flow_state_expired') ||
    lower.includes('bad_oauth')
  ) {
    return 'গুগল অথেনটিকেশন সম্পন্ন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।';
  }
  return message || 'অ্যাকাউন্ট যাচাই করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।';
}

function readAndClearOAuthUrlError(): string | null {
  if (typeof window === 'undefined') return null;

  try {
    const url = new URL(window.location.href);
    const searchError = url.searchParams.get('error');
    const searchErrorCode = url.searchParams.get('error_code');
    const searchErrorDesc = url.searchParams.get('error_description');

    const rawHash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
    const hashParams = new URLSearchParams(rawHash);
    const hashError = hashParams.get('error');
    const hashErrorCode = hashParams.get('error_code');
    const hashErrorDesc = hashParams.get('error_description');

    const hasError = Boolean(searchError || searchErrorCode || hashError || hashErrorCode);
    if (!hasError) return null;

    const combinedMessage = [
      searchErrorDesc,
      hashErrorDesc,
      searchError,
      hashError,
      searchErrorCode,
      hashErrorCode,
    ]
      .filter((part): part is string => Boolean(part && part.trim()))
      .join(' ');

    url.searchParams.delete('error');
    url.searchParams.delete('error_code');
    url.searchParams.delete('error_description');

    if (hashError || hashErrorCode || hashErrorDesc) {
      hashParams.delete('error');
      hashParams.delete('error_code');
      hashParams.delete('error_description');
      const nextHash = hashParams.toString();
      url.hash = nextHash ? `#${nextHash}` : '';
    }

    window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
    return mapSupabaseAuthError(combinedMessage.replace(/\+/g, ' '));
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(
    DEFAULT_PLATFORM_SETTINGS
  );
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [oauthError, setOAuthError] = useState<string | null>(() => readAndClearOAuthUrlError());
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradePromptSymbol, setUpgradePromptSymbol] = useState<string | undefined>(undefined);

  const profileRequestIdRef = useRef(0);
  const activeProfileLoadUserRef = useRef<string | null>(null);
  const loadedProfileUserRef = useRef<string | null>(null);

  const clearOAuthError = useCallback(() => {
    setOAuthError(null);
  }, []);

  const loadPlatformSettings = useCallback(async () => {
    try {
      const { data: settingsData, error } = await supabase
        .from('platform_settings')
        .select(
          'id, free_trial_days, monthly_price_bdt, yearly_price_bdt, payment_method_label, payment_receiver_number, support_whatsapp_number, support_email, updated_at'
        )
        .eq('id', 1)
        .maybeSingle();

      if (!error && settingsData) {
        setPlatformSettings(settingsData as PlatformSettings);
      }
    } catch {
      // Keep fallback settings if offline
    }
  }, []);

  const loadUserProfile = useCallback(async (userId: string) => {
    const requestId = ++profileRequestIdRef.current;
    activeProfileLoadUserRef.current = userId;
    setProfileLoading(true);
    try {
      const fetchOnce = async () =>
        supabase
          .from('user_profiles')
          .select('id, full_name, email, role, trial_ends_at, subscription_ends_at, created_at')
          .eq('id', userId)
          .maybeSingle();

      let { data, error } = await fetchOnce();

      // If on_auth_user_created trigger is still committing right after OAuth/email signup, retry briefly
      const retryDelaysMs = [350, 750, 1250];
      for (const delayMs of retryDelaysMs) {
        if (data || error || requestId !== profileRequestIdRef.current) break;
        await new Promise((r) => window.setTimeout(r, delayMs));
        if (requestId !== profileRequestIdRef.current) return;
        const retry = await fetchOnce();
        data = retry.data;
        error = retry.error;
      }

      if (requestId !== profileRequestIdRef.current) return;

      if (error) {
        console.warn('[MukiSoft Auth] Could not load user_profiles:', error.message);
        setProfile((prev) => (prev?.id === userId ? prev : null));
      } else if (data) {
        loadedProfileUserRef.current = userId;
        setProfile(data as UserProfile);
      } else {
        setProfile((prev) => (prev?.id === userId ? prev : null));
      }

      await loadPlatformSettings();
    } catch (err) {
      if (requestId !== profileRequestIdRef.current) return;
      console.warn('[MukiSoft Auth] Profile hydration error:', err);
    } finally {
      if (requestId === profileRequestIdRef.current) {
        activeProfileLoadUserRef.current = null;
        setProfileLoading(false);
      }
    }
  }, [loadPlatformSettings]);

  useEffect(() => {
    let active = true;

    const init = async () => {
      try {
        await loadPlatformSettings();
        const {
          data: { session: initialSession },
        } = await supabase.auth.getSession();
        if (!active) return;
        setSession(initialSession);
        if (initialSession?.user?.id) {
          setOAuthError(null);
          await loadUserProfile(initialSession.user.id);
        } else {
          loadedProfileUserRef.current = null;
          setProfile(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      setSession(nextSession);

      const nextUserId = nextSession?.user?.id ?? null;
      if (nextUserId) {
        if (event === 'SIGNED_IN') {
          setOAuthError(null);
        }

        const shouldLoadProfile =
          event === 'USER_UPDATED' ||
          (event === 'SIGNED_IN' &&
            loadedProfileUserRef.current !== nextUserId &&
            activeProfileLoadUserRef.current !== nextUserId) ||
          (event === 'INITIAL_SESSION' &&
            loadedProfileUserRef.current !== nextUserId &&
            activeProfileLoadUserRef.current !== nextUserId) ||
          (event === 'TOKEN_REFRESHED' &&
            loadedProfileUserRef.current !== nextUserId &&
            activeProfileLoadUserRef.current !== nextUserId);

        if (shouldLoadProfile) {
          // Defer outside the auth callback to avoid Supabase JS v2 auth-lock re-entrancy
          window.setTimeout(() => {
            if (!active) return;
            if (
              event !== 'USER_UPDATED' &&
              (loadedProfileUserRef.current === nextUserId ||
                activeProfileLoadUserRef.current === nextUserId)
            ) {
              return;
            }
            void loadUserProfile(nextUserId);
          }, 0);
        }
      } else {
        profileRequestIdRef.current += 1;
        activeProfileLoadUserRef.current = null;
        loadedProfileUserRef.current = null;
        setProfile(null);
        setProfileLoading(false);
        window.setTimeout(() => {
          if (!active) return;
          void loadPlatformSettings();
        }, 0);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadPlatformSettings, loadUserProfile]);

  // Real-time subscription to platform_settings (id = 1) for both anon and authenticated sessions
  useEffect(() => {
    const settingsChannel = supabase
      .channel('platform-settings-live')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'platform_settings',
          filter: 'id=eq.1',
        },
        (payload) => {
          if (payload.new && typeof payload.new === 'object' && 'id' in payload.new) {
            setPlatformSettings(payload.new as PlatformSettings);
          } else {
            void loadPlatformSettings();
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(settingsChannel);
    };
  }, [loadPlatformSettings]);

  // Real-time subscription to user_profiles updates (e.g., admin approves payment or extends trial)
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;

    const channel = supabase
      .channel(`user-profile-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_profiles',
          filter: `id=eq.${userId}`,
        },
        (payload) => {
          setNowTick(Date.now());
          if (payload.new && typeof payload.new === 'object' && 'id' in payload.new) {
            setProfile(payload.new as UserProfile);
          } else {
            void loadUserProfile(userId);
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [session?.user?.id, loadUserProfile]);

  // Refresh clock every minute so trial/subscription expiration transitions accurately
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const isTrialActive = useMemo(() => {
    if (!profile?.trial_ends_at) return false;
    const endMs = Date.parse(profile.trial_ends_at);
    return Number.isFinite(endMs) && nowTick < endMs;
  }, [profile?.trial_ends_at, nowTick]);

  const isPaidActive = useMemo(() => {
    if (!profile?.subscription_ends_at) return false;
    const endMs = Date.parse(profile.subscription_ends_at);
    return Number.isFinite(endMs) && nowTick < endMs;
  }, [profile?.subscription_ends_at, nowTick]);

  const isAdmin = profile?.role === 'admin';
  const isSuperAdmin = profile?.role === 'super_admin';
  const isAdminOrSuperAdmin = isAdmin || isSuperAdmin;
  const hasFullAccess = isTrialActive || isPaidActive || isAdminOrSuperAdmin;

  const remainingDays = useMemo(() => {
    if (isPaidActive) {
      return computeRemainingDays(profile?.subscription_ends_at, nowTick);
    }
    if (isTrialActive) {
      return computeRemainingDays(profile?.trial_ends_at, nowTick);
    }
    return 0;
  }, [isPaidActive, isTrialActive, profile?.subscription_ends_at, profile?.trial_ends_at, nowTick]);

  const accessLabelBn = useMemo(() => {
    if (!session?.user) return 'লগআউট';
    if (isSuperAdmin) return 'সুপার অ্যাডমিন (আনলিমিটেড)';
    if (isAdmin) return 'অ্যাডমিন (আনলিমিটেড)';
    if (isPaidActive) return `প্রো অ্যাক্সেস · ${remainingDays} দিন বাকি`;
    if (isTrialActive) return `ফ্রি ট্রায়াল · ${remainingDays} দিন বাকি`;
    return 'ট্রায়াল শেষ (ফ্রি সীমিত)';
  }, [session?.user, isSuperAdmin, isAdmin, isPaidActive, isTrialActive, remainingDays]);

  const signUpWithEmail = useCallback(
    async ({ fullName, email, password }: SignUpParams): Promise<AuthActionResult> => {
      const cleanName = fullName.trim();
      const cleanEmail = email.trim().toLowerCase();
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            full_name: cleanName,
          },
        },
      });
      if (error) {
        return { error: mapSupabaseAuthError(error.message) };
      }
      if (data.session?.user?.id) {
        setSession(data.session);
        await loadUserProfile(data.session.user.id);
        return { error: null, needsEmailConfirmation: false };
      }
      return { error: null, needsEmailConfirmation: true };
    },
    [loadUserProfile]
  );

  const signInWithEmail = useCallback(
    async ({ email, password }: SignInParams): Promise<AuthActionResult> => {
      const cleanEmail = email.trim().toLowerCase();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (error) {
        return { error: mapSupabaseAuthError(error.message) };
      }
      if (data.session?.user?.id) {
        setSession(data.session);
        await loadUserProfile(data.session.user.id);
      }
      return { error: null };
    },
    [loadUserProfile]
  );

  const signInWithGoogle = useCallback(async (): Promise<AuthActionResult> => {
    setOAuthError(null);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin + '/dashboard',
        },
      });
      if (error) {
        return { error: mapSupabaseAuthError(error.message) };
      }
      return { error: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      return { error: mapSupabaseAuthError(message) };
    }
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    profileRequestIdRef.current += 1;
    activeProfileLoadUserRef.current = null;
    loadedProfileUserRef.current = null;
    setSession(null);
    setProfile(null);
    setOAuthError(null);
    await loadPlatformSettings();
  }, [loadPlatformSettings]);

  const refreshProfile = useCallback(async () => {
    await loadPlatformSettings();
    const userId = session?.user?.id;
    if (userId) {
      await loadUserProfile(userId);
    }
  }, [session?.user?.id, loadPlatformSettings, loadUserProfile]);

  const openUpgradeModal = useCallback((symbol?: string) => {
    setUpgradePromptSymbol(symbol ? symbol.trim().toUpperCase() : undefined);
    setUpgradeModalOpen(true);
  }, []);

  const closeUpgradeModal = useCallback(() => {
    setUpgradeModalOpen(false);
    setUpgradePromptSymbol(undefined);
  }, []);

  const value: AuthContextValue = {
    session,
    user: session?.user ?? null,
    profile,
    platformSettings,
    loading,
    profileLoading,
    oauthError,
    clearOAuthError,
    isTrialActive,
    isPaidActive,
    isAdmin,
    isSuperAdmin,
    isAdminOrSuperAdmin,
    hasFullAccess,
    remainingDays,
    accessLabelBn,
    upgradeModalOpen,
    upgradePromptSymbol,
    openUpgradeModal,
    closeUpgradeModal,
    signUpWithEmail,
    signInWithEmail,
    signInWithGoogle,
    signOut,
    refreshProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
