import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../../api/_auth';
import { InMemoryWorkspaceStore } from '../../api/_workspaceStore';
import { DocumentIntelligencePanel } from '@/components/workspace/documents/DocumentIntelligencePanel';
import { IntegrationsPanel } from '@/components/workspace/integrations/IntegrationsPanel';
import { SpecificationStudioPanel } from '@/components/workspace/specs/SpecificationStudioPanel';
import { createTestWorkspaceClient } from './createTestWorkspaceClient';

const USER: AuthenticatedUser = {
  id: 'final-ui-user',
  email: 'architect@spastata.dev',
  displayName: 'Principal Architect',
};

describe('Final Milestone UI Workflows (P3 Spec Studio, P4 Docs, P5 Integrations)', () => {
  it('supports Specification Studio generation, single-section editing & saving revision', async () => {
    const store = new InMemoryWorkspaceStore();
    await store.getOrCreateProfile(USER);
    const project = await store.createProject(USER, {
      name: 'Cloud Studio',
      description: 'Spec generation test',
      projectType: 'app',
      status: 'active',
    });
    const client = createTestWorkspaceClient(store, USER);
    const onNotify = vi.fn();

    render(
      <SpecificationStudioPanel
        project={project}
        accessToken="tok"
        workspaceClient={client}
        versions={[]}
        activeAnalysis={null}
        onNotify={onNotify}
      />,
    );

    expect(await screen.findByText(/No generated specifications yet/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Generate document/i }));

    expect(await screen.findByLabelText(/Specification document title/i)).toBeInTheDocument();
    const execTextarea = screen.getByLabelText(/Content for Executive Summary/i);
    fireEvent.change(execTextarea, { target: { value: 'Updated executive narrative.' } });
    fireEvent.click(screen.getByRole('button', { name: /Save revision/i }));

    await waitFor(() => expect(screen.getByText(/v2/i)).toBeInTheDocument());
  });

  it('supports Ephemeral Mode A Document Intelligence upload UI cleanly without persistence', async () => {
    const onAdopt = vi.fn();
    const onNotify = vi.fn();

    render(
      <DocumentIntelligencePanel
        mode="ephemeral"
        projectType="website"
        onAdoptExtractedRequest={onAdopt}
        onNotify={onNotify}
      />,
    );

    expect(screen.getByText(/Ephemeral Mode \(Not Stored\)/i)).toBeInTheDocument();
    const fileInput = screen.getByLabelText(/Upload client document/i);
    const mdFile = new File(['# Brief\nBuild 5 pages with Stripe checkout.'], 'brief.md', {
      type: 'text/markdown',
    });
    // Polyfill File.arrayBuffer if missing in older jsdom instances
    Object.defineProperty(mdFile, 'arrayBuffer', {
      value: async () =>
        new TextEncoder().encode('# Brief\nBuild 5 pages with Stripe checkout.').buffer,
    });

    fireEvent.change(fileInput, { target: { files: [mdFile] } });

    expect(await screen.findByRole('heading', { name: 'brief.md' })).toBeInTheDocument();
    expect(onAdopt).toHaveBeenCalled();
  });

  it('supports connecting and revoking integrations in IntegrationsPanel without leaking secret tokens', async () => {
    const store = new InMemoryWorkspaceStore();
    await store.getOrCreateProfile(USER);
    const project = await store.createProject(USER, {
      name: 'Tracker App',
      description: 'Integration test',
      projectType: 'app',
      status: 'active',
    });
    const client = createTestWorkspaceClient(store, USER);
    const onNotify = vi.fn();

    render(
      <IntegrationsPanel
        projectId={project.id}
        accessToken="tok"
        workspaceClient={client}
        onNotify={onNotify}
      />,
    );

    fireEvent.change(screen.getByLabelText(/GitHub handle or org/i), {
      target: { value: 'spastata-org' },
    });
    fireEvent.change(screen.getByLabelText(/Repository \(owner\/repo\)/i), {
      target: { value: 'spastata-org/core' },
    });
    fireEvent.change(screen.getByLabelText(/Scoped API Token/i), {
      target: { value: 'ghp_super_secret_value' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save connection/i }));

    expect(await screen.findByText(/spastata-org → spastata-org\/core/i)).toBeInTheDocument();
    expect(screen.queryByText(/ghp_super_secret_value/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Revoke/i }));
    await waitFor(() => expect(screen.getByText('disconnected')).toBeInTheDocument());
  });
});
