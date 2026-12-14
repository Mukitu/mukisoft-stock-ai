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
  readCachedMarketLive,
  readCachedTopPicks,
  shouldAdoptLiveTopPicks,
} from '../services/apiClient';
import { getBDMarketSession, getLockedTradingDateBst } from '../utils/bdMarketSession';
import { QuotaExceededError } from '../services/quotaService';
import { useAuth } from '../context/AuthContext';

export function useMarketLive() {
  const session = getBDMarketSession();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['market-live'],
    queryFn: fetchMarketLive,
    placeholderData: () => readCachedMarketLive() ?? undefined,
    staleTime: 60_000,
    retry: 2,
    retryDelay: 2_500,
    refetchInterval: (q) => {
      const current = q.state.data;
      if (!current || current.status === 'offline' || current.dsex === 'সংগ্রহ হচ্ছে...') {
        return 12_000;
      }
      return session.is_live ? 60_000 : false;
    },
  });

  // Simultaneously upgrade DSEX/DS30 with live intraday data from always-awake Render backend
  useEffect(() => {
    let active = true;
    void fetchLiveMarketFromApi(15_000).then((liveTicker) => {
      if (active && liveTicker && liveTicker.dsex && liveTicker.dsex !== 'সংগ্রহ হচ্ছে...') {
        queryClient.setQueryData(['market-live'], liveTicker);
      }
    });
    return () => {
      active = false;
    };
  }, [queryClient, session.mode]);

  return query;
}

export function useTopPicks() {
  const session = getBDMarketSession();
  const lockedDate = getLockedTradingDateBst();
  const queryClient = useQueryClient();
  const queryKey = ['top-picks', session.mode, lockedDate] as const;

  const query = useQuery({
    queryKey,
    queryFn: () => fetchTopPicks(false),
    placeholderData: () => readCachedTopPicks() ?? undefined,
    staleTime: session.is_live ? 120_000 : 10 * 60_000,
    refetchInterval: session.is_live ? 120_000 : 15 * 60_000,
    retry: 1,
    retryDelay: 1_500,
  });

  // Simultaneously upgrade qualifying setups from synchronized backend /api/daily-picks
  // only when Render has a newer trading_date or a later same-day timestamp with >= picks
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
  }, [session.mode, lockedDate]);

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
  const [edgeCachedData, setEdgeCachedData] = useState<StockAnalysis | undefined>(() =>
    enabled && cleanSym ? getEdgeCachedStockAnalysisSync(cleanSym, exchange) ?? undefined : undefined
  );

  // Instant (0ms) edge hydration from /assets/ml_analysis_cache.json when authorized
  useEffect(() => {
    if (!enabled || !cleanSym) {
      setEdgeCachedData(undefined);
      return;
    }
    const syncHit = getEdgeCachedStockAnalysisSync(cleanSym, exchange);
    if (syncHit) {
      setEdgeCachedData(syncHit);
      return;
    }
    let active = true;
    setEdgeCachedData(undefined);
    void getEdgeCachedStockAnalysis(cleanSym, exchange).then((cached) => {
      if (active && cached) {
        setEdgeCachedData(cached);
      }
    });
    return () => {
      active = false;
    };
  }, [cleanSym, exchange, enabled]);

  const liveQuery = useQuery({
    queryKey: ['stock-analysis', exchange, cleanSym, hasFullAccess],
    queryFn: () =>
      fetchStockAnalysis(
        cleanSym,
        exchange,
        (cached) => {
          setEdgeCachedData(cached);
        },
        hasFullAccess
      ),
    // ALWAYS enabled when symbol provided — the backend pipeline now has 2.5s quota cap
    // and uses the exact same fast cached pipeline as /api/market-history, so it completes
    // in 1-2 seconds with zero premature timeout cards
    enabled: enabled && cleanSym.length > 0,
    staleTime: 180_000,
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
    isLiveRefreshing: Boolean(edgeCachedData && !liveQuery.data && liveQuery.isFetching),
  };
}

export function useMarketTerminalHistory(
  symbol: string,
  exchange: Exchange,
  enabled = true,
  is1mActive = false
) {
  const cleanSym = symbol.trim().toUpperCase();
  const session = getBDMarketSession();
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: ['market-history', exchange, cleanSym],
    queryFn: () => fetchMarketTerminalHistory(cleanSym, exchange),
    placeholderData: () => {
      const existing = queryClient.getQueryData<StockAnalysis>(['stock-analysis', exchange, cleanSym]);
      return existing && existing.chart_history.length >= 15 ? existing : undefined;
    },
    enabled: enabled && cleanSym.length > 0,
    staleTime: session.is_live ? 60_000 : 180_000,
    refetchInterval: session.is_live && is1mActive ? 60_000 : false,
    retry: (failureCount, error) => {
      if (error instanceof StockNotFoundError || error instanceof DataUnavailableError) {
        return false;
      }
      return failureCount < 2;
    },
    retryDelay: (attemptIndex) => Math.min(5_000, 2_500 + attemptIndex * 1_500),
  });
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
