import { useCallback, useEffect, useState } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabaseClient';
import type { DemoPersona, UserProfile } from '@/lib/types';
import { apiWorkspaceClient, type WorkspaceClient } from '@/services/workspaceClient';

const DEMO_SESSION_STORAGE_KEY = 'spastata.demo.session';

interface StoredDemoSession {
  token: string;
  persona: DemoPersona;
  portalToken?: string;
}

function readStoredDemoSession(): StoredDemoSession | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(DEMO_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDemoSession>;
    if (
      typeof parsed.token === 'string' &&
      parsed.token.startsWith('demo.') &&
      (parsed.persona === 'freelancer' ||
        parsed.persona === 'agency' ||
        parsed.persona === 'client')
    ) {
      return {
        token: parsed.token,
        persona: parsed.persona,
        portalToken: typeof parsed.portalToken === 'string' ? parsed.portalToken : undefined,
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function writeStoredDemoSession(session: StoredDemoSession | null): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    if (!session) {
      window.sessionStorage.removeItem(DEMO_SESSION_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(DEMO_SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export interface AuthSessionState {
  isConfigured: boolean;
  isLoading: boolean;
  accessToken: string | null;
  profile: UserProfile | null;
  authNotice: string | null;
  authError: string | null;
  demoBusy: boolean;
  demoPortalToken: string | null;
}

export interface AuthController extends AuthSessionState {
  signIn: (email: string, password: string) => Promise<boolean>;
  signUp: (email: string, password: string, displayName: string) => Promise<boolean>;
  sendPasswordRecovery: (email: string) => Promise<boolean>;
  updateProfile: (patch: { displayName?: string; avatarUrl?: string | null }) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  startDemo: (
    persona: DemoPersona,
  ) => Promise<{ ok: boolean; persona: DemoPersona; portalToken?: string }>;
  resetDemo: () => Promise<boolean>;
  exitDemo: () => void;
  clearMessages: () => void;
}

/**
 * Optional Supabase authentication controller.
 * Mode A anonymous analysis always stays functional even when auth is unconfigured or signed out.
 */
export function useAuthSession(
  workspaceClient: WorkspaceClient = apiWorkspaceClient,
  options?: {
    initialSession?: { accessToken: string; profile: UserProfile } | null;
    forceConfigured?: boolean;
  },
): AuthController {
  const supabase = getSupabaseBrowserClient();
  const isConfigured = options?.forceConfigured ?? Boolean(supabase);

  const [accessToken, setAccessToken] = useState<string | null>(
    options?.initialSession?.accessToken ?? null,
  );
  const [profile, setProfile] = useState<UserProfile | null>(
    options?.initialSession?.profile ?? null,
  );
  const [isLoading, setIsLoading] = useState<boolean>(
    Boolean(supabase && !options?.initialSession),
  );
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [demoBusy, setDemoBusy] = useState<boolean>(false);
  const [demoPortalToken, setDemoPortalToken] = useState<string | null>(null);

  const hydrateProfile = useCallback(
    async (token: string, fallbackPortalToken?: string) => {
      try {
        const fetched = await workspaceClient.getProfile(token);
        setProfile(fetched);
        if (fetched.isDemo && fallbackPortalToken) {
          setDemoPortalToken(fallbackPortalToken);
        }
      } catch {
        // Session expired or backend unavailable -> clear client profile to prevent stale data exposure
        writeStoredDemoSession(null);
        setDemoPortalToken(null);
        setProfile(null);
        setAccessToken(null);
      }
    },
    [workspaceClient],
  );

  useEffect(() => {
    if (options?.initialSession) {
      setIsLoading(false);
      return;
    }

    let mounted = true;
    const storedDemo = readStoredDemoSession();
    if (!supabase) {
      if (storedDemo) {
        setAccessToken(storedDemo.token);
        void hydrateProfile(storedDemo.token, storedDemo.portalToken).finally(() => {
          if (mounted) setIsLoading(false);
        });
      } else {
        setIsLoading(false);
      }
      return () => {
        mounted = false;
      };
    }

    void supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      const token = data.session?.access_token ?? null;
      if (token) {
        writeStoredDemoSession(null);
        setAccessToken(token);
        await hydrateProfile(token);
      } else if (storedDemo) {
        setAccessToken(storedDemo.token);
        await hydrateProfile(storedDemo.token, storedDemo.portalToken);
      }
      if (mounted) setIsLoading(false);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextToken = session?.access_token ?? null;
      if (nextToken) {
        writeStoredDemoSession(null);
        setDemoPortalToken(null);
        setAccessToken(nextToken);
        void hydrateProfile(nextToken);
      } else if (!readStoredDemoSession()) {
        setAccessToken(null);
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [hydrateProfile, options?.initialSession, supabase]);

  const clearMessages = useCallback(() => {
    setAuthNotice(null);
    setAuthError(null);
  }, []);

  const signIn = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      clearMessages();
      if (!supabase) {
        setAuthError(
          'Persistent accounts require VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY configuration.',
        );
        return false;
      }
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.session) {
        setAuthError(error?.message ?? 'Unable to sign in.');
        return false;
      }
      setAccessToken(data.session.access_token);
      await hydrateProfile(data.session.access_token);
      setAuthNotice('Signed in to persistent workspace.');
      return true;
    },
    [clearMessages, hydrateProfile, supabase],
  );

  const signUp = useCallback(
    async (email: string, password: string, displayName: string): Promise<boolean> => {
      clearMessages();
      if (!supabase) {
        setAuthError(
          'Account registration requires VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY configuration.',
        );
        return false;
      }
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { display_name: displayName.trim() || email.split('@')[0] },
        },
      });
      if (error) {
        setAuthError(error.message);
        return false;
      }
      if (data.session) {
        setAccessToken(data.session.access_token);
        await hydrateProfile(data.session.access_token);
        setAuthNotice('Account created and signed in.');
      } else {
        setAuthNotice('Verification email sent. Confirm your email address before signing in.');
      }
      return true;
    },
    [clearMessages, hydrateProfile, supabase],
  );

  const sendPasswordRecovery = useCallback(
    async (email: string): Promise<boolean> => {
      clearMessages();
      if (!supabase) {
        setAuthError('Password recovery requires Supabase Auth configuration.');
        return false;
      }
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
      });
      if (error) {
        setAuthError(error.message);
        return false;
      }
      setAuthNotice('Password reset instructions sent if the account exists.');
      return true;
    },
    [clearMessages, supabase],
  );

  const updateProfile = useCallback(
    async (patch: { displayName?: string; avatarUrl?: string | null }) => {
      if (!accessToken || profile?.isDemo) {
        setAuthError('Demo accounts cannot modify profile settings or credentials.');
        return;
      }
      clearMessages();
      const updated = await workspaceClient.updateProfile(accessToken, patch);
      setProfile(updated);
      setAuthNotice('Profile updated.');
    },
    [accessToken, clearMessages, profile?.isDemo, workspaceClient],
  );

  const signOut = useCallback(async () => {
    clearMessages();
    writeStoredDemoSession(null);
    setDemoPortalToken(null);
    if (supabase && !profile?.isDemo) {
      await supabase.auth.signOut();
    }
    setAccessToken(null);
    setProfile(null);
  }, [clearMessages, profile?.isDemo, supabase]);

  const deleteAccount = useCallback(async () => {
    if (!accessToken || profile?.isDemo) {
      setAuthError('Shared public demo accounts cannot be deleted.');
      return;
    }
    await workspaceClient.deleteAccount(accessToken);
    if (supabase) {
      await supabase.auth.signOut();
    }
    setAccessToken(null);
    setProfile(null);
  }, [accessToken, profile?.isDemo, supabase, workspaceClient]);

  const startDemo = useCallback(
    async (
      persona: DemoPersona,
    ): Promise<{ ok: boolean; persona: DemoPersona; portalToken?: string }> => {
      clearMessages();
      if (!workspaceClient.startDemoSession) {
        setAuthError('Interactive demo endpoint is unavailable in this workspace client.');
        return { ok: false, persona };
      }
      setDemoBusy(true);
      try {
        const result = await workspaceClient.startDemoSession(persona);
        writeStoredDemoSession({
          token: result.token,
          persona,
          portalToken: result.initialPortalToken,
        });
        setAccessToken(result.token);
        setProfile(result.profile);
        setDemoPortalToken(result.initialPortalToken ?? null);
        setAuthNotice(`Entered ${result.profile.displayName} demo environment.`);
        return { ok: true, persona, portalToken: result.initialPortalToken };
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to start demo environment.');
        return { ok: false, persona };
      } finally {
        setDemoBusy(false);
      }
    },
    [clearMessages, workspaceClient],
  );

  const resetDemo = useCallback(async (): Promise<boolean> => {
    if (!accessToken || !profile?.isDemo || !workspaceClient.resetDemoSession) return false;
    clearMessages();
    setDemoBusy(true);
    try {
      const result = await workspaceClient.resetDemoSession(accessToken);
      setProfile(result.profile);
      setAuthNotice('Demo environment reset to default demonstration data.');
      return true;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to reset demo environment.');
      return false;
    } finally {
      setDemoBusy(false);
    }
  }, [accessToken, clearMessages, profile?.isDemo, workspaceClient]);

  const exitDemo = useCallback(() => {
    clearMessages();
    writeStoredDemoSession(null);
    setDemoPortalToken(null);
    setAccessToken(null);
    setProfile(null);
  }, [clearMessages]);

  return {
    isConfigured,
    isLoading,
    accessToken,
    profile,
    authNotice,
    authError,
    demoBusy,
    demoPortalToken,
    signIn,
    signUp,
    sendPasswordRecovery,
    updateProfile,
    signOut,
    deleteAccount,
    startDemo,
    resetDemo,
    exitDemo,
    clearMessages,
  };
}
