/**
 * 24-Hour Free Analysis Quota Service (Max 2 Free Analyses per 24h when not on Trial/Pro).
 * Synchronizes authoritative server-side IP + Device Fingerprint quota state
 * with localStorage, and automatically unlocks unlimited access when the user
 * has an active Supabase Free Trial, Paid Subscription, or Super Admin role.
 */

import { getDeviceFingerprintHash } from '../utils/deviceFingerprint';
import { toBanglaDigits } from '../utils/quantConsensus';
import { getCandidateApiUrls } from '../utils/apiBaseUrl';
import { supabase } from '../lib/supabaseClient';

export const FREE_QUOTA_LIMIT = 2;
export const QUOTA_WINDOW_SECONDS = 86_400; // 24 hours
export const QUOTA_STORAGE_KEY = 'ms_free_quota_state_v1';
export const QUOTA_UPDATED_EVENT = 'ms-free-quota-updated';
export const QUOTA_REQUEST_TIMEOUT_MS = 3_500;

export interface FreeQuotaState {
  allowed: boolean;
  isSubscribed: boolean;
  unlimited: boolean;
  limit: number;
  windowStart: number; // unix epoch seconds
  symbols: string[];
  remaining: number;
  resetInSeconds: number;
  syncedAt: number; // client epoch ms when resetInSeconds was captured
  source: 'server' | 'cache' | 'default';
}

export class QuotaExceededError extends Error {
  public readonly quota: FreeQuotaState;

  constructor(quota: FreeQuotaState, message?: string) {
    super(
      message ||
        'আজকের ২টি ফ্রি অ্যানালিটিক্স স্ক্যান শেষ হয়েছে! সম্পূর্ণ অ্যাক্সেস আনলক করতে অ্যাকাউন্টে লগইন বা সাবস্ক্রিপশন করুন।'
    );
    this.name = 'QuotaExceededError';
    this.quota = quota;
  }
}

export function createDefaultQuotaState(hasFullAccess = false): FreeQuotaState {
  return {
    allowed: true,
    isSubscribed: hasFullAccess,
    unlimited: hasFullAccess,
    limit: FREE_QUOTA_LIMIT,
    windowStart: 0,
    symbols: [],
    remaining: FREE_QUOTA_LIMIT,
    resetInSeconds: 0,
    syncedAt: Date.now(),
    source: 'default',
  };
}

export function computeLiveResetSeconds(state: FreeQuotaState, nowMs = Date.now()): number {
  if (state.isSubscribed || state.unlimited) return 0;
  if (state.resetInSeconds <= 0) return 0;
  const elapsedSec = Math.max(0, Math.floor((nowMs - state.syncedAt) / 1000));
  return Math.max(0, state.resetInSeconds - elapsedSec);
}

export function normalizeQuotaPayload(
  raw: Record<string, unknown>,
  source: FreeQuotaState['source'] = 'server'
): FreeQuotaState {
  const isSub = Boolean(raw.isSubscribed || raw.unlimited);
  const symbols = Array.isArray(raw.symbols)
    ? raw.symbols.map((s) => String(s).trim().toUpperCase()).filter(Boolean)
    : [];
  const limit = Number.isFinite(Number(raw.limit)) ? Number(raw.limit) : FREE_QUOTA_LIMIT;
  const remaining = isSub
    ? limit
    : Number.isFinite(Number(raw.remaining))
      ? Math.max(0, Math.min(limit, Number(raw.remaining)))
      : Math.max(0, limit - symbols.length);
  const resetInSeconds = isSub
    ? 0
    : Math.max(0, Math.floor(Number(raw.resetInSeconds ?? 0) || 0));
  const windowStart = Math.max(0, Math.floor(Number(raw.windowStart ?? 0) || 0));
  const allowed = isSub ? true : raw.allowed !== undefined ? Boolean(raw.allowed) : remaining > 0;

  return {
    allowed,
    isSubscribed: isSub,
    unlimited: isSub,
    limit,
    windowStart,
    symbols,
    remaining,
    resetInSeconds,
    syncedAt: Date.now(),
    source,
  };
}

export function readStoredQuotaState(hasFullAccess = false): FreeQuotaState {
  if (hasFullAccess) {
    return createDefaultQuotaState(true);
  }

  try {
    const raw = window.localStorage.getItem(QUOTA_STORAGE_KEY);
    if (!raw) return createDefaultQuotaState(false);
    const parsed = JSON.parse(raw) as Partial<FreeQuotaState>;
    if (!parsed || typeof parsed !== 'object') return createDefaultQuotaState(false);

    const syncedAt = typeof parsed.syncedAt === 'number' ? parsed.syncedAt : Date.now();
    const baseReset = Math.max(0, Math.floor(Number(parsed.resetInSeconds ?? 0) || 0));
    const elapsedSec = Math.max(0, Math.floor((Date.now() - syncedAt) / 1000));
    const currentReset = Math.max(0, baseReset - elapsedSec);
    const symbols = Array.isArray(parsed.symbols)
      ? parsed.symbols.map((s) => String(s).trim().toUpperCase()).filter(Boolean)
      : [];

    if (symbols.length > 0 && currentReset <= 0) {
      return createDefaultQuotaState(false);
    }

    const remaining = Math.max(0, FREE_QUOTA_LIMIT - symbols.length);
    return {
      allowed: remaining > 0,
      isSubscribed: false,
      unlimited: false,
      limit: FREE_QUOTA_LIMIT,
      windowStart: Math.max(0, Math.floor(Number(parsed.windowStart ?? 0) || 0)),
      symbols,
      remaining,
      resetInSeconds: currentReset,
      syncedAt: Date.now(),
      source: 'cache',
    };
  } catch {
    return createDefaultQuotaState(false);
  }
}

export function syncQuotaState(state: FreeQuotaState): FreeQuotaState {
  try {
    window.localStorage.setItem(QUOTA_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<FreeQuotaState>(QUOTA_UPDATED_EVENT, { detail: state }));
  }
  return state;
}

export function clearStoredQuotaState(): void {
  try {
    window.localStorage.removeItem(QUOTA_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export async function getQuotaRequestHeaders(): Promise<Record<string, string>> {
  const deviceHash = await getDeviceFingerprintHash();
  const headers: Record<string, string> = {
    'X-Device-Hash': deviceHash,
  };

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }
  } catch {
    // Ignore session lookup errors
  }

  return headers;
}

async function postSingleQuotaUrl(
  url: string,
  body: Record<string, unknown>,
  authToken?: string,
  timeoutMs = QUOTA_REQUEST_TIMEOUT_MS
): Promise<{ status: number; data: Record<string, unknown> } | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(typeof body.deviceHash === 'string' ? { 'X-Device-Hash': body.deviceHash } : {}),
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (res.status !== 200 && res.status !== 429) {
      return null;
    }

    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!data || typeof data !== 'object') {
      return null;
    }
    return { status: res.status, data };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function postQuotaEndpoint(
  body: Record<string, unknown>,
  authToken?: string,
  timeoutMs = QUOTA_REQUEST_TIMEOUT_MS
): Promise<{ status: number; data: Record<string, unknown> } | null> {
  const renderUrls = getCandidateApiUrls('/api/free-quota');
  for (const url of renderUrls) {
    const res = await postSingleQuotaUrl(url, body, authToken, timeoutMs);
    if (res) return res;
  }
  return null;
}

let _inflightStatusPromise: Promise<FreeQuotaState> | null = null;

export async function fetchServerQuotaStatus(hasFullAccess = false): Promise<FreeQuotaState> {
  if (hasFullAccess) {
    return syncQuotaState(createDefaultQuotaState(true));
  }

  if (_inflightStatusPromise) {
    return _inflightStatusPromise;
  }

  _inflightStatusPromise = (async () => {
    const deviceHash = await getDeviceFingerprintHash();
    const {
      data: { session },
    } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
    const res = await postQuotaEndpoint(
      {
        action: 'status',
        deviceHash,
      },
      session?.access_token
    );

    if (res) {
      const normalized = normalizeQuotaPayload(res.data, 'server');
      return syncQuotaState(normalized);
    }

    return readStoredQuotaState(false);
  })().finally(() => {
    _inflightStatusPromise = null;
  });

  return _inflightStatusPromise;
}

export async function authorizeAndConsumeQuota(
  symbol: string,
  hasFullAccess = false
): Promise<FreeQuotaState> {
  const cleanSym = symbol.trim().toUpperCase();
  if (hasFullAccess) {
    return syncQuotaState(createDefaultQuotaState(true));
  }

  const deviceHash = await getDeviceFingerprintHash();
  const {
    data: { session },
  } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
  const res = await postQuotaEndpoint(
    {
      action: 'consume',
      deviceHash,
      symbol: cleanSym,
    },
    session?.access_token
  );

  if (res) {
    const normalized = normalizeQuotaPayload(res.data, 'server');
    if (res.status === 429) {
      normalized.allowed = false;
      normalized.remaining = 0;
    }
    return syncQuotaState(normalized);
  }

  const local = readStoredQuotaState(false);
  const liveReset = computeLiveResetSeconds(local);
  const nowSec = Math.floor(Date.now() / 1000);

  if (local.symbols.includes(cleanSym)) {
    return syncQuotaState({
      ...local,
      allowed: true,
      resetInSeconds: liveReset,
      syncedAt: Date.now(),
    });
  }

  if (local.symbols.length >= FREE_QUOTA_LIMIT && liveReset > 0) {
    return syncQuotaState({
      ...local,
      allowed: false,
      remaining: 0,
      resetInSeconds: liveReset,
      syncedAt: Date.now(),
    });
  }

  const nextSymbols = liveReset > 0 ? [...local.symbols, cleanSym] : [cleanSym];
  const windowStart = liveReset > 0 && local.windowStart > 0 ? local.windowStart : nowSec;
  const resetInSeconds = liveReset > 0 ? liveReset : QUOTA_WINDOW_SECONDS;

  return syncQuotaState({
    allowed: true,
    isSubscribed: false,
    unlimited: false,
    limit: FREE_QUOTA_LIMIT,
    windowStart,
    symbols: nextSymbols,
    remaining: Math.max(0, FREE_QUOTA_LIMIT - nextSymbols.length),
    resetInSeconds,
    syncedAt: Date.now(),
    source: 'cache',
  });
}

export function isSymbolAlreadyUnlocked(state: FreeQuotaState, symbol: string): boolean {
  if (state.isSubscribed || state.unlimited) return true;
  const clean = symbol.trim().toUpperCase();
  if (!clean) return false;
  const liveReset = computeLiveResetSeconds(state);
  if (state.symbols.length > 0 && liveReset <= 0) return false;
  return state.symbols.includes(clean);
}

export function formatBanglaCountdownHM(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const hh = toBanglaDigits(String(hours).padStart(2, '0'));
  const mm = toBanglaDigits(String(minutes).padStart(2, '0'));
  return `${hh} ঘণ্টা ${mm} মিনিট`;
}

export function formatBanglaCountdownHMS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  const hh = toBanglaDigits(String(hours).padStart(2, '0'));
  const mm = toBanglaDigits(String(minutes).padStart(2, '0'));
  const ss = toBanglaDigits(String(seconds).padStart(2, '0'));
  return `${hh} ঘণ্টা ${mm} মিনিট ${ss} সেকেন্ড`;
}
