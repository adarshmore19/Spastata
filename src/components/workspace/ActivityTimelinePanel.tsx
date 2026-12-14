import { Activity } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { ActivityEvent, ActivityEventType } from '@/lib/types';

interface ActivityTimelinePanelProps {
  events: readonly ActivityEvent[];
  title?: string;
}

const EVENT_LABELS: Record<ActivityEventType, string> = {
  project_created: 'Project created',
  project_updated: 'Project updated',
  project_duplicated: 'Project duplicated',
  project_archived: 'Project archived',
  analysis_completed: 'Analysis saved',
  analysis_deleted: 'Analysis deleted',
  requirement_added: 'Requirement added',
  requirement_edited: 'Requirement edited',
  requirement_approved: 'Requirement approved',
  requirement_rejected: 'Requirement rejected',
  conflict_resolved: 'Conflict decision recorded',
  client_question_submitted: 'Client question sent',
  client_response_received: 'Client response received',
  client_change_reviewed: 'Client changes reviewed',
  brief_version_created: 'Brief version created',
  share_link_generated: 'Share link generated',
  share_link_revoked: 'Share link revoked',
  scope_baseline_created: 'Scope baseline created',
  scope_baseline_approved: 'Scope baseline approved',
  scope_baseline_rejected: 'Scope baseline rejected',
  scope_baseline_superseded: 'Scope baseline superseded',
  scope_change_analyzed: 'Scope change analyzed',
  scope_proposal_reviewed: 'Scope change proposal reviewed',
  specification_generated: 'Specification generated',
  specification_updated: 'Specification updated',
  document_uploaded: 'Document ingested',
  document_deleted: 'Document deleted',
  integration_connected: 'Integration connected',
  integration_synced: 'Integration synchronized',
  integration_revoked: 'Integration revoked',
};

export function ActivityTimelinePanel({
  events,
  title = 'Activity timeline',
}: ActivityTimelinePanelProps) {
  return (
    <section aria-label={title} className="paper-sheet rounded-[4px] p-6">
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-4">
        <div>
          <p className="font-mono-meta text-[11px] tracking-widest text-[var(--ink-tertiary)] uppercase">
            Append-Only Audit Log
          </p>
          <h2 className="font-display mt-0.5 text-xl font-medium text-[var(--ink-primary)]">
            {title}
          </h2>
        </div>
        <Badge variant="outline">{events.length} events</Badge>
      </div>

      {events.length === 0 ? (
        <div className="mt-5 rounded-[2px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-8 text-center text-sm text-[var(--ink-secondary)]">
          No recorded workspace events yet.
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--border-hairline)]">
          {events.map((ev) => {
            const metaEntries = Object.entries(ev.metadata);
            return (
              <li
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <Activity
                    className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                    aria-hidden="true"
                  />
                  <Badge variant="outline">{EVENT_LABELS[ev.eventType]}</Badge>
                  <span className="font-medium text-[var(--ink-primary)]">{ev.actor}</span>
                  {metaEntries.map(([k, v]) => (
                    <span
                      key={k}
                      className="font-mono-meta rounded-[2px] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--ink-secondary)]"
                    >
                      {k}: {String(v)}
                    </span>
                  ))}
                </div>
                <span className="font-mono-meta text-[11px] text-[var(--ink-tertiary)]">
                  {new Date(ev.createdAt).toLocaleString()}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
