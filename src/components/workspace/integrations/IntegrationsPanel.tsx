import { useCallback, useEffect, useState } from 'react';
import { Bell, ExternalLink, Link2, PlugZap, RefreshCw, Send, Shield, Unplug } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type {
  ExternalIssueLink,
  IntegrationConnection,
  IntegrationProvider,
  SlackNotificationPrefs,
  SpecificationDocument,
} from '@/lib/types';
import type { WorkspaceClient } from '@/services/workspaceClient';

interface IntegrationsPanelProps {
  projectId: string;
  accessToken: string;
  workspaceClient: WorkspaceClient;
  onNotify: (msg: string, tone?: 'default' | 'error') => void;
}

const PROVIDER_META: Record<
  IntegrationProvider,
  { label: string; resourceLabel: string; identityLabel: string }
> = {
  github: {
    label: 'GitHub Issues',
    resourceLabel: 'Repository (owner/repo)',
    identityLabel: 'GitHub handle or org',
  },
  jira: {
    label: 'Jira Cloud',
    resourceLabel: 'Jira project key (e.g. SPA)',
    identityLabel: 'Atlassian site HTTPS URL',
  },
  linear: {
    label: 'Linear',
    resourceLabel: 'Linear team ID',
    identityLabel: 'Linear workspace name',
  },
  slack: {
    label: 'Slack Notifications',
    resourceLabel: 'Channel ID (e.g. C0123456)',
    identityLabel: 'Slack workspace name',
  },
};

export function IntegrationsPanel({
  projectId,
  accessToken,
  workspaceClient,
  onNotify,
}: IntegrationsPanelProps) {
  const [connections, setConnections] = useState<IntegrationConnection[]>([]);
  const [issueLinks, setIssueLinks] = useState<ExternalIssueLink[]>([]);
  const [specs, setSpecs] = useState<SpecificationDocument[]>([]);

  const [provider, setProvider] = useState<IntegrationProvider>('github');
  const [accountIdentity, setAccountIdentity] = useState('');
  const [externalResourceId, setExternalResourceId] = useState('');
  const [secretToken, setSecretToken] = useState('');
  const [slackPrefs, setSlackPrefs] = useState<SlackNotificationPrefs>({
    clientResponses: true,
    pendingApprovals: true,
    approvedScopeChanges: true,
    briefVersions: true,
    projectUpdates: false,
  });

  const [selectedIntegrationId, setSelectedIntegrationId] = useState('');
  const [selectedSpecId, setSelectedSpecId] = useState('');
  const [selectedStoryIds, setSelectedStoryIds] = useState<string[]>([]);
  const [confirmPush, setConfirmPush] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadState = useCallback(async () => {
    try {
      const [intState, specList] = await Promise.all([
        workspaceClient.listIntegrations(accessToken, projectId),
        workspaceClient.listSpecifications(accessToken, projectId),
      ]);
      setConnections(intState.connections);
      setIssueLinks(intState.issueLinks);
      setSpecs(specList);

      const firstTracker = intState.connections.find(
        (c) => c.status === 'connected' && c.provider !== 'slack',
      );
      if (firstTracker) setSelectedIntegrationId((p) => p || firstTracker.id);
      if (specList[0]) setSelectedSpecId((p) => p || specList[0]!.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load integrations', 'error');
    }
  }, [accessToken, onNotify, projectId, workspaceClient]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  async function handleConnect(event: React.FormEvent) {
    event.preventDefault();
    if (!accountIdentity.trim() || !externalResourceId.trim() || !secretToken.trim()) return;
    setBusy(true);
    try {
      const conn = await workspaceClient.connectIntegration(accessToken, {
        projectId,
        provider,
        accountIdentity: accountIdentity.trim(),
        externalResourceId: externalResourceId.trim(),
        secretToken: secretToken.trim(),
        notificationPrefs: provider === 'slack' ? slackPrefs : undefined,
      });
      setSecretToken('');
      setAccountIdentity('');
      setExternalResourceId('');
      await loadState();
      onNotify(
        `Connected ${PROVIDER_META[conn.provider].label} securely (token stored server-side)`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Connection failed', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(id: string) {
    setBusy(true);
    try {
      await workspaceClient.revokeIntegration(accessToken, id);
      await loadState();
      onNotify('Integration revoked and credential deleted');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Revocation failed', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handlePushStories() {
    if (!selectedIntegrationId || !selectedSpecId || selectedStoryIds.length === 0) return;
    setBusy(true);
    try {
      const outcome = await workspaceClient.pushStoriesToIntegration(accessToken, {
        projectId,
        integrationId: selectedIntegrationId,
        specId: selectedSpecId,
        storyIds: selectedStoryIds,
        confirmedPush: true,
      });
      setConfirmPush(false);
      setSelectedStoryIds([]);
      await loadState();
      onNotify(
        `Created ${outcome.createdLinks.length} issue(s)${outcome.skippedDuplicates.length ? `, skipped ${outcome.skippedDuplicates.length} duplicate(s)` : ''}`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Issue creation failed', 'error');
    } finally {
      setBusy(false);
    }
  }

  const activeSpec = specs.find((s) => s.id === selectedSpecId);
  const approvedStories = (activeSpec?.userStories ?? []).filter(
    (s) => s.approvalStatus === 'Approved',
  );
  const activeTrackers = connections.filter(
    (c) => c.status === 'connected' && c.provider !== 'slack',
  );
  const slackConn = connections.find((c) => c.provider === 'slack' && c.status === 'connected');

  return (
    <section aria-label="External Integrations" className="space-y-6">
      {/* Connect Integration Form */}
      <div className="paper-sheet rounded-[4px] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <h2 className="font-display text-xl font-medium text-[var(--ink-primary)]">
              External Integrations
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Connect GitHub, Jira, Linear, or Slack optionally. Tokens are AES-256-GCM encrypted
              server-side and never returned to or stored in your browser.
            </p>
          </div>
          <Badge variant="confirmed">
            <Shield className="mr-1 h-3 w-3" aria-hidden="true" />
            Explicit approval required before writes
          </Badge>
        </div>

        <form
          onSubmit={(e) => void handleConnect(e)}
          className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4"
        >
          <div className="space-y-1">
            <label htmlFor="int-provider" className="text-xs font-medium">
              Provider
            </label>
            <select
              id="int-provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value as IntegrationProvider)}
              className="h-9 w-full rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs"
            >
              <option value="github">GitHub</option>
              <option value="jira">Jira Cloud</option>
              <option value="linear">Linear</option>
              <option value="slack">Slack</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="int-identity" className="text-xs font-medium">
              {PROVIDER_META[provider].identityLabel}
            </label>
            <Input
              id="int-identity"
              value={accountIdentity}
              onChange={(e) => setAccountIdentity(e.target.value)}
              placeholder={provider === 'jira' ? 'https://your-site.atlassian.net' : 'org-handle'}
              required
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="int-resource" className="text-xs font-medium">
              {PROVIDER_META[provider].resourceLabel}
            </label>
            <Input
              id="int-resource"
              value={externalResourceId}
              onChange={(e) => setExternalResourceId(e.target.value)}
              placeholder={provider === 'github' ? 'owner/repo' : 'KEY-or-ID'}
              required
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="int-token" className="text-xs font-medium">
              {provider === 'slack' ? 'Webhook HTTPS URL / Bot Token' : 'Scoped API Token'}
            </label>
            <Input
              id="int-token"
              type="password"
              value={secretToken}
              onChange={(e) => setSecretToken(e.target.value)}
              placeholder="Encrypted server-side"
              required
            />
          </div>

          {provider === 'slack' ? (
            <div className="flex flex-wrap items-center gap-4 text-xs md:col-span-4">
              {(
                [
                  { key: 'clientResponses', label: 'Client responses' },
                  { key: 'pendingApprovals', label: 'Pending approvals' },
                  { key: 'approvedScopeChanges', label: 'Approved scope changes' },
                  { key: 'briefVersions', label: 'Brief versions' },
                ] as const
              ).map((pref) => (
                <label key={pref.key} className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={slackPrefs[pref.key]}
                    onChange={(e) =>
                      setSlackPrefs((prev) => ({ ...prev, [pref.key]: e.target.checked }))
                    }
                  />
                  <span>{pref.label}</span>
                </label>
              ))}
            </div>
          ) : null}

          <div className="md:col-span-4 flex justify-end">
            <Button type="submit" disabled={busy}>
              <PlugZap className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save connection</span>
            </Button>
          </div>
        </form>
      </div>

      {/* Connected Services */}
      <div className="paper-sheet space-y-3 rounded-[4px] p-6">
        <h3 className="font-display text-lg font-medium text-[var(--ink-primary)]">
          Connected services ({connections.length})
        </h3>
        {connections.length === 0 ? (
          <p className="text-sm text-[var(--ink-secondary)]">
            No external integrations connected. Spastata works completely standalone without
            external tools.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border-hairline)]">
            {connections.map((conn) => (
              <li
                key={conn.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-[var(--ink-primary)]">
                      {PROVIDER_META[conn.provider].label}
                    </span>
                    <Badge
                      variant={
                        conn.status === 'connected'
                          ? 'confirmed'
                          : conn.status === 'error'
                            ? 'destructive'
                            : 'outline'
                      }
                    >
                      {conn.status}
                    </Badge>
                    <Badge variant="outline">Sync: {conn.syncStatus}</Badge>
                  </div>
                  <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)]">
                    {conn.accountIdentity} → {conn.externalResourceId}
                    {conn.lastSyncAt
                      ? ` • Last synced: ${new Date(conn.lastSyncAt).toLocaleString()}`
                      : ''}
                  </p>
                  {conn.errorMessage ? (
                    <p className="text-[var(--status-danger-fg)]">{conn.errorMessage}</p>
                  ) : null}
                </div>

                {conn.status === 'connected' ? (
                  <div className="flex flex-wrap gap-2">
                    {conn.provider === 'slack' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={async () => {
                          try {
                            await workspaceClient.sendSlackUpdate(accessToken, {
                              projectId,
                              eventTitle: 'Project Status Summary',
                              summaryText:
                                'Scope baseline and specification workspace status check triggered.',
                            });
                            onNotify('Sent sanitized Slack summary');
                          } catch (err) {
                            onNotify(
                              err instanceof Error ? err.message : 'Slack update failed',
                              'error',
                            );
                          }
                        }}
                      >
                        <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Send Slack summary</span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={async () => {
                          await workspaceClient.syncIntegrationStatuses(accessToken, conn.id);
                          await loadState();
                          onNotify(`Synced ${PROVIDER_META[conn.provider].label}`);
                        }}
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Sync statuses</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void handleRevoke(conn.id)}
                    >
                      <Unplug className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Revoke</span>
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {slackConn ? (
          <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)]">
            Slack notifications send high-level milestone summaries only (raw confidential client
            text is excluded).
          </p>
        ) : null}
      </div>

      {/* Push Approved Stories -> GitHub / Jira / Linear */}
      {activeTrackers.length > 0 && specs.length > 0 ? (
        <div className="paper-sheet space-y-4 rounded-[4px] p-6">
          <h3 className="font-display text-lg font-medium text-[var(--ink-primary)]">
            Create external issues from Approved User Stories
          </h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <select
              aria-label="Target integration tracker"
              value={selectedIntegrationId}
              onChange={(e) => setSelectedIntegrationId(e.target.value)}
              className="h-9 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs"
            >
              {activeTrackers.map((t) => (
                <option key={t.id} value={t.id}>
                  {PROVIDER_META[t.provider].label} ({t.externalResourceId})
                </option>
              ))}
            </select>
            <select
              aria-label="Source specification with stories"
              value={selectedSpecId}
              onChange={(e) => {
                setSelectedSpecId(e.target.value);
                setSelectedStoryIds([]);
              }}
              className="h-9 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs"
            >
              {specs.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.userStories.filter((u) => u.approvalStatus === 'Approved').length}{' '}
                  approved stories)
                </option>
              ))}
            </select>
          </div>

          {approvedStories.length === 0 ? (
            <p className="text-xs text-[var(--ink-secondary)]">
              No approved user stories in this specification. Unapproved stories are blocked from
              external issue creation.
            </p>
          ) : (
            <ul className="space-y-2">
              {approvedStories.map((story) => (
                <li
                  key={story.storyId}
                  className="flex items-start gap-2 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-xs"
                >
                  <input
                    type="checkbox"
                    aria-label={`Select ${story.storyId}`}
                    checked={selectedStoryIds.includes(story.storyId)}
                    onChange={(e) =>
                      setSelectedStoryIds((prev) =>
                        e.target.checked
                          ? [...prev, story.storyId]
                          : prev.filter((id) => id !== story.storyId),
                      )
                    }
                  />
                  <div>
                    <p className="font-medium text-[var(--ink-primary)]">
                      <span className="font-mono-meta">{story.storyId}</span> (
                      {story.sourceRequirementIds.join(', ')}) — {story.statement}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {confirmPush ? (
            <div className="space-y-2 rounded-[2px] border border-[var(--status-unclear-border)] bg-[var(--status-unclear-bg)] p-3 text-xs text-[var(--status-unclear-fg)]">
              <p>
                Confirm creating {selectedStoryIds.length} issue(s) with REQ-XXX provenance and
                acceptance criteria in external tracker? Duplicates are skipped automatically.
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handlePushStories()}
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Confirm & create issues</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirmPush(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              disabled={busy || selectedStoryIds.length === 0}
              onClick={() => setConfirmPush(true)}
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Push selected stories ({selectedStoryIds.length})</span>
            </Button>
          )}
        </div>
      ) : null}

      {/* Linked External Issues */}
      {issueLinks.length > 0 ? (
        <div className="paper-sheet space-y-2 rounded-[4px] p-6">
          <h3 className="font-display flex items-center gap-2 text-lg font-medium text-[var(--ink-primary)]">
            <Link2 className="h-4 w-4" aria-hidden="true" />
            <span>Linked external issues ({issueLinks.length})</span>
          </h3>
          <ul className="divide-y divide-[var(--border-hairline)]">
            {issueLinks.map((link) => (
              <li
                key={link.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div>
                  <span className="font-mono-meta font-medium">{link.externalIssueKey}</span>{' '}
                  <span className="text-[var(--ink-primary)]">{link.title}</span>{' '}
                  <Badge variant="outline">{link.status}</Badge>
                </div>
                <a
                  href={link.externalIssueUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[var(--accent-primary)] hover:underline"
                >
                  <span>Open in {link.provider}</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
