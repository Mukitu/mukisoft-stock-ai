import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Exchange, ManualStockPayload, StockAnalysis, TopPicksResponse } from '../types/market';
import {
  DataUnavailableError,
  StockNotFoundError,
  analyzeDocuments,
  analyzeManualStock,
  fetchLiveMarketFromApi,
  fetchLiveTopPicksFromApi,
  fetchMarketLive,
  fetchMarketTerminalHistory,
  fetchStockAnalysis,
  fetchTopPicks,
  getEdgeCachedStockAnalysis,
  getEdgeCachedStockAnalysisSync,
  getFastEdgeStockAnalysis,
  getLockedSessionAnalysis,
  getLockedSessionAnalysisSync,
  purgeStaleClosedMarketCache,
  readCachedMarketLive,
  readCachedTopPicks,
  shouldAdoptLiveTopPicks,
} from '../services/apiClient';
import {
  getBDMarketSession,
  getLockedTradingDateBst,
  isClosedMarketLockWindow,
} from '../utils/bdMarketSession';
import { QuotaExceededError } from '../services/quotaService';
import { useAuth } from '../context/AuthContext';

export const LIVE_POLL_INTERVAL_MS = 12_000;
export const LIVE_TOP_PICKS_POLL_INTERVAL_MS = 15_000;

export interface BstSessionClockState {
  isLive: boolean;
  isClosedLock: boolean;
  lockedDate: string;
}

function readBstSessionClock(): BstSessionClockState {
  const session = getBDMarketSession();
  return {
    isLive: session.is_live,
    isClosedLock: isClosedMarketLockWindow(),
    lockedDate: getLockedTradingDateBst(),
  };
}

export function useBstMarketClock(): BstSessionClockState {
  const [clock, setClock] = useState<BstSessionClockState>(() => readBstSessionClock());

  useEffect(() => {
    const syncClock = () => {
      const next = readBstSessionClock();
      setClock((prev) => {
        if (
          prev.isLive === next.isLive &&
          prev.isClosedLock === next.isClosedLock &&
          prev.lockedDate === next.lockedDate
        ) {
          return prev;
        }
        if (next.isLive || next.lockedDate !== prev.lockedDate) {
          purgeStaleClosedMarketCache();
        }
        return next;
      });
    };

    const intervalId = window.setInterval(syncClock, 10_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncClock();
    };
    window.addEventListener('focus', syncClock);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncClock);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return clock;
}

export function useMarketLive() {
  const sessionState = useBstMarketClock();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['market-live', sessionState.isLive ? 'live' : sessionState.lockedDate],
    queryFn: fetchMarketLive,
    placeholderData: () => readCachedMarketLive() ?? undefined,
    staleTime: sessionState.isLive ? 10_000 : 60_000,
    retry: 2,
    retryDelay: 2_500,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: sessionState.isLive,
    refetchInterval: (q) => {
      const current = q.state.data;
      if (!current || current.status === 'offline' || current.dsex === 'সংগ্রহ হচ্ছে...') {
        return LIVE_POLL_INTERVAL_MS;
      }
      return sessionState.isLive ? LIVE_POLL_INTERVAL_MS : false;
    },
  });

  // Immediately upgrade DSEX/DS30 with live intraday data on mount / session switch
  useEffect(() => {
    let active = true;
    void fetchLiveMarketFromApi(15_000).then((liveTicker) => {
      if (active && liveTicker && liveTicker.dsex && liveTicker.dsex !== 'সংগ্রহ হচ্ছে...') {
        queryClient.setQueryData(
          ['market-live', sessionState.isLive ? 'live' : sessionState.lockedDate],
          liveTicker
        );
      }
    });
    return () => {
      active = false;
    };
  }, [queryClient, sessionState.isLive, sessionState.lockedDate]);

  return query;
}

export function useTopPicks() {
  const sessionState = useBstMarketClock();
  const session = getBDMarketSession();
  const lockedDate = sessionState.lockedDate;
  const queryClient = useQueryClient();
  const queryKey = ['top-picks', session.mode, lockedDate] as const;

  const query = useQuery({
    queryKey,
    queryFn: () => fetchTopPicks(sessionState.isLive),
    placeholderData: () => readCachedTopPicks() ?? undefined,
    staleTime: sessionState.isLive ? 10_000 : 10 * 60_000,
    refetchInterval: sessionState.isLive ? LIVE_TOP_PICKS_POLL_INTERVAL_MS : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: sessionState.isLive,
    retry: 1,
    retryDelay: 1_500,
  });

  // Immediately sync qualifying setups from backend /api/daily-picks on mount / mode transition
  useEffect(() => {
    let active = true;
    void fetchLiveTopPicksFromApi(20_000).then((liveResult) => {
      if (active && liveResult && liveResult.picks.length > 0) {
        queryClient.setQueryData<TopPicksResponse | undefined>(queryKey, (prev) => {
          const baseline = prev ?? readCachedTopPicks() ?? undefined;
          return shouldAdoptLiveTopPicks(baseline, liveResult) ? liveResult : prev;
        });
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.mode, lockedDate, sessionState.isLive]);

  const refetchLive = async () => {
    const liveResult = await fetchLiveTopPicksFromApi(20_000);
    if (liveResult && liveResult.picks.length > 0) {
      const current = queryClient.getQueryData<TopPicksResponse>(queryKey) ?? readCachedTopPicks() ?? undefined;
      if (shouldAdoptLiveTopPicks(current, liveResult)) {
        queryClient.setQueryData(queryKey, liveResult);
        return liveResult;
      }
    }
    return query.refetch();
  };

  return {
    ...query,
    refetch: refetchLive,
  };
}

export function useStockAnalysis(symbol: string, exchange: Exchange, enabled = true) {
  const { hasFullAccess } = useAuth();
  const cleanSym = symbol.trim().toUpperCase();
  const sessionState = useBstMarketClock();
  const sessionScope = sessionState.isLive ? 'live' : sessionState.lockedDate;

  const [edgeCachedData, setEdgeCachedData] = useState<StockAnalysis | undefined>(() =>
    enabled && cleanSym
      ? getLockedSessionAnalysisSync(cleanSym, exchange) ??
        getEdgeCachedStockAnalysisSync(cleanSym, exchange) ??
        undefined
      : undefined
  );

  // Instant (< 15ms) browser session cache + edge snapshot hydration when authorized
  useEffect(() => {
    if (!enabled || !cleanSym) {
      setEdgeCachedData(undefined);
      return;
    }
    if (sessionState.isLive) {
      setEdgeCachedData(undefined);
      return;
    }
    const syncHit =
      getLockedSessionAnalysisSync(cleanSym, exchange) ??
      getEdgeCachedStockAnalysisSync(cleanSym, exchange);
    if (syncHit && !syncHit.is_stale) {
      setEdgeCachedData(syncHit);
      return;
    }
    let active = true;
    setEdgeCachedData(undefined);
    void (async () => {
      const locked = await getLockedSessionAnalysis(cleanSym, exchange);
      if (active && locked && !locked.is_stale) {
        setEdgeCachedData(locked);
        return;
      }
      const fast = await getFastEdgeStockAnalysis(cleanSym, exchange);
      if (active && fast && fast.isExactCurrentCycle) {
        setEdgeCachedData(fast.analysis);
        return;
      }
      const cached = await getEdgeCachedStockAnalysis(cleanSym, exchange);
      if (active && cached && !cached.is_stale) {
        setEdgeCachedData(cached);
      }
    })();
    return () => {
      active = false;
    };
  }, [cleanSym, exchange, enabled, sessionState.isLive, sessionState.lockedDate]);

  const liveQuery = useQuery({
    queryKey: ['stock-analysis', exchange, cleanSym, hasFullAccess, sessionScope],
    queryFn: () =>
      fetchStockAnalysis(
        cleanSym,
        exchange,
        (cached) => {
          setEdgeCachedData(cached);
        },
        hasFullAccess
      ),
    placeholderData: () =>
      !sessionState.isLive
        ? getLockedSessionAnalysisSync(cleanSym, exchange) ??
          getEdgeCachedStockAnalysisSync(cleanSym, exchange) ??
          undefined
        : undefined,
    enabled: enabled && cleanSym.length > 0,
    staleTime: sessionState.isClosedLock ? Infinity : 10_000,
    refetchInterval: sessionState.isLive ? LIVE_POLL_INTERVAL_MS : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: sessionState.isLive,
    retry: (failureCount, error) => {
      if (
        error instanceof QuotaExceededError ||
        error instanceof StockNotFoundError ||
        error instanceof DataUnavailableError ||
        (error instanceof DOMException && error.name === 'AbortError')
      ) {
        return false;
      }
      return failureCount < 1;
    },
    retryDelay: 2_000,
  });

  // Never show cached data if the user hit the free quota limit or live data is unavailable
  const effectiveData =
    liveQuery.error instanceof QuotaExceededError ||
    liveQuery.error instanceof DataUnavailableError ||
    liveQuery.error instanceof StockNotFoundError
      ? undefined
      : liveQuery.data || edgeCachedData;

  return {
    ...liveQuery,
    data: effectiveData,
    isLiveRefreshing: Boolean(
      effectiveData && !liveQuery.data && liveQuery.isFetching
    ),
  };
}

export function useMarketTerminalHistory(
  symbol: string,
  exchange: Exchange,
  enabled = true,
  _is1mActive = false
) {
  const cleanSym = symbol.trim().toUpperCase();
  const sessionState = useBstMarketClock();
  const sessionScope = sessionState.isLive ? 'live' : sessionState.lockedDate;
  const queryClient = useQueryClient();

  const [edgeCachedData, setEdgeCachedData] = useState<StockAnalysis | undefined>(() =>
    enabled && cleanSym && !sessionState.isLive
      ? getLockedSessionAnalysisSync(cleanSym, exchange) ??
        getEdgeCachedStockAnalysisSync(cleanSym, exchange) ??
        undefined
      : undefined
  );

  useEffect(() => {
    if (!enabled || !cleanSym || sessionState.isLive) {
      setEdgeCachedData(undefined);
      return;
    }
    const syncHit =
      getLockedSessionAnalysisSync(cleanSym, exchange) ??
      getEdgeCachedStockAnalysisSync(cleanSym, exchange);
    if (syncHit && !syncHit.is_stale && syncHit.chart_history.length >= 15) {
      setEdgeCachedData(syncHit);
      return;
    }
    let active = true;
    setEdgeCachedData(undefined);
    void (async () => {
      const locked = await getLockedSessionAnalysis(cleanSym, exchange);
      if (active && locked && !locked.is_stale && locked.chart_history.length >= 15) {
        setEdgeCachedData(locked);
        return;
      }
      const fast = await getFastEdgeStockAnalysis(cleanSym, exchange);
      if (active && fast && fast.isExactCurrentCycle && fast.analysis.chart_history.length >= 15) {
        setEdgeCachedData(fast.analysis);
      }
    })();
    return () => {
      active = false;
    };
  }, [cleanSym, exchange, enabled, sessionState.isLive, sessionState.lockedDate]);

  const query = useQuery({
    queryKey: ['market-history', exchange, cleanSym, sessionScope],
    queryFn: () =>
      fetchMarketTerminalHistory(cleanSym, exchange, (cached) => {
        setEdgeCachedData(cached);
      }),
    placeholderData: () => {
      if (!sessionState.isLive) {
        const syncHit =
          getLockedSessionAnalysisSync(cleanSym, exchange) ??
          getEdgeCachedStockAnalysisSync(cleanSym, exchange);
        if (syncHit && syncHit.chart_history.length >= 15) return syncHit;
      }
      const existing =
        queryClient.getQueryData<StockAnalysis>([
          'stock-analysis',
          exchange,
          cleanSym,
          true,
          sessionScope,
        ]) ??
        queryClient.getQueryData<StockAnalysis>([
          'stock-analysis',
          exchange,
          cleanSym,
          false,
          sessionScope,
        ]);
      return existing && existing.chart_history.length >= 15 ? existing : undefined;
    },
    enabled: enabled && cleanSym.length > 0,
    staleTime: sessionState.isClosedLock ? Infinity : 10_000,
    refetchInterval: sessionState.isLive ? LIVE_POLL_INTERVAL_MS : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: sessionState.isLive,
    retry: (failureCount, error) => {
      if (error instanceof StockNotFoundError || error instanceof DataUnavailableError) {
        return false;
      }
      return failureCount < 2;
    },
    retryDelay: (attemptIndex) => Math.min(5_000, 2_500 + attemptIndex * 1_500),
  });

  const effectiveData =
    query.error instanceof DataUnavailableError || query.error instanceof StockNotFoundError
      ? undefined
      : query.data || edgeCachedData;

  return {
    ...query,
    data: effectiveData,
    isLiveRefreshing: Boolean(effectiveData && !query.data && query.isFetching),
  };
}

export function useManualAnalysisMutation() {
  return useMutation({
    mutationFn: (payload: ManualStockPayload) => analyzeManualStock(payload),
  });
}

export function useDocumentAnalysisMutation() {
  return useMutation({
    mutationFn: ({ files, symbol, exchange }: { files: File[]; symbol: string; exchange: Exchange }) =>
      analyzeDocuments(files, symbol, exchange),
  });
}
