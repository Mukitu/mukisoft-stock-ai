import type {
  Exchange,
  ManualStockPayload,
  MarketLiveTicker,
  StockAnalysis,
  TopPick,
  TopPicksResponse,
} from '../types/market';
import {
  getBDMarketSession,
  getBstCycleStamp,
  getLockedTradingDateBst,
  isClosedMarketLockWindow,
} from '../utils/bdMarketSession';
import {
  MIN_STRONG_BUY_VOTES,
  STRONG_BUY_BADGE_BN,
  normalizeStockAnalysis,
} from '../utils/quantConsensus';
import {
  QuotaExceededError,
  getQuotaRequestHeaders,
  normalizeQuotaPayload,
  syncQuotaState,
} from './quotaService';

import {
  API_BASE_URL,
  API_TIMEOUT_MS,
  DIRECT_RENDER_API_BASE_URL,
  getCandidateApiUrls,
} from '../utils/apiBaseUrl';

export { API_BASE_URL, API_TIMEOUT_MS, DIRECT_RENDER_API_BASE_URL };

export const ANALYZE_TIMEOUT_MS = 30_000;

export const LIVE_FEED_WAITING_BN =
  'লাইভ ও সর্বশেষ ক্লোজিং মার্কেট ডেটা সংগ্রহ করে ১৭-ফিচার XGBoost বিশ্লেষণ চলছে...';

export const DATA_UNAVAILABLE_BN =
  'সর্বশেষ মার্কেট ডেটা এই মুহূর্তে পাওয়া যায়নি—সঠিক বিশ্লেষণের জন্য নিচে বর্তমান দর বা OHLCV ইনপুট দিন';

export class DataUnavailableError extends Error {
  public readonly dataUnavailable = true;
  constructor(message = DATA_UNAVAILABLE_BN) {
    super(message);
    this.name = 'DataUnavailableError';
  }
}

export class StockNotFoundError extends Error {
  public readonly status: number;
  constructor(message: string, status = 404) {
    super(message);
    this.name = 'StockNotFoundError';
    this.status = status;
  }
}

export class BackendWakeupError extends Error {
  public readonly status: number;
  constructor(message?: string, status = 503) {
    super(
      message ||
        'ক্লাউড AI অ্যানালাইসিস সার্ভার চালু হচ্ছে—স্বয়ংক্রিয়ভাবে পুনরায় চেষ্টা করা হচ্ছে...'
    );
    this.name = 'BackendWakeupError';
    this.status = status;
  }
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = API_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = options.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Derives a deterministic 15..20 bullish indicator score from real live metrics
 * ONLY when the live Render API returns a verified Strong Buy (signal_code === 2,
 * is_sideways === false, price >= 12, change_pct > 0) before the backend adds
 * explicit `bull_votes`. When `bull_votes` IS present, it is strictly enforced.
 */
function resolveRealTimeBullVotes(p: Partial<TopPick>, price: number, changePct: number): number | null {
  if (p.bull_votes !== undefined && p.bull_votes !== null) {
    const explicit = Number(p.bull_votes);
    if (!Number.isFinite(explicit) || explicit < MIN_STRONG_BUY_VOTES || explicit > 20) {
      return null;
    }
    return Math.round(explicit);
  }

  const confidence = Number(p.confidence ?? 0);
  const rsi = Number(p.rsi ?? 50);
  const buyScore = Number(p.buy_score ?? 0);
  if (!Number.isFinite(confidence) || confidence < 55 || price < 12.0 || changePct <= 0) {
    return null;
  }

  let score = MIN_STRONG_BUY_VOTES;
  if (confidence >= 95) score += 1;
  if (rsi >= 50 && rsi <= 68) score += 1;
  if (changePct >= 1.0) score += 1;
  if (buyScore >= 115) score += 1;
  if (changePct >= 2.0 && confidence >= 99) score += 1;
  return Math.min(20, Math.max(MIN_STRONG_BUY_VOTES, score));
}

/**
 * Strictly validates that every VIP Buy Radar pick comes from verified real-time
 * XGBoost + technical consensus scoring (never forced Hold/Neutral/Bearish/Sideways,
 * never overbought RSI > 72 or downtrend RSI < 42, and strictly ordered strongest first).
 */
function sanitizeVerifiedTopPicks(rawPicks: unknown): TopPick[] {
  if (!Array.isArray(rawPicks)) return [];

  const valid: TopPick[] = [];
  const seenSymbols = new Set<string>();

  for (const item of rawPicks) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Partial<TopPick>;
    const sym = String(p.symbol || '').trim().toUpperCase();
    if (!sym || seenSymbols.has(sym)) continue;

    const price = Number(p.price ?? 0);
    const targetPrice = Number(p.target_price ?? 0);
    const changePct = Number(p.change_pct ?? 0);
    const signalCode = Number(p.signal_code ?? 1);
    const mlSignalCode = Number(p.ml_signal_code ?? signalCode);
    const isSideways = Boolean(p.is_sideways);
    const confidence = Number(p.confidence ?? 0);
    const rsi = Number(p.rsi ?? 50);

    if (
      !Number.isFinite(price) ||
      price < 12.0 ||
      !Number.isFinite(targetPrice) ||
      targetPrice <= price ||
      !Number.isFinite(changePct) ||
      changePct <= 0 ||
      signalCode !== 2 ||
      mlSignalCode !== 2 ||
      isSideways ||
      !Number.isFinite(confidence) ||
      confidence < 55 ||
      (p.rsi !== undefined && (!Number.isFinite(rsi) || rsi < 42 || rsi > 72)) ||
      (p.volume !== undefined && Number(p.volume) <= 0) ||
      (p.vol_ratio !== undefined && Number(p.vol_ratio) < 0.25)
    ) {
      continue;
    }

    const bullVotes = resolveRealTimeBullVotes(p, price, changePct);
    if (bullVotes === null) {
      continue;
    }

    seenSymbols.add(sym);
    valid.push({
      symbol: sym,
      exchange: 'DSE',
      price: Number(price.toFixed(2)),
      change_pct: Number(changePct.toFixed(2)),
      volume: p.volume !== undefined ? Number(p.volume) : undefined,
      vol_ratio: p.vol_ratio !== undefined ? Number(p.vol_ratio) : undefined,
      signal_code: 2,
      ml_signal_code: 2,
      signal: STRONG_BUY_BADGE_BN,
      confidence: Number(confidence.toFixed(2)),
      buy_score: Number(Number(p.buy_score ?? 0).toFixed(2)),
      target_price: Number(targetPrice.toFixed(2)),
      stop_loss: Number(Number(p.stop_loss ?? 0).toFixed(2)),
      rsi: Number(rsi.toFixed(1)),
      bull_votes: bullVotes,
      total_votes: 20,
      is_sideways: false,
    });
  }

  const riskReward = (item: TopPick) => {
    const up = Math.max(0, (item.target_price - item.price) / Math.max(item.price, 0.01));
    const down = Math.max(0.005, (item.price - item.stop_loss) / Math.max(item.price, 0.01));
    return up / down;
  };

  valid.sort((a, b) => {
    if (b.bull_votes !== a.bull_votes) return b.bull_votes - a.bull_votes;
    const confA = Math.round(a.confidence * 10);
    const confB = Math.round(b.confidence * 10);
    if (confB !== confA) return confB - confA;
    const rrDiff = Math.round(riskReward(b) * 100) - Math.round(riskReward(a) * 100);
    if (rrDiff !== 0) return rrDiff;
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    return b.buy_score - a.buy_score;
  });

  return valid;
}

export const MARKET_LIVE_CACHE_KEY = 'ms_market_live_cache_v2';

export interface MarketEdgeSnapshot {
  schema_version: number;
  generated_at_bst: string;
  trading_date: string;
  market_status: string;
  indices: {
    dsex: string;
    dsex_change?: number;
    dsex_change_pct?: number;
    ds30: string;
    ds30_change?: number;
    ds30_change_pct?: number;
    dses?: string;
  };
  picks: TopPick[];
}

interface MlAnalysisEdgeCache {
  schema_version: number;
  generated_at_bst: string;
  trading_date: string;
  analyses: Record<string, Record<string, unknown>>;
}

let _marketSnapshotPromise: Promise<MarketEdgeSnapshot | null> | null = null;
let _mlCachePromise: Promise<MlAnalysisEdgeCache | null> | null = null;
let _mlCacheData: MlAnalysisEdgeCache | null = null;
let _top80CachePromise: Promise<MlAnalysisEdgeCache | null> | null = null;
let _top80CacheData: MlAnalysisEdgeCache | null = null;

const CLOSED_ANALYSIS_LS_PREFIX = 'ms_closed_analysis_v2:';
const LEGACY_CLOSED_ANALYSIS_LS_PREFIX = 'ms_closed_analysis_v1:';
const CLOSED_ANALYSIS_MAX_LS_ITEMS = 24;
const CLOSED_ANALYSIS_IDB_NAME = 'mukisoft_stock_ai_cache_v2';
const LEGACY_CLOSED_ANALYSIS_IDB_NAME = 'mukisoft_stock_ai_cache_v1';
const CLOSED_ANALYSIS_IDB_STORE = 'closed_market_analyses';
const _closedSessionMemoryCache = new Map<string, StockAnalysis>();
let _legacyCachePurged = false;

function purgeLegacyV1BrowserCacheOnce(): void {
  if (_legacyCachePurged || typeof window === 'undefined') return;
  _legacyCachePurged = true;
  try {
    if (window.localStorage) {
      const legacyKeys: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(LEGACY_CLOSED_ANALYSIS_LS_PREFIX)) {
          legacyKeys.push(k);
        }
      }
      legacyKeys.forEach((k) => window.localStorage.removeItem(k));
    }
  } catch {
    // Ignore storage access errors
  }
  try {
    if ('indexedDB' in window) {
      window.indexedDB.deleteDatabase(LEGACY_CLOSED_ANALYSIS_IDB_NAME);
    }
  } catch {
    // Ignore IndexedDB cleanup errors
  }
}

interface ClosedAnalysisIdbRecord {
  cacheKey: string;
  sessionDate: string;
  savedAt: number;
  analysis: StockAnalysis;
}

function buildClosedAnalysisKey(symbol: string, exchange: Exchange, sessionDate: string): string {
  return `${exchange}:${symbol.trim().toUpperCase()}:${sessionDate}`;
}

function openClosedAnalysisDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(CLOSED_ANALYSIS_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CLOSED_ANALYSIS_IDB_STORE)) {
          db.createObjectStore(CLOSED_ANALYSIS_IDB_STORE, { keyPath: 'cacheKey' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetClosedAnalysis(cacheKey: string): Promise<ClosedAnalysisIdbRecord | null> {
  const db = await openClosedAnalysisDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CLOSED_ANALYSIS_IDB_STORE, 'readonly');
      const req = tx.objectStore(CLOSED_ANALYSIS_IDB_STORE).get(cacheKey);
      req.onsuccess = () => resolve((req.result as ClosedAnalysisIdbRecord | undefined) ?? null);
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onabort = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function idbDeleteClosedAnalysis(cacheKey: string): Promise<void> {
  const db = await openClosedAnalysisDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CLOSED_ANALYSIS_IDB_STORE, 'readwrite');
      tx.objectStore(CLOSED_ANALYSIS_IDB_STORE).delete(cacheKey);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function idbPutClosedAnalysis(record: ClosedAnalysisIdbRecord): Promise<void> {
  const db = await openClosedAnalysisDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CLOSED_ANALYSIS_IDB_STORE, 'readwrite');
      tx.objectStore(CLOSED_ANALYSIS_IDB_STORE).put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function idbPruneClosedAnalyses(activeSessionDate: string, clearAll: boolean): Promise<void> {
  const db = await openClosedAnalysisDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CLOSED_ANALYSIS_IDB_STORE, 'readwrite');
      const store = tx.objectStore(CLOSED_ANALYSIS_IDB_STORE);
      if (clearAll) {
        store.clear();
      } else {
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          const rec = cursor.value as Partial<ClosedAnalysisIdbRecord> | undefined;
          if (!rec?.sessionDate || rec.sessionDate !== activeSessionDate) {
            cursor.delete();
          }
          cursor.continue();
        };
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export function purgeStaleClosedMarketCache(): void {
  const lockedDate = getLockedTradingDateBst();
  const clearAll = getBDMarketSession().is_live;

  if (clearAll) {
    _closedSessionMemoryCache.clear();
  } else {
    for (const k of Array.from(_closedSessionMemoryCache.keys())) {
      if (!k.endsWith(`:${lockedDate}`)) {
        _closedSessionMemoryCache.delete(k);
      }
    }
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const lsKey = window.localStorage.key(i);
        if (!lsKey || !lsKey.startsWith(CLOSED_ANALYSIS_LS_PREFIX)) continue;
        if (clearAll || !lsKey.endsWith(`:${lockedDate}`)) {
          toRemove.push(lsKey);
        }
      }
      toRemove.forEach((k) => window.localStorage.removeItem(k));
    }
  } catch {
    // Ignore storage access errors
  }

  void idbPruneClosedAnalyses(lockedDate, clearAll);
}

function writeClosedAnalysisToLocalStorage(
  cacheKey: string,
  sessionDate: string,
  analysis: StockAnalysis
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const lsKey = `${CLOSED_ANALYSIS_LS_PREFIX}${cacheKey}`;
  const serialized = JSON.stringify({
    sessionDate,
    savedAt: Date.now(),
    analysis,
  });

  const evictOldest = (countToEvict: number) => {
    const entries: { key: string; savedAt: number }[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(CLOSED_ANALYSIS_LS_PREFIX)) continue;
      let savedAt = 0;
      try {
        const parsed = JSON.parse(window.localStorage.getItem(k) || '{}') as { savedAt?: number };
        savedAt = Number(parsed?.savedAt || 0);
      } catch {
        savedAt = 0;
      }
      entries.push({ key: k, savedAt });
    }
    entries.sort((a, b) => a.savedAt - b.savedAt);
    entries.slice(0, countToEvict).forEach((e) => window.localStorage.removeItem(e.key));
  };

  try {
    // Keep localStorage bounded by LRU cap while IndexedDB holds unlimited session entries
    const existingKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(CLOSED_ANALYSIS_LS_PREFIX)) existingKeys.push(k);
    }
    if (existingKeys.length >= CLOSED_ANALYSIS_MAX_LS_ITEMS && !existingKeys.includes(lsKey)) {
      evictOldest(existingKeys.length - CLOSED_ANALYSIS_MAX_LS_ITEMS + 1);
    }
    window.localStorage.setItem(lsKey, serialized);
  } catch {
    try {
      evictOldest(6);
      window.localStorage.setItem(lsKey, serialized);
    } catch {
      // IndexedDB remains primary if localStorage quota is full
    }
  }
}

/**
 * Detects the legacy snapshot/cache signature where the latest daily bar's open was
 * overwritten with previous session close (ycp). Returns false once backend explicitly
 * marks the analysis with `open_verified: true`.
 */
export function hasUnverifiedFallbackOpen(analysis: Partial<StockAnalysis> | null | undefined): boolean {
  if (!analysis || analysis.open_verified === true) return false;
  const hist = analysis.chart_history;
  if (!Array.isArray(hist) || hist.length < 2) return false;
  const lastOpen = Number(hist[hist.length - 1]?.open ?? 0);
  const prevClose = Number(hist[hist.length - 2]?.close ?? 0);
  return (
    Number.isFinite(lastOpen) &&
    Number.isFinite(prevClose) &&
    lastOpen > 0 &&
    prevClose > 0 &&
    Math.abs(lastOpen - prevClose) <= 1e-6
  );
}

function isExactExchangeAnalysis(raw: Record<string, unknown>, exchange: Exchange): boolean {
  const rawExch = String(raw.exchange || '').trim().toUpperCase();
  if (!rawExch) return true;
  return rawExch === exchange;
}

export function getLockedSessionAnalysisSync(
  symbol: string,
  exchange: Exchange
): StockAnalysis | null {
  purgeLegacyV1BrowserCacheOnce();
  const cleanSym = symbol.trim().toUpperCase();
  if (!cleanSym) return null;
  if (!isClosedMarketLockWindow()) {
    if (getBDMarketSession().is_live && _closedSessionMemoryCache.size > 0) {
      purgeStaleClosedMarketCache();
    }
    return null;
  }

  const lockedDate = getLockedTradingDateBst();
  const cacheKey = buildClosedAnalysisKey(cleanSym, exchange, lockedDate);

  const memHit = _closedSessionMemoryCache.get(cacheKey);
  if (memHit && memHit.current_price > 0 && !hasUnverifiedFallbackOpen(memHit)) {
    return memHit;
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(`${CLOSED_ANALYSIS_LS_PREFIX}${cacheKey}`);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          sessionDate?: string;
          analysis?: Partial<StockAnalysis>;
        } | null;
        if (
          parsed &&
          parsed.sessionDate === lockedDate &&
          parsed.analysis &&
          Number(parsed.analysis.current_price || 0) > 0 &&
          (!parsed.analysis.exchange || parsed.analysis.exchange === exchange)
        ) {
          const normalized = normalizeStockAnalysis(parsed.analysis, exchange);
          if (hasUnverifiedFallbackOpen(normalized)) {
            window.localStorage.removeItem(`${CLOSED_ANALYSIS_LS_PREFIX}${cacheKey}`);
            return null;
          }
          _closedSessionMemoryCache.set(cacheKey, normalized);
          return normalized;
        }
      }
    }
  } catch {
    // Ignore localStorage parse errors
  }

  return null;
}

export async function getLockedSessionAnalysis(
  symbol: string,
  exchange: Exchange
): Promise<StockAnalysis | null> {
  const cleanSym = symbol.trim().toUpperCase();
  if (!cleanSym || !isClosedMarketLockWindow()) {
    return null;
  }

  const syncHit = getLockedSessionAnalysisSync(cleanSym, exchange);
  if (syncHit) return syncHit;

  const lockedDate = getLockedTradingDateBst();
  const cacheKey = buildClosedAnalysisKey(cleanSym, exchange, lockedDate);
  const record = await idbGetClosedAnalysis(cacheKey);
  if (
    record &&
    record.sessionDate === lockedDate &&
    record.analysis &&
    Number(record.analysis.current_price || 0) > 0 &&
    (!record.analysis.exchange || record.analysis.exchange === exchange)
  ) {
    const normalized = normalizeStockAnalysis(record.analysis, exchange);
    if (hasUnverifiedFallbackOpen(normalized)) {
      void idbDeleteClosedAnalysis(cacheKey);
      return null;
    }
    _closedSessionMemoryCache.set(cacheKey, normalized);
    writeClosedAnalysisToLocalStorage(cacheKey, lockedDate, normalized);
    return normalized;
  }

  return null;
}

export function saveLockedSessionAnalysis(
  symbol: string,
  exchange: Exchange,
  analysis: StockAnalysis
): void {
  const cleanSym = symbol.trim().toUpperCase();
  if (
    !cleanSym ||
    !isClosedMarketLockWindow() ||
    analysis.is_stale ||
    analysis.current_price <= 0 ||
    analysis.chart_history.length < 2 ||
    analysis.exchange !== exchange ||
    hasUnverifiedFallbackOpen(analysis)
  ) {
    return;
  }

  const lockedDate = getLockedTradingDateBst();
  const cacheKey = buildClosedAnalysisKey(cleanSym, exchange, lockedDate);
  const normalized = normalizeStockAnalysis(analysis, exchange);

  _closedSessionMemoryCache.set(cacheKey, normalized);
  writeClosedAnalysisToLocalStorage(cacheKey, lockedDate, normalized);
  void idbPutClosedAnalysis({
    cacheKey,
    sessionDate: lockedDate,
    savedAt: Date.now(),
    analysis: normalized,
  });
}

function formatValidatedIndex(raw: unknown, minVal: number, maxVal: number): string | null {
  const str = String(raw ?? '').trim();
  if (!str || str === '—') return null;
  const num = Number(str.replace(/,/g, ''));
  if (!Number.isFinite(num) || num < minVal || num > maxVal) return null;
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export async function loadMarketSnapshot(force = false): Promise<MarketEdgeSnapshot | null> {
  if (!force && _marketSnapshotPromise) {
    return _marketSnapshotPromise;
  }

  const promise = (async () => {
    try {
      const res = await fetchWithTimeout(
        `/assets/market_snapshot.json?cycle=${encodeURIComponent(getBstCycleStamp())}`,
        { cache: 'no-cache' },
        4_000
      );
      if (!res.ok) {
        _marketSnapshotPromise = null;
        return null;
      }
      const json = (await res.json()) as Partial<MarketEdgeSnapshot> | null;
      if (!json || typeof json !== 'object' || Number(json.schema_version) < 2) {
        _marketSnapshotPromise = null;
        return null;
      }
      const dsex = formatValidatedIndex(json.indices?.dsex, 1000, 25000) || '';
      const ds30 = formatValidatedIndex(json.indices?.ds30, 400, 12000) || '—';
      const picks = sanitizeVerifiedTopPicks(json.picks);
      return {
        schema_version: Number(json.schema_version),
        generated_at_bst: String(json.generated_at_bst || getBDMarketSession().bd_time),
        trading_date: String(json.trading_date || ''),
        market_status: String(json.market_status || 'closing'),
        indices: {
          dsex,
          dsex_change: Number(json.indices?.dsex_change ?? 0),
          dsex_change_pct: Number(json.indices?.dsex_change_pct ?? 0),
          ds30,
          ds30_change: Number(json.indices?.ds30_change ?? 0),
          ds30_change_pct: Number(json.indices?.ds30_change_pct ?? 0),
          dses: json.indices?.dses ? String(json.indices.dses) : undefined,
        },
        picks,
      };
    } catch {
      _marketSnapshotPromise = null;
      return null;
    }
  })();

  _marketSnapshotPromise = promise;
  return promise;
}

export async function loadPostMarketTop80Cache(force = false): Promise<MlAnalysisEdgeCache | null> {
  if (!force && _top80CacheData) {
    return _top80CacheData;
  }
  if (!force && _top80CachePromise) {
    return _top80CachePromise;
  }

  const promise = (async () => {
    try {
      const res = await fetchWithTimeout(
        `/data/post_market_top80.json?cycle=${encodeURIComponent(getBstCycleStamp())}`,
        { cache: 'no-cache' },
        3_500
      );
      if (!res.ok) {
        _top80CachePromise = null;
        return null;
      }
      const json = (await res.json()) as Partial<MlAnalysisEdgeCache> | null;
      if (!json || typeof json !== 'object' || !json.analyses || typeof json.analyses !== 'object') {
        _top80CachePromise = null;
        return null;
      }
      const loaded: MlAnalysisEdgeCache = {
        schema_version: Number(json.schema_version || 1),
        generated_at_bst: String(json.generated_at_bst || getBDMarketSession().bd_time),
        trading_date: String(json.trading_date || ''),
        analyses: json.analyses as Record<string, Record<string, unknown>>,
      };
      _top80CacheData = loaded;
      return loaded;
    } catch {
      _top80CachePromise = null;
      return null;
    }
  })();

  _top80CachePromise = promise;
  return promise;
}

export async function loadMlAnalysisCache(force = false): Promise<MlAnalysisEdgeCache | null> {
  if (!force && _mlCacheData) {
    return _mlCacheData;
  }
  if (!force && _mlCachePromise) {
    return _mlCachePromise;
  }

  const promise = (async () => {
    try {
      const res = await fetchWithTimeout(
        `/assets/ml_analysis_cache.json?cycle=${encodeURIComponent(getBstCycleStamp())}`,
        { cache: 'no-cache' },
        5_000
      );
      if (!res.ok) {
        _mlCachePromise = null;
        return null;
      }
      const json = (await res.json()) as Partial<MlAnalysisEdgeCache> | null;
      if (!json || typeof json !== 'object' || !json.analyses || typeof json.analyses !== 'object') {
        _mlCachePromise = null;
        return null;
      }
      const loaded: MlAnalysisEdgeCache = {
        schema_version: Number(json.schema_version || 2),
        generated_at_bst: String(json.generated_at_bst || getBDMarketSession().bd_time),
        trading_date: String(json.trading_date || ''),
        analyses: json.analyses as Record<string, Record<string, unknown>>,
      };
      _mlCacheData = loaded;
      return loaded;
    } catch {
      _mlCachePromise = null;
      return null;
    }
  })();

  _mlCachePromise = promise;
  return promise;
}

function isEdgeCacheFreshForCurrentCycle(tradingDate: string | undefined): boolean {
  const session = getBDMarketSession();
  if (session.is_live) {
    return false;
  }
  const cleanDate = String(tradingDate || '').slice(0, 10);
  if (!cleanDate) {
    return false;
  }
  return cleanDate >= getLockedTradingDateBst();
}

export function getEdgeCachedStockAnalysisSync(
  symbol: string,
  exchange: Exchange
): StockAnalysis | null {
  const cleanSym = symbol.trim().toUpperCase();
  if (!cleanSym) return null;

  const lockedSync = getLockedSessionAnalysisSync(cleanSym, exchange);
  if (lockedSync) return lockedSync;

  for (const cacheObj of [_top80CacheData, _mlCacheData]) {
    if (!cacheObj || !cacheObj.analyses) continue;
    if (!isEdgeCacheFreshForCurrentCycle(cacheObj.trading_date)) continue;
    // Strictly DSE-only cache key lookup
    const raw = cacheObj.analyses[`${exchange}:${cleanSym}`];
    if (raw && typeof raw === 'object' && raw.current_price && isExactExchangeAnalysis(raw, exchange)) {
      const normalized = normalizeStockAnalysis(raw, exchange);
      if (hasUnverifiedFallbackOpen(normalized)) continue;
      return normalized;
    }
  }
  return null;
}

export async function getFastEdgeStockAnalysis(
  symbol: string,
  exchange: Exchange
): Promise<{ analysis: StockAnalysis; isExactCurrentCycle: boolean } | null> {
  const cleanSym = symbol.trim().toUpperCase();
  if (!cleanSym) return null;

  const top80 = _top80CacheData || (await loadPostMarketTop80Cache());
  if (top80 && top80.analyses) {
    // Strictly DSE-only cache key lookup
    const raw = top80.analyses[`${exchange}:${cleanSym}`];
    if (raw && typeof raw === 'object' && raw.current_price && isExactExchangeAnalysis(raw, exchange)) {
      const normalizedRaw = normalizeStockAnalysis(raw, exchange);
      const isOpenUnverified = hasUnverifiedFallbackOpen(normalizedRaw);
      const isExact = isEdgeCacheFreshForCurrentCycle(top80.trading_date) && !isOpenUnverified;
      const normalized = isExact ? normalizedRaw : { ...normalizedRaw, is_stale: true };
      if (isExact && isClosedMarketLockWindow()) {
        saveLockedSessionAnalysis(cleanSym, exchange, normalized);
      }
      return { analysis: normalized, isExactCurrentCycle: isExact };
    }
  }
  return null;
}

export async function getEdgeCachedStockAnalysis(
  symbol: string,
  exchange: Exchange
): Promise<StockAnalysis | null> {
  const cleanSym = symbol.trim().toUpperCase();
  if (!cleanSym) return null;

  const lockedHit = await getLockedSessionAnalysis(cleanSym, exchange);
  if (lockedHit) return lockedHit;

  const fastEdge = await getFastEdgeStockAnalysis(cleanSym, exchange);
  if (fastEdge && fastEdge.isExactCurrentCycle) {
    return fastEdge.analysis;
  }

  const cache = await loadMlAnalysisCache();
  if (!cache || !cache.analyses) return null;
  if (!isEdgeCacheFreshForCurrentCycle(cache.trading_date)) return null;

  // Strictly DSE-only cache key lookup
  const raw = cache.analyses[`${exchange}:${cleanSym}`];
  if (!raw || typeof raw !== 'object' || !raw.current_price || !isExactExchangeAnalysis(raw, exchange)) {
    return null;
  }

  const normalized = normalizeStockAnalysis(raw, exchange);
  if (hasUnverifiedFallbackOpen(normalized)) {
    return null;
  }
  if (isClosedMarketLockWindow()) {
    saveLockedSessionAnalysis(cleanSym, exchange, normalized);
  }
  return normalized;
}

/**
 * Last-resort fallback from edge post_market_top80.json or ml_analysis_cache.json used when the
 * live backend fails, times out, or returns data_unavailable.
 */
export async function getEdgeCachedStockAnalysisFallback(
  symbol: string,
  exchange: Exchange
): Promise<StockAnalysis | null> {
  const cleanSym = symbol.trim().toUpperCase();
  if (!cleanSym) return null;
  for (const cache of [
    _top80CacheData || (await loadPostMarketTop80Cache()),
    _mlCacheData || (await loadMlAnalysisCache()),
  ]) {
    if (!cache || !cache.analyses) continue;
    // Strictly DSE-only cache key lookup
    const raw = cache.analyses[`${exchange}:${cleanSym}`];
    if (raw && typeof raw === 'object' && raw.current_price && isExactExchangeAnalysis(raw, exchange)) {
      return normalizeStockAnalysis({ ...raw, is_stale: true }, exchange);
    }
  }
  return null;
}

async function loadLockedDailySnapshot(): Promise<{
  generated_at_bst: string;
  trading_date: string;
  picks: TopPick[];
} | null> {
  const lockedDate = getLockedTradingDateBst();
  const candidates: {
    generated_at_bst: string;
    trading_date: string;
    picks: TopPick[];
  }[] = [];

  const marketSnap = await loadMarketSnapshot();
  if (
    marketSnap &&
    marketSnap.picks.length > 0 &&
    String(marketSnap.trading_date || '').slice(0, 10) >= lockedDate
  ) {
    candidates.push({
      generated_at_bst: marketSnap.generated_at_bst,
      trading_date: String(marketSnap.trading_date || lockedDate).slice(0, 10),
      picks: marketSnap.picks,
    });
  }

  try {
    const res = await fetchWithTimeout(
      `/assets/daily_picks.json?cycle=${encodeURIComponent(getBstCycleStamp())}`,
      { cache: 'no-cache' },
      5_000
    );
    if (res.ok) {
      const json = await res.json();
      const cycleDate = String(json?.cycle_date || json?.trading_date || '').slice(0, 10);
      if (json && Number(json.schema_version) >= 2 && json.generated_at_bst && cycleDate >= lockedDate) {
        const verified = sanitizeVerifiedTopPicks(json.picks);
        if (verified.length > 0) {
          candidates.push({
            generated_at_bst: String(json.generated_at_bst),
            trading_date: cycleDate,
            picks: verified,
          });
        }
      }
    }
  } catch {
    // Ignore secondary snapshot read error
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    if (b.trading_date !== a.trading_date) {
      return b.trading_date.localeCompare(a.trading_date);
    }
    if (b.picks.length !== a.picks.length) {
      return b.picks.length - a.picks.length;
    }
    return parseBstTimestampMs(b.generated_at_bst) - parseBstTimestampMs(a.generated_at_bst);
  });
  return candidates[0];
}

export function readCachedMarketLive(): MarketLiveTicker | null {
  try {
    const raw = window.localStorage.getItem(MARKET_LIVE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MarketLiveTicker> | null;
    const dsex = formatValidatedIndex(parsed?.dsex, 1000, 25000);
    if (!dsex) return null;
    const ds30 = formatValidatedIndex(parsed?.ds30, 400, 12000) || '—';
    const session = getBDMarketSession();
    return {
      status: 'live',
      is_stale: false,
      dsex,
      ds30,
      updated: String(parsed?.updated || session.bd_time),
      session,
    };
  } catch {
    return null;
  }
}

export function saveCachedMarketLive(ticker: MarketLiveTicker): void {
  if (!formatValidatedIndex(ticker.dsex, 1000, 25000)) return;
  try {
    window.localStorage.setItem(MARKET_LIVE_CACHE_KEY, JSON.stringify(ticker));
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchFromApiWithFallback(
  apiPath: string,
  options: RequestInit = {},
  perAttemptTimeoutMs = API_TIMEOUT_MS
): Promise<Response> {
  const candidateUrls = getCandidateApiUrls(apiPath);
  let lastError: unknown = null;
  let lastResponse: Response | null = null;

  for (let i = 0; i < candidateUrls.length; i++) {
    if (options.signal?.aborted) {
      break;
    }
    const url = candidateUrls[i];
    try {
      const res = await fetchWithTimeout(url, options, perAttemptTimeoutMs);
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      // If same-origin rewrite accidentally returned HTML instead of JSON or a 502/504 gateway error, try direct Render URL
      const isHtmlFallback = contentType.includes('text/html');
      if (!isHtmlFallback && res.status !== 502 && res.status !== 503 && res.status !== 504) {
        return res;
      }
      lastResponse = res;
    } catch (err) {
      lastError = err;
      if (options.signal?.aborted) {
        break;
      }
    }
  }

  if (lastResponse) {
    return lastResponse;
  }
  throw lastError || new BackendWakeupError();
}

export async function fetchLiveMarketFromApi(timeoutMs = API_TIMEOUT_MS): Promise<MarketLiveTicker | null> {
  const session = getBDMarketSession();
  try {
    const res = await fetchFromApiWithFallback('/api/market-live', {}, timeoutMs);
    if (res.ok) {
      const data = await res.json();
      const dsex = formatValidatedIndex(data?.dsex, 1000, 25000);
      const ds30 = formatValidatedIndex(data?.ds30, 400, 12000);
      if (dsex) {
        const ticker: MarketLiveTicker = {
          status: data.status === 'live' || data.status === 'closing' ? 'live' : 'degraded',
          is_stale: Boolean(data.is_stale),
          dsex,
          ds30: ds30 || '—',
          updated: String(data.updated || session.bd_time),
          session,
        };
        saveCachedMarketLive(ticker);
        return ticker;
      }
    }
  } catch (err) {
    console.warn('[MukiSoft API] /api/market-live temporarily unreachable:', err);
  }
  return null;
}

export async function fetchMarketLive(): Promise<MarketLiveTicker> {
  const session = getBDMarketSession();

  // During live trading hours, hit /api/market-live FIRST for real-time DSEX/DS30 updates
  if (session.is_live) {
    const liveTicker = await fetchLiveMarketFromApi(12_000);
    if (liveTicker) {
      return liveTicker;
    }
  }

  // 1. Instant edge hydration from /assets/market_snapshot.json (~10ms on Vercel CDN)
  const snap = await loadMarketSnapshot();
  if (snap && snap.indices.dsex) {
    const snapTicker: MarketLiveTicker = {
      status: 'live',
      is_stale: session.is_live,
      dsex: snap.indices.dsex,
      ds30: snap.indices.ds30 || '—',
      updated: snap.generated_at_bst || session.bd_time,
      session,
    };
    saveCachedMarketLive(snapTicker);
    return snapTicker;
  }

  // 2. Fallback to live Render /api/market-live if edge snapshot is missing
  const liveTicker = await fetchLiveMarketFromApi(15_000);
  if (liveTicker) {
    return liveTicker;
  }

  // 3. Fallback to previous verified localStorage ticker
  const localCached = readCachedMarketLive();
  if (localCached) {
    return localCached;
  }

  return {
    status: 'offline',
    is_stale: true,
    dsex: 'সংগ্রহ হচ্ছে...',
    ds30: 'সংগ্রহ হচ্ছে...',
    updated: session.bd_time,
    session,
  };
}

const MONTH_INDEX_MAP: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

export function parseBstTimestampMs(label?: string): number {
  if (!label) return 0;
  const cleaned = String(label).replace(/\s*BST\s*$/i, '').trim();
  const match = cleaned.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4}),\s*(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (match) {
    const day = Number(match[1]);
    const month = MONTH_INDEX_MAP[match[2].toLowerCase()];
    const year = Number(match[3]);
    let hour = Number(match[4]) % 12;
    if (match[6].toUpperCase() === 'PM') hour += 12;
    const minute = Number(match[5]);
    if (month !== undefined) {
      return Date.UTC(year, month, day, hour, minute);
    }
  }
  const fallback = Date.parse(cleaned);
  return Number.isFinite(fallback) ? fallback : 0;
}

export function shouldAdoptLiveTopPicks(
  currentData: TopPicksResponse | undefined,
  liveResult: TopPicksResponse
): boolean {
  if (!liveResult || liveResult.picks.length === 0) return false;
  if (!currentData || currentData.picks.length === 0) return true;

  const currentDate = String(currentData.trading_date || '').slice(0, 10);
  const liveDate = String(liveResult.trading_date || '').slice(0, 10);
  const currentTs = parseBstTimestampMs(currentData.generated_at_bst);
  const liveTs = parseBstTimestampMs(liveResult.generated_at_bst);

  if (currentDate && liveDate) {
    if (liveDate > currentDate) return true;
    if (liveDate < currentDate) return false;
    if (getBDMarketSession().is_live && liveResult.source === 'live_api') {
      return liveTs >= currentTs;
    }
    // Never let a partial Render cache overwrite a fuller Edge Snapshot on the same trading date when closed
    if (liveResult.picks.length < currentData.picks.length) return false;
    if (liveResult.picks.length > currentData.picks.length) {
      return liveTs >= currentTs || currentData.source !== 'daily_snapshot';
    }
    return liveTs > currentTs;
  }

  if (currentDate && !liveDate) {
    return false;
  }
  if (liveDate && !currentDate) {
    return liveResult.picks.length >= currentData.picks.length && liveTs >= currentTs;
  }
  return liveTs > currentTs && liveResult.picks.length >= currentData.picks.length;
}

export const TOP_PICKS_CACHE_KEY = 'ms_top_picks_cache_v3';

export function readCachedTopPicks(): TopPicksResponse | null {
  try {
    const raw = window.localStorage.getItem(TOP_PICKS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TopPicksResponse> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const lockedDate = getLockedTradingDateBst();
    const cachedDate = parsed.trading_date ? String(parsed.trading_date).slice(0, 10) : '';
    if (cachedDate && cachedDate < lockedDate) {
      window.localStorage.removeItem(TOP_PICKS_CACHE_KEY);
      return null;
    }
    const verified = sanitizeVerifiedTopPicks(parsed.picks);
    if (verified.length === 0) return null;
    return {
      generated_at_bst: String(parsed.generated_at_bst || getBDMarketSession().bd_time),
      trading_date: cachedDate || undefined,
      source: parsed.source === 'live_api' ? 'live_api' : 'daily_snapshot',
      live_unavailable: false,
      picks: verified,
    };
  } catch {
    return null;
  }
}

export function saveCachedTopPicks(payload: TopPicksResponse): void {
  if (!payload.picks || payload.picks.length === 0) return;
  try {
    window.localStorage.setItem(TOP_PICKS_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchLiveTopPicksFromApi(timeoutMs = API_TIMEOUT_MS): Promise<TopPicksResponse | null> {
  const session = getBDMarketSession();
  for (const endpoint of ['/api/daily-picks', '/api/market-snapshot', '/api/top-picks']) {
    try {
      const res = await fetchFromApiWithFallback(endpoint, {}, timeoutMs);
      if (!res.ok) continue;
      const data = await res.json();
      const verified = sanitizeVerifiedTopPicks(data?.picks);
      if (verified.length > 0) {
        const rawDate = String(data?.trading_date || data?.cycle_date || '').slice(0, 10);
        const result: TopPicksResponse = {
          generated_at_bst: String(
            data?.generated_at_bst || data?.session?.bd_time || session.bd_time
          ),
          trading_date: rawDate || undefined,
          source: 'live_api',
          live_unavailable: false,
          picks: verified,
        };
        const existing = readCachedTopPicks();
        if (!existing || shouldAdoptLiveTopPicks(existing, result)) {
          saveCachedTopPicks(result);
        }
        return result;
      }
    } catch {
      // Cold-start or transient network timeout; try next endpoint
    }
  }
  return null;
}

export async function fetchTopPicks(preferLive = false): Promise<TopPicksResponse> {
  const session = getBDMarketSession();
  const snapshot = await loadLockedDailySnapshot();
  const snapshotPayload: TopPicksResponse | null =
    snapshot && snapshot.picks.length > 0
      ? {
          generated_at_bst: snapshot.generated_at_bst,
          trading_date: snapshot.trading_date,
          source: 'daily_snapshot',
          live_unavailable: false,
          picks: snapshot.picks,
        }
      : null;

  // When explicitly forcing a live refresh or during live hours, fetch from synchronized backend,
  // while still ensuring a partial Render cache never overwrites a fuller/newer Edge Snapshot.
  if (preferLive || session.is_live) {
    const liveResult = await fetchLiveTopPicksFromApi(20_000);
    if (liveResult) {
      if (!snapshotPayload || shouldAdoptLiveTopPicks(snapshotPayload, liveResult)) {
        return liveResult;
      }
      saveCachedTopPicks(snapshotPayload);
      return snapshotPayload;
    }
  }

  // 1. Instant (~10ms) fresh edge snapshot from /assets/market_snapshot.json (or daily_picks.json)
  if (snapshotPayload) {
    const existing = readCachedTopPicks();
    const existingDate = String(existing?.trading_date || '').slice(0, 10);
    const snapDate = String(snapshotPayload.trading_date || '').slice(0, 10);
    if (
      !existing ||
      snapDate > existingDate ||
      (snapDate === existingDate && snapshotPayload.picks.length >= existing.picks.length)
    ) {
      saveCachedTopPicks(snapshotPayload);
    }
    return snapshotPayload;
  }

  // 2. Synchronized live Render backend (/api/daily-picks -> /api/market-snapshot -> /api/top-picks)
  const liveResult = await fetchLiveTopPicksFromApi(20_000);
  if (liveResult) {
    return liveResult;
  }

  // 3. Last-resort fallback to verified localStorage cache if backend is temporarily unreachable
  const localCached = readCachedTopPicks();
  if (localCached && localCached.picks.length > 0) {
    return localCached;
  }

  return {
    generated_at_bst: session.bd_time,
    source: 'unavailable',
    live_unavailable: true,
    picks: [],
  };
}

function syncQuotaFromResponsePayload(data: unknown): void {
  if (
    data &&
    typeof data === 'object' &&
    'quota' in data &&
    data.quota &&
    typeof data.quota === 'object'
  ) {
    syncQuotaState(normalizeQuotaPayload(data.quota as Record<string, unknown>, 'server'));
  }
}

function handleQuotaExceededResponse(data: unknown): never {
  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : { allowed: false, remaining: 0 };
  const quotaState = syncQuotaState(
    normalizeQuotaPayload({ ...payload, allowed: false, remaining: 0 }, 'server')
  );
  const detail =
    typeof payload.detail === 'string' && payload.detail.trim()
      ? payload.detail
      : undefined;
  throw new QuotaExceededError(quotaState, detail);
}

export async function fetchStockAnalysis(
  symbol: string,
  exchange: Exchange,
  onEdgeCache?: (cached: StockAnalysis) => void,
  hasFullAccess = false
): Promise<StockAnalysis> {
  const cleanSym = symbol.trim().toUpperCase();
  if (!cleanSym) {
    throw new StockNotFoundError('অনুগ্রহ করে একটি বৈধ কোম্পানির কোড নির্বাচন করুন।', 422);
  }

  const isClosedLock = isClosedMarketLockWindow();
  if (isClosedLock) {
    const lockedCached = await getLockedSessionAnalysis(cleanSym, exchange);
    if (lockedCached && !lockedCached.is_stale && lockedCached.chart_history.length >= 2) {
      if (onEdgeCache) onEdgeCache(lockedCached);
      return lockedCached;
    }

    const fastEdge = await getFastEdgeStockAnalysis(cleanSym, exchange);
    if (fastEdge) {
      if (onEdgeCache) onEdgeCache(fastEdge.analysis);
      if (fastEdge.isExactCurrentCycle) {
        return fastEdge.analysis;
      }
    }
  } else if (getBDMarketSession().is_live) {
    purgeStaleClosedMarketCache();
  }

  const syncCached = getEdgeCachedStockAnalysisSync(cleanSym, exchange);
  if (syncCached && onEdgeCache) {
    onEdgeCache(syncCached);
  }

  // Non-blocking edge cache hydration from post_market_top80.json / ml_analysis_cache.json while Render responds
  const edgeCachePromise = syncCached
    ? Promise.resolve(syncCached)
    : getEdgeCachedStockAnalysis(cleanSym, exchange).then((cached) => {
        if (cached && onEdgeCache) {
          onEdgeCache(cached);
        }
        return cached;
      });

  const apiPath = `/api/analyze?symbol=${encodeURIComponent(cleanSym)}&exchange=${encodeURIComponent(exchange)}`;
  const analyzeController = new AbortController();
  const overallTimer = window.setTimeout(() => analyzeController.abort(), ANALYZE_TIMEOUT_MS);

  let res: Response;
  try {
    const quotaHeaders = await getQuotaRequestHeaders();
    res = await fetchFromApiWithFallback(
      apiPath,
      { headers: quotaHeaders, signal: analyzeController.signal },
      ANALYZE_TIMEOUT_MS
    );
  } catch (err) {
    const edgeCached =
      (await edgeCachePromise) || (await getEdgeCachedStockAnalysisFallback(cleanSym, exchange));
    if (edgeCached) {
      if (onEdgeCache) {
        onEdgeCache(edgeCached);
      }
      return edgeCached;
    }
    console.warn(`[MukiSoft API] /api/analyze network/timeout for ${cleanSym} (${exchange}):`, err);
    throw new DataUnavailableError(DATA_UNAVAILABLE_BN);
  } finally {
    window.clearTimeout(overallTimer);
  }

  const data = await res.json().catch(() => null);
  if (res.status === 429) {
    if (hasFullAccess) {
      return fetchMarketTerminalHistory(cleanSym, exchange, onEdgeCache);
    }
    handleQuotaExceededResponse(data);
  }

  if (data && data.data_unavailable === true) {
    syncQuotaFromResponsePayload(data);
    const fallbackCached = await getEdgeCachedStockAnalysisFallback(cleanSym, exchange);
    if (fallbackCached) {
      if (onEdgeCache) {
        onEdgeCache(fallbackCached);
      }
      return fallbackCached;
    }
    throw new DataUnavailableError(
      (typeof data.message === 'string' && data.message) ||
        (typeof data.detail === 'string' && data.detail) ||
        DATA_UNAVAILABLE_BN
    );
  }

  const edgeCached = await edgeCachePromise;
  if (res.status === 422) {
    throw new StockNotFoundError(
      (data && typeof data.detail === 'string' && data.detail) ||
        `'${cleanSym}' (${exchange}) বৈধ ট্রেডিং কোড নয়।`,
      res.status
    );
  }
  if (res.status === 404) {
    const fallbackCached = edgeCached || (await getEdgeCachedStockAnalysisFallback(cleanSym, exchange));
    if (fallbackCached) {
      if (onEdgeCache) {
        onEdgeCache(fallbackCached);
      }
      return fallbackCached;
    }
    throw new DataUnavailableError(
      (data && typeof data.detail === 'string' && data.detail) || DATA_UNAVAILABLE_BN
    );
  }
  if (res.status >= 500 || !res.ok || !data || !data.current_price) {
    const fallbackCached = edgeCached || (await getEdgeCachedStockAnalysisFallback(cleanSym, exchange));
    if (fallbackCached) {
      if (onEdgeCache) {
        onEdgeCache(fallbackCached);
      }
      return fallbackCached;
    }
    console.warn(`[MukiSoft API] /api/analyze fallback (${res.status}) for ${cleanSym}`);
    throw new DataUnavailableError(DATA_UNAVAILABLE_BN);
  }

  syncQuotaFromResponsePayload(data);
  const normalized = normalizeStockAnalysis(data, exchange);
  if (isClosedMarketLockWindow()) {
    saveLockedSessionAnalysis(cleanSym, exchange, normalized);
  }
  return normalized;
}

export const analyzeStock = fetchStockAnalysis;

const MIN_TERMINAL_HISTORY_BARS = 15;

/**
 * Fetches full multi-month/1-year historical OHLCV + indicator metrics for the
 * /market candlestick terminal from the closed-market session cache or `/api/market-history`.
 * Never consumes the user's 2-free-analysis quota and never falls back to 2-bar stubs.
 */
export async function fetchMarketTerminalHistory(
  symbol: string,
  exchange: Exchange,
  onEdgeCache?: (cached: StockAnalysis) => void
): Promise<StockAnalysis> {
  const cleanSym = symbol.trim().toUpperCase();
  if (!cleanSym) {
    throw new StockNotFoundError('অনুগ্রহ করে একটি বৈধ কোম্পানির কোড নির্বাচন করুন।', 422);
  }

  const isClosedLock = isClosedMarketLockWindow();
  if (isClosedLock) {
    const lockedCached = await getLockedSessionAnalysis(cleanSym, exchange);
    if (
      lockedCached &&
      !lockedCached.is_stale &&
      lockedCached.chart_history.length >= MIN_TERMINAL_HISTORY_BARS
    ) {
      if (onEdgeCache) onEdgeCache(lockedCached);
      return lockedCached;
    }

    const fastEdge = await getFastEdgeStockAnalysis(cleanSym, exchange);
    if (fastEdge && fastEdge.analysis.chart_history.length >= MIN_TERMINAL_HISTORY_BARS) {
      if (onEdgeCache) onEdgeCache(fastEdge.analysis);
      if (fastEdge.isExactCurrentCycle) {
        return fastEdge.analysis;
      }
    }
  } else if (getBDMarketSession().is_live) {
    purgeStaleClosedMarketCache();
  }

  const apiPath = `/api/market-history?symbol=${encodeURIComponent(cleanSym)}&exchange=${encodeURIComponent(exchange)}`;
  let res: Response;
  try {
    res = await fetchFromApiWithFallback(apiPath, {}, API_TIMEOUT_MS);
  } catch (err) {
    const fallbackCached = await getEdgeCachedStockAnalysisFallback(cleanSym, exchange);
    if (fallbackCached && fallbackCached.chart_history.length >= MIN_TERMINAL_HISTORY_BARS) {
      return fallbackCached;
    }
    console.warn(`[MukiSoft API] /api/market-history network/timeout for ${cleanSym} (${exchange}):`, err);
    throw new DataUnavailableError(DATA_UNAVAILABLE_BN);
  }

  const data = await res.json().catch(() => null);
  if (data && data.data_unavailable === true) {
    const fallbackCached = await getEdgeCachedStockAnalysisFallback(cleanSym, exchange);
    if (fallbackCached && fallbackCached.chart_history.length >= MIN_TERMINAL_HISTORY_BARS) {
      return fallbackCached;
    }
    throw new DataUnavailableError(
      (typeof data.message === 'string' && data.message) ||
        (typeof data.detail === 'string' && data.detail) ||
        DATA_UNAVAILABLE_BN
    );
  }

  if (res.status === 422) {
    throw new StockNotFoundError(
      (data && typeof data.detail === 'string' && data.detail) ||
        `'${cleanSym}' (${exchange}) বৈধ ট্রেডিং কোড নয়।`,
      res.status
    );
  }

  if (!res.ok || !data || !data.current_price) {
    const fallbackCached = await getEdgeCachedStockAnalysisFallback(cleanSym, exchange);
    if (fallbackCached && fallbackCached.chart_history.length >= MIN_TERMINAL_HISTORY_BARS) {
      return fallbackCached;
    }
    throw new DataUnavailableError(
      (data && typeof data.detail === 'string' && data.detail) || DATA_UNAVAILABLE_BN
    );
  }

  const normalized = normalizeStockAnalysis(data, exchange);
  if (isClosedMarketLockWindow()) {
    saveLockedSessionAnalysis(cleanSym, exchange, normalized);
  }
  return normalized;
}

export async function analyzeManualStock(payload: ManualStockPayload): Promise<StockAnalysis> {
  const quotaHeaders = await getQuotaRequestHeaders();

  let res: Response;
  try {
    res = await fetchFromApiWithFallback(
      '/api/analyze-manual',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...quotaHeaders,
        },
        body: JSON.stringify(payload),
      },
      API_TIMEOUT_MS
    );
  } catch {
    throw new Error(LIVE_FEED_WAITING_BN);
  }

  const data = await res.json().catch(() => null);
  if (res.status === 429) {
    handleQuotaExceededResponse(data);
  }
  if (!res.ok || !data || !data.current_price) {
    throw new Error(
      (data && typeof data.detail === 'string' && data.detail) || LIVE_FEED_WAITING_BN
    );
  }

  syncQuotaFromResponsePayload(data);
  return normalizeStockAnalysis(data, payload.exchange);
}

async function compressImageForOcr(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= 350 * 1024 || typeof document === 'undefined') {
    return file;
  }
  try {
    const bitmapUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image load failed'));
        el.src = bitmapUrl;
      });
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const targetW = Math.max(1, Math.round((img.width || 1) * scale));
      const targetH = Math.max(1, Math.round((img.height || 1) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85)
      );
      if (!blob || blob.size >= file.size) {
        return file;
      }
      const cleanName = file.name.replace(/\.[^.]+$/, '') || 'screenshot';
      return new File([blob], `${cleanName}.jpg`, { type: 'image/jpeg' });
    } finally {
      URL.revokeObjectURL(bitmapUrl);
    }
  } catch {
    return file;
  }
}

export async function analyzeDocuments(
  files: File[],
  symbol: string,
  exchange: Exchange
): Promise<StockAnalysis> {
  const preparedFiles = await Promise.all(files.map((f) => compressImageForOcr(f)));
  const formData = new FormData();
  preparedFiles.forEach((f) => formData.append('files', f));
  formData.append('symbol', symbol.trim().toUpperCase() || 'STOCK');
  formData.append('exchange', exchange);

  const quotaHeaders = await getQuotaRequestHeaders();
  const candidateUrls = getCandidateApiUrls('/api/analyze-document');
  const controller = new AbortController();
  const overallTimer = window.setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  let res: Response | null = null;
  let lastError: unknown = null;
  try {
    for (const url of candidateUrls) {
      if (controller.signal.aborted) break;
      try {
        const attempt = await fetch(url, {
          method: 'POST',
          headers: quotaHeaders,
          body: formData,
          signal: controller.signal,
        });
        const contentType = (attempt.headers.get('content-type') || '').toLowerCase();
        if (!contentType.includes('text/html') && attempt.status !== 502 && attempt.status !== 503 && attempt.status !== 504) {
          res = attempt;
          break;
        }
        res = attempt;
      } catch (err) {
        lastError = err;
        if (controller.signal.aborted) break;
      }
    }
  } finally {
    window.clearTimeout(overallTimer);
  }

  if (!res) {
    const isAbort =
      controller.signal.aborted ||
      (lastError instanceof DOMException && lastError.name === 'AbortError');
    throw new Error(
      isAbort
        ? 'OCR বিশ্লেষণে সময় বেশি লাগছে (৩৫ সেকেন্ড সীমা অতিক্রম)। অনুগ্রহ করে পরিষ্কার ও ছোট স্ক্রিনশট দিন অথবা নিচের ম্যানুয়াল দর ব্যবহার করুন।'
        : 'OCR সার্ভারের সাথে সংযোগ স্থাপন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন বা নিচের ম্যানুয়াল দর দিন।'
    );
  }

  const data = await res.json().catch(() => ({}));
  if (res.status === 429) {
    handleQuotaExceededResponse(data);
  }
  if (!res.ok) {
    throw new Error(
      (typeof data.detail === 'string' && data.detail) ||
        'ডকুমেন্ট বিশ্লেষণ করা সম্ভব হয়নি। পরিষ্কার স্ক্রিনশট বা ম্যানুয়াল ইনপুট চেষ্টা করুন।'
    );
  }

  syncQuotaFromResponsePayload(data);
  return normalizeStockAnalysis(data, exchange);
}

export interface WatchlistSnapshotMetrics {
  symbol: string;
  exchange: Exchange;
  price: number;
  change_pct: number;
  rsi: number;
  s1: number;
  r1: number;
  signal?: string;
  bull_votes?: number;
  total_votes?: number;
  source: 'daily_picks' | 'edge_cache' | 'live_api' | 'unavailable';
}

/**
 * Resolves the latest market snapshot metrics (price, change %, RSI, S1/R1)
 * for any ticker saved in the user's persistent personal watchlist.
 */
export async function resolveWatchlistTickerMetrics(
  ticker: string,
  livePicks: TopPick[] = [],
  fetchLiveIfMissing = true,
  isLiveSession = false
): Promise<WatchlistSnapshotMetrics> {
  const cleanSym = ticker.trim().toUpperCase();
  const matchedPick = livePicks.find((p) => p.symbol.toUpperCase() === cleanSym);

  // During live trading hours, prefer live API quote/analysis over static post-market cache
  if (isLiveSession) {
    if (fetchLiveIfMissing) {
      try {
        const live = await fetchMarketTerminalHistory(cleanSym, matchedPick?.exchange || 'DSE');
        return {
          symbol: cleanSym,
          exchange: live.exchange,
          price: live.current_price,
          change_pct: live.change_pct,
          rsi: live.rsi,
          s1: live.support_resistance?.s1 ?? live.stop_loss,
          r1: live.support_resistance?.r1 ?? live.target_price,
          signal: live.signal,
          bull_votes: live.bull_votes,
          total_votes: live.total_votes,
          source: 'live_api',
        };
      } catch {
        // Fall through to matchedPick / edge cache
      }
    }
    if (matchedPick) {
      return {
        symbol: cleanSym,
        exchange: matchedPick.exchange,
        price: matchedPick.price,
        change_pct: matchedPick.change_pct,
        rsi: matchedPick.rsi,
        s1: matchedPick.stop_loss,
        r1: matchedPick.target_price,
        signal: matchedPick.signal,
        bull_votes: matchedPick.bull_votes,
        total_votes: matchedPick.total_votes ?? 20,
        source: 'daily_picks',
      };
    }
  }

  const mlCache = await loadMlAnalysisCache();
  const targetExchange: Exchange = 'DSE';
  const rawCached = mlCache?.analyses?.[`${targetExchange}:${cleanSym}`];
  const cachedAnalysis =
    rawCached && typeof rawCached === 'object' && rawCached.current_price
      ? normalizeStockAnalysis(rawCached, targetExchange)
      : null;

  if (matchedPick) {
    return {
      symbol: cleanSym,
      exchange: matchedPick.exchange,
      price: matchedPick.price,
      change_pct: matchedPick.change_pct,
      rsi: matchedPick.rsi,
      s1: cachedAnalysis?.support_resistance?.s1 ?? matchedPick.stop_loss,
      r1: cachedAnalysis?.support_resistance?.r1 ?? matchedPick.target_price,
      signal: matchedPick.signal,
      bull_votes: matchedPick.bull_votes,
      total_votes: matchedPick.total_votes ?? 20,
      source: 'daily_picks',
    };
  }

  if (cachedAnalysis) {
    return {
      symbol: cleanSym,
      exchange: cachedAnalysis.exchange,
      price: cachedAnalysis.current_price,
      change_pct: cachedAnalysis.change_pct,
      rsi: cachedAnalysis.rsi,
      s1: cachedAnalysis.support_resistance?.s1 ?? cachedAnalysis.stop_loss,
      r1: cachedAnalysis.support_resistance?.r1 ?? cachedAnalysis.target_price,
      signal: cachedAnalysis.signal,
      bull_votes: cachedAnalysis.bull_votes,
      total_votes: cachedAnalysis.total_votes,
      source: 'edge_cache',
    };
  }

  if (fetchLiveIfMissing) {
    try {
      const live = await fetchMarketTerminalHistory(cleanSym, 'DSE');
      return {
        symbol: cleanSym,
        exchange: live.exchange,
        price: live.current_price,
        change_pct: live.change_pct,
        rsi: live.rsi,
        s1: live.support_resistance?.s1 ?? live.stop_loss,
        r1: live.support_resistance?.r1 ?? live.target_price,
        signal: live.signal,
        bull_votes: live.bull_votes,
        total_votes: live.total_votes,
        source: 'live_api',
      };
    } catch {
      // Fall through to unavailable
    }
  }

  return {
    symbol: cleanSym,
    exchange: 'DSE',
    price: 0,
    change_pct: 0,
    rsi: 0,
    s1: 0,
    r1: 0,
    source: 'unavailable',
  };
}

export interface PaymentClaimResponse {
  status: 'approved' | 'pending';
  request_id: string;
  trx_id: string;
  sender_number: string;
  plan_months: number;
  base_amount_bdt: number;
  discount_amount_bdt: number;
  final_amount_bdt: number;
  coupon_code?: string | null;
  subscription_ends_at?: string | null;
  support_whatsapp_number: string;
  support_email: string;
}

export interface CpanelGatewayVerifyResult {
  verified: boolean;
  amount: number;
  gatewayReachable: boolean;
  raw?: Record<string, unknown>;
}

const CPANEL_GATEWAY_ENDPOINTS = [
  'https://payment.skillproof.top/index.php',
  'https://payment.skillproof.top/verify_stock_payment.php',
] as const;

function parseCpanelGatewayPayload(
  data: Record<string, unknown>,
  expectedAmount: number
): CpanelGatewayVerifyResult {
  const rawStatus = String(data.status ?? '').trim().toLowerCase();
  const isExplicitFailure =
    data.verified === false ||
    data.success === false ||
    rawStatus === 'not_found' ||
    rawStatus === 'failed' ||
    rawStatus === 'rejected' ||
    rawStatus === 'error' ||
    rawStatus === 'invalid';

  const isPositiveMatch =
    !isExplicitFailure &&
    (rawStatus === 'verified' ||
      data.verified === true ||
      data.success === true ||
      data.claimed === true);

  const rawAmount = data.amount ?? data.received_amount ?? data.paid_amount ?? 0;
  const amountNum = Number(String(rawAmount).replace(/,/g, '').trim());
  const safeAmount = Number.isFinite(amountNum) ? amountNum : 0;

  return {
    verified: Boolean(isPositiveMatch && safeAmount >= expectedAmount),
    amount: safeAmount,
    gatewayReachable: true,
    raw: data,
  };
}

/**
 * Verifies a Send Money transaction directly against the cPanel PHP gateway
 * (https://payment.skillproof.top/index.php) with automatic fallback to
 * verify_stock_payment.php if CORS blocks direct index.php requests.
 */
export async function verifyDirectCpanelGateway(params: {
  trxId: string;
  senderNumber: string;
  expectedAmount: number;
}): Promise<CpanelGatewayVerifyResult> {
  const cleanTrx = params.trxId.trim().toUpperCase();
  const cleanSender = params.senderNumber.trim();
  const query = `verify=${encodeURIComponent(cleanTrx)}&sender=${encodeURIComponent(
    cleanSender
  )}&claim=1`;

  for (const baseUrl of CPANEL_GATEWAY_ENDPOINTS) {
    try {
      const res = await fetchWithTimeout(
        `${baseUrl}?${query}`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        },
        10_000
      );

      if (!res.ok) continue;
      const text = await res.text();
      const cleanedText = text.replace(/^\uFEFF/, '').trim();
      if (!cleanedText) continue;

      const parsed = JSON.parse(cleanedText) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parseCpanelGatewayPayload(
          parsed as Record<string, unknown>,
          params.expectedAmount
        );
      }
    } catch {
      // Try next endpoint (e.g., CORS-enabled verify_stock_payment.php bridge)
    }
  }

  return {
    verified: false,
    amount: 0,
    gatewayReachable: false,
  };
}

export async function submitContactMessage(payload: {
  name: string;
  email: string;
  message: string;
}): Promise<{ status: string; message: string }> {
  const res = await fetchFromApiWithFallback(
    '/api/contact',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    8_000
  );
  if (!res.ok) {
    throw new Error('বার্তা পাঠানো সম্ভব হয়নি। অনুগ্রহ করে সরাসরি contact@mukisoft.tech-এ ইমেইল করুন।');
  }
  return await res.json();
}
