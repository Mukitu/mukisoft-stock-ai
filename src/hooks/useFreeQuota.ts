import { useCallback, useEffect, useRef, useState } from 'react';
import {
  QUOTA_UPDATED_EVENT,
  authorizeAndConsumeQuota,
  computeLiveResetSeconds,
  createDefaultQuotaState,
  fetchServerQuotaStatus,
  isSymbolAlreadyUnlocked,
  readStoredQuotaState,
  syncQuotaState,
  type FreeQuotaState,
} from '../services/quotaService';
import { useAuth } from '../context/AuthContext';

export function useFreeQuota() {
  const { hasFullAccess } = useAuth();
  const [quota, setQuota] = useState<FreeQuotaState>(() => readStoredQuotaState(hasFullAccess));
  const [liveResetSeconds, setLiveResetSeconds] = useState<number>(() =>
    computeLiveResetSeconds(readStoredQuotaState(hasFullAccess))
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const hasTriggeredAutoResetRef = useRef(false);

  const isSubscribed = hasFullAccess || quota.isSubscribed;

  const refreshQuota = useCallback(async () => {
    setIsSyncing(true);
    try {
      const latest = await fetchServerQuotaStatus(hasFullAccess);
      setQuota(latest);
      setLiveResetSeconds(computeLiveResetSeconds(latest));
      hasTriggeredAutoResetRef.current = false;
      return latest;
    } finally {
      setIsSyncing(false);
    }
  }, [hasFullAccess]);

  useEffect(() => {
    void refreshQuota();
  }, [refreshQuota]);

  useEffect(() => {
    const onUpdated = (evt: Event) => {
      const detail = (evt as CustomEvent<FreeQuotaState>).detail;
      if (detail) {
        setQuota(detail);
        setLiveResetSeconds(computeLiveResetSeconds(detail));
        hasTriggeredAutoResetRef.current = false;
      }
    };
    window.addEventListener(QUOTA_UPDATED_EVENT, onUpdated);
    return () => {
      window.removeEventListener(QUOTA_UPDATED_EVENT, onUpdated);
    };
  }, []);

  useEffect(() => {
    if (isSubscribed) {
      setLiveResetSeconds(0);
      return;
    }

    const updateTick = () => {
      const secs = computeLiveResetSeconds(quota);
      setLiveResetSeconds(secs);

      if (secs === 0 && quota.symbols.length > 0 && !hasTriggeredAutoResetRef.current) {
        hasTriggeredAutoResetRef.current = true;
        void refreshQuota();
      }
    };

    updateTick();
    const timer = window.setInterval(updateTick, 1000);
    return () => window.clearInterval(timer);
  }, [isSubscribed, quota, refreshQuota]);

  const authorizeSymbolAnalysis = useCallback(
    async (symbol: string): Promise<{ allowed: boolean; quota: FreeQuotaState }> => {
      if (hasFullAccess) {
        const subState = syncQuotaState(createDefaultQuotaState(true));
        setQuota(subState);
        setLiveResetSeconds(0);
        return { allowed: true, quota: subState };
      }

      const result = await authorizeAndConsumeQuota(symbol, false);
      setQuota(result);
      setLiveResetSeconds(computeLiveResetSeconds(result));
      return { allowed: result.allowed, quota: result };
    },
    [hasFullAccess]
  );

  const markSubscribed = useCallback(() => {
    const subState = syncQuotaState(createDefaultQuotaState(true));
    setQuota(subState);
    setLiveResetSeconds(0);
  }, []);

  const canAnalyzeWithoutModal = useCallback(
    (symbol: string): boolean => {
      if (isSubscribed) return true;
      if (quota.remaining > 0) return true;
      if (quota.symbols.length > 0 && liveResetSeconds <= 0) return true;
      return isSymbolAlreadyUnlocked(quota, symbol);
    },
    [isSubscribed, quota, liveResetSeconds]
  );

  return {
    quota,
    isSubscribed,
    remaining: isSubscribed ? quota.limit : quota.remaining,
    liveResetSeconds,
    isSyncing,
    refreshQuota,
    authorizeSymbolAnalysis,
    markSubscribed,
    canAnalyzeWithoutModal,
  };
}
