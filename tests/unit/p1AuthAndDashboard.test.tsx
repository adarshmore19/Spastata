import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../../api/_auth';
import { InMemoryWorkspaceStore } from '../../api/_workspaceStore';
import { createTestWorkspaceClient } from './createTestWorkspaceClient';
import App from '@/App';
import { AuthModal } from '@/components/auth/AuthModal';
import type { AuthController } from '@/hooks/useAuthSession';
import { rulesAnalysisService } from '@/services/analysisService';

const USER: AuthenticatedUser = {
  id: 'auth-test-user',
  email: 'user@spastata.dev',
  displayName: 'Studio One',
};

describe('P1 Auth Flows, Workspace Dashboard & Session Wipe', () => {
  it('supports Email/Password AuthModal mode switching with graceful unconfigured message and no Google OAuth button', () => {
    const mockAuth: AuthController = {
      isConfigured: false,
      isLoading: false,
      accessToken: null,
      profile: null,
      authNotice: null,
      authError: null,
      demoBusy: false,
      demoPortalToken: null,
      signIn: vi.fn().mockResolvedValue(false),
      signUp: vi.fn().mockResolvedValue(false),
      sendPasswordRecovery: vi.fn().mockResolvedValue(false),
      updateProfile: vi.fn().mockResolvedValue(undefined),
      signOut: vi.fn().mockResolvedValue(undefined),
      deleteAccount: vi.fn().mockResolvedValue(undefined),
      startDemo: vi.fn().mockResolvedValue({ ok: false, persona: 'freelancer' }),
      resetDemo: vi.fn().mockResolvedValue(false),
      exitDemo: vi.fn(),
      clearMessages: vi.fn(),
    };

    render(<AuthModal open={true} auth={mockAuth} onClose={vi.fn()} />);
    expect(screen.getByText(/Supabase Auth is not configured/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Continue with Google/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Register' }));
    expect(screen.getByLabelText(/Display name/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(screen.getByRole('button', { name: /Send reset email/i })).toBeInTheDocument();
  });

  it('supports project creation, filtering, duplication, archiving, deletion, and account sign out wipe', async () => {
    const store = new InMemoryWorkspaceStore();
    const profile = await store.getOrCreateProfile(USER);
    const client = createTestWorkspaceClient(store, USER);

    render(
      <App
        analysisService={rulesAnalysisService}
        workspaceClient={client}
        initialAuthSession={{ accessToken: 'tok-1', profile }}
      />,
    );

    // Go to Projects tab (empty state first)
    fireEvent.click(screen.getAllByRole('button', { name: 'Projects' })[0]!);
    expect(await screen.findByText(/No projects yet/i)).toBeInTheDocument();

    // Create a project
    fireEvent.click(screen.getByRole('button', { name: /New project/i }));
    fireEvent.change(screen.getByLabelText(/Project name/i), {
      target: { value: 'Fintech Mobile App' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create project/i }));

    expect(await screen.findByRole('heading', { name: 'Fintech Mobile App' })).toBeInTheDocument();

    // Go back to Projects list, duplicate and archive
    fireEvent.click(screen.getByRole('button', { name: /All projects/i }));
    expect(await screen.findByText('Fintech Mobile App')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate Fintech Mobile App' }));
    expect(await screen.findByText('Fintech Mobile App (Copy)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Archive Fintech Mobile App' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Archived' }));
    expect(await screen.findByText('Fintech Mobile App')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete Fintech Mobile App' }));
    expect(await screen.findByText(/No projects yet/i)).toBeInTheDocument();

    // Navigate to Settings and sign out -> reverts cleanly to Mode A Stateless session
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0]!);
    expect(await screen.findByText('Workspace profile')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Sign out/i }));
    expect(await screen.findByText('Stateless session')).toBeInTheDocument();
  });
});
