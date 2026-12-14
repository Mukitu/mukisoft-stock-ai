import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from './AuthContext';

export interface WatchlistItem {
  id: string;
  user_id: string;
  ticker: string;
  notes: string | null;
  created_at: string;
}

interface WatchlistToggleResult {
  added: boolean;
  requiresAuth?: boolean;
  error?: string;
}

interface WatchlistContextValue {
  items: WatchlistItem[];
  watchlistSet: Set<string>;
  isLoading: boolean;
  mutatingTicker: string | null;
  isInWatchlist: (ticker: string) => boolean;
  toggleWatchlist: (ticker: string) => Promise<WatchlistToggleResult>;
  addToWatchlist: (ticker: string, notes?: string) => Promise<WatchlistToggleResult>;
  removeFromWatchlist: (ticker: string) => Promise<void>;
  updateWatchlistNotes: (ticker: string, notes: string) => Promise<void>;
  refreshWatchlist: () => Promise<void>;
}

const WatchlistContext = createContext<WatchlistContextValue | undefined>(undefined);

export function WatchlistProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [mutatingTicker, setMutatingTicker] = useState<string | null>(null);

  const refreshWatchlist = useCallback(async () => {
    if (!user?.id) {
      setItems([]);
      return;
    }
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('user_watchlist')
        .select('id, user_id, ticker, notes, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) {
        console.warn('[MukiSoft Watchlist] Load failed:', error.message);
        return;
      }
      setItems((data as WatchlistItem[]) || []);
    } finally {
      setIsLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void refreshWatchlist();
  }, [refreshWatchlist]);

  const watchlistSet = useMemo(() => {
    const s = new Set<string>();
    for (const item of items) {
      const clean = item.ticker.trim().toUpperCase();
      if (clean) s.add(clean);
    }
    return s;
  }, [items]);

  const isInWatchlist = useCallback(
    (ticker: string) => {
      const clean = ticker.trim().toUpperCase();
      return Boolean(clean && watchlistSet.has(clean));
    },
    [watchlistSet]
  );

  const addToWatchlist = useCallback(
    async (ticker: string, notes?: string): Promise<WatchlistToggleResult> => {
      const clean = ticker.trim().toUpperCase();
      if (!clean) return { added: false, error: 'অবৈধ স্টক কোড।' };
      if (!user?.id) {
        return { added: false, requiresAuth: true };
      }
      if (watchlistSet.has(clean)) {
        return { added: true };
      }

      setMutatingTicker(clean);
      try {
        const { data, error } = await supabase
          .from('user_watchlist')
          .insert({
            user_id: user.id,
            ticker: clean,
            notes: notes?.trim() || null,
          })
          .select('id, user_id, ticker, notes, created_at')
          .single();

        if (error) {
          if (error.code === '23505') {
            await refreshWatchlist();
            return { added: true };
          }
          return { added: false, error: error.message };
        }
        if (data) {
          setItems((prev) => [data as WatchlistItem, ...prev.filter((i) => i.ticker !== clean)]);
        }
        return { added: true };
      } finally {
        setMutatingTicker(null);
      }
    },
    [user?.id, watchlistSet, refreshWatchlist]
  );

  const removeFromWatchlist = useCallback(
    async (ticker: string) => {
      const clean = ticker.trim().toUpperCase();
      if (!clean || !user?.id) return;

      setMutatingTicker(clean);
      try {
        const { error } = await supabase
          .from('user_watchlist')
          .delete()
          .eq('user_id', user.id)
          .eq('ticker', clean);

        if (!error) {
          setItems((prev) => prev.filter((item) => item.ticker.toUpperCase() !== clean));
        }
      } finally {
        setMutatingTicker(null);
      }
    },
    [user?.id]
  );

  const toggleWatchlist = useCallback(
    async (ticker: string): Promise<WatchlistToggleResult> => {
      const clean = ticker.trim().toUpperCase();
      if (!clean) return { added: false };
      if (!user?.id) {
        return { added: false, requiresAuth: true };
      }
      if (watchlistSet.has(clean)) {
        await removeFromWatchlist(clean);
        return { added: false };
      }
      return addToWatchlist(clean);
    },
    [user?.id, watchlistSet, addToWatchlist, removeFromWatchlist]
  );

  const updateWatchlistNotes = useCallback(
    async (ticker: string, notes: string) => {
      const clean = ticker.trim().toUpperCase();
      if (!clean || !user?.id) return;

      setMutatingTicker(clean);
      try {
        const trimmed = notes.trim() || null;
        const { error } = await supabase
          .from('user_watchlist')
          .update({ notes: trimmed })
          .eq('user_id', user.id)
          .eq('ticker', clean);

        if (!error) {
          setItems((prev) =>
            prev.map((item) =>
              item.ticker.toUpperCase() === clean ? { ...item, notes: trimmed } : item
            )
          );
        }
      } finally {
        setMutatingTicker(null);
      }
    },
    [user?.id]
  );

  const value: WatchlistContextValue = {
    items,
    watchlistSet,
    isLoading,
    mutatingTicker,
    isInWatchlist,
    toggleWatchlist,
    addToWatchlist,
    removeFromWatchlist,
    updateWatchlistNotes,
    refreshWatchlist,
  };

  return <WatchlistContext.Provider value={value}>{children}</WatchlistContext.Provider>;
}

export function useWatchlist(): WatchlistContextValue {
  const ctx = useContext(WatchlistContext);
  if (!ctx) {
    throw new Error('useWatchlist must be used inside WatchlistProvider');
  }
  return ctx;
}
