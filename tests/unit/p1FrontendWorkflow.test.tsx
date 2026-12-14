import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../../api/_auth';
import { InMemoryWorkspaceStore } from '../../api/_workspaceStore';
import { createTestWorkspaceClient } from './createTestWorkspaceClient';
import App from '@/App';
import { ClientPortalPage } from '@/components/portal/ClientPortalPage';
import { rulesAnalysisService } from '@/services/analysisService';

const TEST_USER: AuthenticatedUser = {
  id: 'ui-user-1',
  email: 'freelancer@spastata.dev',
  displayName: 'Adarsh Studio',
};

describe('P1 Persistent Workspaces, Versioning & Client Portal UI Workflow', () => {
  it('hides workspace nav from anonymous Mode A users and handles failed backend saves without fake success', async () => {
    const anonRender = render(<App analysisService={rulesAnalysisService} />);

    expect(screen.getByText('Stateless session')).toBeInTheDocument();
    expect(
      screen.queryByRole('navigation', { name: 'Workspace navigation' }),
    ).not.toBeInTheDocument();
    anonRender.unmount();

    const store = new InMemoryWorkspaceStore();
    const profile = await store.getOrCreateProfile(TEST_USER);
    const failingClient = createTestWorkspaceClient(store, TEST_USER);
    failingClient.saveAnalysis = vi
      .fn()
      .mockRejectedValue(new Error('Database connection refused'));

    render(
      <App
        analysisService={rulesAnalysisService}
        workspaceClient={failingClient}
        initialAuthSession={{ accessToken: 'tok', profile }}
      />,
    );

    fireEvent.change(screen.getByLabelText(/^Client request$/i), {
      target: { value: 'Build 5 pages using React.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Analyse/i }));

    const saveBtn = await screen.findByRole('button', { name: /Save to project/i });
    fireEvent.click(saveBtn);

    expect(await screen.findByText(/Database connection refused/i)).toBeInTheDocument();
    // Must stay on overview (not pretend project workspace saved)
    expect(screen.queryByText(/Saved analyses/i)).not.toBeInTheDocument();
  });

  it('supports saving anonymous analysis -> persistent project -> immutable versions -> share link -> portal -> partial approval', async () => {
    const store = new InMemoryWorkspaceStore();
    const profile = await store.getOrCreateProfile(TEST_USER);
    const client = createTestWorkspaceClient(store, TEST_USER);

    render(
      <App
        analysisService={rulesAnalysisService}
        workspaceClient={client}
        initialAuthSession={{ accessToken: 'tok', profile }}
      />,
    );

    expect(screen.getByText('Persistent workspace')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Workspace navigation' })).toBeInTheDocument();

    // 1. Run analysis and save into a new persistent project
    fireEvent.change(screen.getByLabelText(/^Client request$/i), {
      target: { value: 'Build a clean 5-page React website for our bakery.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Analyse/i }));

    const saveBtn = await screen.findByRole('button', { name: /Save to project/i });
    fireEvent.click(saveBtn);

    // Project workspace opens with Overview & Saved Analyses
    expect(await screen.findByText(/Saved analyses \(1\)/i)).toBeInTheDocument();

    // 2. Create v1 & v2 immutable versions and inspect comparison diff
    fireEvent.click(screen.getByRole('button', { name: /Versions \(0\)/i }));
    fireEvent.change(screen.getByLabelText(/Version description/i), {
      target: { value: 'Initial bakery brief' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save version snapshot/i }));
    expect(await screen.findByText('v1')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Version description/i), {
      target: { value: 'Follow-up checkpoint' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save version snapshot/i }));
    expect(await screen.findByText('v2')).toBeInTheDocument();
    expect(screen.getByText(/Compare versions \(by REQ-ID\)/i)).toBeInTheDocument();

    // 3. Generate a client share link
    fireEvent.click(screen.getByRole('button', { name: /Client Portal \(0\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Generate secure share link/i }));

    const linkCode = await screen.findByText(/\?portal=/i);
    const rawToken = decodeURIComponent(linkCode.textContent!.split('?portal=')[1]!);

    // 4. Open Client Portal standalone WITHOUT authentication
    const portalRender = render(<ClientPortalPage token={rawToken} workspaceClient={client} />);
    await waitFor(() =>
      expect(
        within(portalRender.container).getByText(/Confirmed requirements/i),
      ).toBeInTheDocument(),
    );
    expect(
      within(portalRender.container).queryByRole('navigation', { name: /Workspace navigation/i }),
    ).not.toBeInTheDocument();

    fireEvent.change(within(portalRender.container).getByLabelText(/Your name/i), {
      target: { value: 'Claire (Owner)' },
    });
    fireEvent.change(within(portalRender.container).getByLabelText(/Additional scope notes/i), {
      target: { value: 'Actually, we need 8 pages. Budget is $6,000.' },
    });
    fireEvent.click(
      within(portalRender.container).getByRole('button', { name: /Submit response/i }),
    );

    expect(
      await within(portalRender.container).findByText(/Response submitted for owner review/i),
    ).toBeInTheDocument();
    portalRender.unmount();

    // 5. Back in owner workspace: reload project collaboration tab, approve 1 & reject 1 (partial approval!)
    fireEvent.click(screen.getByRole('button', { name: /^Activity$/i }));
    fireEvent.click(screen.getByRole('button', { name: /All projects/i }));
    const openProjBtn = await screen.findByRole('button', { name: /^Open$/i });
    fireEvent.click(openProjBtn);

    const portalTab = await screen.findByRole('button', { name: /Client Portal \(1\)/i });
    fireEvent.click(portalTab);

    expect(await screen.findByText('Claire (Owner)')).toBeInTheDocument();
    const approveButtons = screen.getAllByRole('button', { name: /Select approve for/i });
    const rejectButtons = screen.getAllByRole('button', { name: /Select reject for/i });
    expect(approveButtons.length).toBeGreaterThanOrEqual(2);

    fireEvent.click(approveButtons[0]!);
    fireEvent.click(rejectButtons[1]!);

    fireEvent.click(screen.getByRole('button', { name: /Apply 2 reviewed decision\(s\)/i }));
    expect(
      await screen.findByText(/Applied decisions and created immutable brief v3/i),
    ).toBeInTheDocument();
  }, 15_000);
});
