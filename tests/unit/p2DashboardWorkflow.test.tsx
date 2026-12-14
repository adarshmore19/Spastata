import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../../api/_auth';
import { InMemoryWorkspaceStore } from '../../api/_workspaceStore';
import { createTestWorkspaceClient } from './createTestWorkspaceClient';
import { ScopeIntelligenceDashboard } from '@/components/workspace/scope/ScopeIntelligenceDashboard';
import { analyzeRequest } from '../../rules/analyzer';
import { buildBriefFromAnalysis } from '@/lib/briefBuilder';

const USER: AuthenticatedUser = {
  id: 'scope-ui-user',
  email: 'lead@spastata.dev',
  displayName: 'Lead Architect',
};

describe('P2 Scope Intelligence Dashboard UI E2E', () => {
  it('supports baseline creation with confirmation, change detection, impact view, dependency traversal, approval, and report preview', async () => {
    const store = new InMemoryWorkspaceStore();
    await store.getOrCreateProfile(USER);
    const project = await store.createProject(USER, {
      name: 'Acme Store',
      description: 'Storefront scope tracking',
      projectType: 'website',
      status: 'active',
    });
    const analyzed = analyzeRequest(
      'Build a 5 page website with user registration and email notifications.',
      'website',
    );
    const saved = await store.saveAnalysis(USER, project.id, {
      title: 'Storefront v1',
      result: analyzed,
    });
    const v1 = await store.createVersion(USER, project.id, {
      analysisId: saved.id,
      description: 'Initial signed scope',
      approvalStatus: 'approved',
      briefSnapshot: buildBriefFromAnalysis(
        'website',
        analyzed.requirements,
        analyzed.missingDecisions,
      ),
      requirementSnapshot: analyzed.requirements,
      missingSnapshot: analyzed.missingDecisions,
      conflictSnapshot: [],
    });

    const onRefresh = vi.fn().mockResolvedValue(undefined);
    const onNotify = vi.fn();
    const client = createTestWorkspaceClient(store, USER);

    render(
      <ScopeIntelligenceDashboard
        projectId={project.id}
        accessToken="tok"
        workspaceClient={client}
        versions={[v1]}
        submissions={[]}
        activityEvents={[]}
        onWorkspaceRefresh={onRefresh}
        onNotify={onNotify}
      />,
    );

    // 1. Create & explicitly confirm approving baseline
    expect(await screen.findByText(/No approved scope baseline active yet/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Baseline name/i), {
      target: { value: 'Signed Launch Baseline' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create & approve baseline/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Confirm & approve baseline/i }));

    expect(
      await screen.findByRole('heading', { name: 'Signed Launch Baseline' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Approved Scope Baseline/i)).toBeInTheDocument();

    // 2. Analyze incoming change inside Review Queue tab
    fireEvent.click(screen.getByRole('tab', { name: /Review Queue/i }));
    fireEvent.change(screen.getByLabelText(/Incoming request or change text/i), {
      target: { value: 'Add online payment processing and an admin dashboard.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Analyze against baseline/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Add online payment processing and an admin dashboard/i),
      ).toBeInTheDocument();
    });

    // 3. Inspect Drift & Impact (unknown timeline & budget clearly explained)
    fireEvent.click(screen.getByRole('tab', { name: /Drift & Impact/i }));
    expect(await screen.findByText(/does not fabricate engineering hours/i)).toBeInTheDocument();
    expect(screen.getByText(/never invents pricing/i)).toBeInTheDocument();

    // 4. Inspect Dependency Graph (inferred payment dependencies shown)
    fireEvent.click(screen.getByRole('tab', { name: /Dependency Graph/i }));
    expect(await screen.findByText(/Dependency impact graph/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Proposed \/ Inferred/i).length).toBeGreaterThan(0);

    // 5. Approve proposal inside Review Queue -> triggers workspace version refresh
    fireEvent.click(screen.getByRole('tab', { name: /Review Queue/i }));
    const approveBtn = await screen.findByRole('button', { name: /^Approve$/i });
    fireEvent.click(approveBtn);
    await waitFor(() => expect(onRefresh).toHaveBeenCalled());

    // 6. Inspect Report & History
    fireEvent.click(screen.getByRole('tab', { name: /Report & History/i }));
    expect(
      await screen.findByRole('heading', { name: /Scope Intelligence Report/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Spastata Scope Intelligence Report: Acme Store/i)).toBeInTheDocument();
  });
});
