import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ServerEnv } from './_env';

/**
 * Creates a server-only Supabase admin client using SUPABASE_SERVICE_ROLE_KEY.
 * Authorization and ownership checks MUST still be enforced explicitly in API handlers.
 * Never import this file from frontend src/ modules.
 */
export function createSupabaseAdminClient(env: ServerEnv): SupabaseClient | null {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }

  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Creates a server-side anon client scoped to an end-user Bearer JWT for RLS checks.
 */
export function createSupabaseUserClient(
  env: ServerEnv,
  accessToken: string,
): SupabaseClient | null {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return null;
  }

  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
