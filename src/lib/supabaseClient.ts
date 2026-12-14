import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null | undefined;

/**
 * Returns a browser Supabase client when public env vars (VITE_SUPABASE_URL and
 * VITE_SUPABASE_ANON_KEY) are configured; returns null in stateless Mode A deployments.
 * Service-role keys are NEVER used in browser code.
 */
export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (cachedClient !== undefined) {
    return cachedClient;
  }

  const url = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

  if (typeof url !== 'string' || !url.trim() || typeof anonKey !== 'string' || !anonKey.trim()) {
    cachedClient = null;
    return null;
  }

  cachedClient = createClient(url.trim(), anonKey.trim(), {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return cachedClient;
}
