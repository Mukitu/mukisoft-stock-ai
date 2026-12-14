import { createClient } from '@supabase/supabase-js';

const FALLBACK_SUPABASE_URL = 'https://daxrtwrcefiydkskofsx.supabase.co';
const FALLBACK_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRheHJ0d3JjZWZpeWRrc2tvZnN4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcyNTczMDQsImV4cCI6MjExMjgzMzMwNH0.SZRzuLpEA_K8CNgH6ZnUD6Gf1sVx5ETLNq74-1qMBow';

export const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL || '').trim() || FALLBACK_SUPABASE_URL;

export const SUPABASE_ANON_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim() || FALLBACK_SUPABASE_ANON_KEY;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'mukisoft-stock-ai-auth',
  },
});
