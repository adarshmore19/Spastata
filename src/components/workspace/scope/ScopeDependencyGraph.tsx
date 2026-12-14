import { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, AlertTriangle, GitBranch, ShieldAlert } from 'lucide-react';
import { getDownstreamImpacts, getUpstreamDependencies } from '@rules/dependencyGraph';
import { Badge } from '@/components/ui/badge';
import type { DependencyImpactSnapshot } from '@/lib/types';
import { cn } from '@/lib/utils';

interface ScopeDependencyGraphProps {
  snapshot: DependencyImpactSnapshot | null;
}

type NodeFilter = 'all' | 'affected' | 'inferred' | 'unresolved';

export function ScopeDependencyGraph({ snapshot }: ScopeDependencyGraphProps) {
  const [filter, setFilter] = useState<NodeFilter>('all');
  const [selectedNodeId, setSelectedNodeId] = useState<string>(snapshot?.nodes[0]?.id ?? '');

  if (!snapshot || snapshot.nodes.length === 0) {
    return (
      <div className="paper-sheet rounded-[4px] border border-dashed border-[var(--border-strong)] p-8 text-center">
        <p className="font-display text-lg text-[var(--ink-primary)]">
          No dependency relationships mapped yet
        </p>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Approve a baseline or analyze scope changes to inspect upstream prerequisites, inferred
          dependencies, and broken downstream links.
        </p>
      </div>
    );
  }

  const filteredNodes = snapshot.nodes.filter((node) => {
    if (filter === 'affected') {
      return (
        node.state === 'affected' ||
        node.state === 'broken' ||
        snapshot.affectedRequirementIds.includes(node.id)
      );
    }
    if (filter === 'inferred') {
      return node.inferred;
    }
    if (filter === 'unresolved') {
      return node.state === 'unresolved' || snapshot.unresolvedDependencyIds.includes(node.id);
    }
    return true;
  });

  const activeNode =
    snapshot.nodes.find((n) => n.id === selectedNodeId) ?? filteredNodes[0] ?? snapshot.nodes[0]!;

  const upstream = getUpstreamDependencies(snapshot, activeNode.id);
  const downstream = getDownstreamImpacts(snapshot, activeNode.id);

  return (
    <div className="paper-sheet space-y-5 rounded-[4px] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <h3 className="font-display text-xl font-medium text-[var(--ink-primary)]">
            Dependency impact graph
          </h3>
          <p className="text-xs text-[var(--ink-secondary)]">
            Inspect existing dependencies, broken links from removals/modifications, and proposed
            inferred dependencies (never auto-confirmed).
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter dependency nodes">
          {(
            [
              { id: 'all', label: `All (${snapshot.nodes.length})` },
              {
                id: 'affected',
                label: `Affected / Broken (${snapshot.affectedRequirementIds.length + snapshot.brokenDependencyIds.length})`,
              },
              {
                id: 'inferred',
                label: `Inferred (${snapshot.nodes.filter((n) => n.inferred).length})`,
              },
              {
                id: 'unresolved',
                label: `Unresolved (${snapshot.unresolvedDependencyIds.length})`,
              },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={cn(
                'cursor-pointer rounded-[2px] border px-2.5 py-1 font-mono-meta text-[11px] transition-colors',
                filter === f.id
                  ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-surface)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-5">
          <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase">
            Select requirement or prerequisite node
          </p>
          <ul className="max-h-96 space-y-1.5 overflow-y-auto pr-1">
            {filteredNodes.map((node) => (
              <li key={node.id}>
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(node.id)}
                  className={cn(
                    'flex w-full cursor-pointer items-start justify-between gap-2 rounded-[2px] border p-2.5 text-left transition-colors',
                    activeNode.id === node.id
                      ? 'border-[var(--accent-primary)] bg-[var(--bg-surface)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]',
                  )}
                >
                  <div className="min-w-0">
                    <span className="font-mono-meta block text-[11px] text-[var(--ink-tertiary)]">
                      {node.id}
                    </span>
                    <span className="text-xs font-medium text-[var(--ink-primary)]">
                      {node.label}
                    </span>
                  </div>
                  <Badge
                    variant={
                      node.state === 'broken'
                        ? 'destructive'
                        : node.state === 'unresolved' || node.inferred
                          ? 'unclear'
                          : node.state === 'new' ||
                              node.state === 'modified' ||
                              node.state === 'affected'
                            ? 'confirmed'
                            : 'outline'
                    }
                  >
                    {node.inferred ? 'Proposed / Inferred' : node.state}
                  </Badge>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-4 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
            <div>
              <span className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
                Selected node: {activeNode.id}
              </span>
              <h4 className="font-display text-lg font-medium text-[var(--ink-primary)]">
                {activeNode.label}
              </h4>
            </div>
            <Badge variant={activeNode.state === 'broken' ? 'destructive' : 'outline'}>
              <GitBranch className="mr-1 h-3 w-3" aria-hidden="true" />
              {activeNode.inferred ? 'Inferred dependency' : activeNode.kind.replace('_', ' ')}
            </Badge>
          </div>

          <div className="space-y-3">
            <div>
              <p className="font-mono-meta flex items-center gap-1.5 text-[11px] text-[var(--ink-tertiary)] uppercase">
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                Upstream dependencies ({upstream.length})
              </p>
              {upstream.length === 0 ? (
                <p className="mt-1 text-xs text-[var(--ink-tertiary)]">
                  No upstream dependencies linked to this node.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {upstream.map(({ edge, node }) => (
                    <li
                      key={edge.id}
                      className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[var(--ink-primary)]">
                          {node?.id ?? edge.toId}: {node?.label ?? edge.toId}
                        </span>
                        <Badge
                          variant={
                            edge.status === 'broken'
                              ? 'destructive'
                              : edge.inferred || edge.status === 'unresolved'
                                ? 'unclear'
                                : 'confirmed'
                          }
                        >
                          {edge.status === 'broken' ? (
                            <AlertTriangle className="mr-1 h-3 w-3" aria-hidden="true" />
                          ) : edge.status === 'unresolved' ? (
                            <ShieldAlert className="mr-1 h-3 w-3" aria-hidden="true" />
                          ) : null}
                          {edge.inferred ? `inferred (${edge.status})` : edge.status}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--ink-secondary)]">{edge.note}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <p className="font-mono-meta flex items-center gap-1.5 text-[11px] text-[var(--ink-tertiary)] uppercase">
                <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                Downstream affected requirements ({downstream.length})
              </p>
              {downstream.length === 0 ? (
                <p className="mt-1 text-xs text-[var(--ink-tertiary)]">
                  No downstream requirements depend on this node.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {downstream.map(({ edge, node }) => (
                    <li
                      key={edge.id}
                      className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[var(--ink-primary)]">
                          {node?.id ?? edge.fromId}: {node?.label ?? edge.fromId}
                        </span>
                        <Badge variant={edge.status === 'broken' ? 'destructive' : 'outline'}>
                          {edge.relationship} ({edge.status})
                        </Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--ink-secondary)]">{edge.note}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
