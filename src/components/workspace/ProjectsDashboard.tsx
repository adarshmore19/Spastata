import { useState } from 'react';
import { Archive, Copy, FolderPlus, FolderOpen, Search, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { Project, ProjectStatus, ProjectType } from '@/lib/types';
import { cn } from '@/lib/utils';

export type ProjectFilterTab = 'all' | 'recent' | ProjectStatus;

interface ProjectsDashboardProps {
  projects: readonly Project[];
  loading: boolean;
  onCreateProject: (input: {
    name: string;
    description: string;
    projectType: ProjectType;
    clientName?: string;
    status: ProjectStatus;
  }) => Promise<void>;
  onOpenProject: (projectId: string) => void;
  onDuplicateProject: (projectId: string) => Promise<void>;
  onArchiveProject: (projectId: string) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
}

const FILTER_TABS: ReadonlyArray<{ id: ProjectFilterTab; label: string }> = [
  { id: 'all', label: 'All projects' },
  { id: 'recent', label: 'Recently updated' },
  { id: 'draft', label: 'Draft' },
  { id: 'active', label: 'Active' },
  { id: 'completed', label: 'Completed' },
  { id: 'archived', label: 'Archived' },
];

export function ProjectsDashboard({
  projects,
  loading,
  onCreateProject,
  onOpenProject,
  onDuplicateProject,
  onArchiveProject,
  onDeleteProject,
}: ProjectsDashboardProps) {
  const [filterTab, setFilterTab] = useState<ProjectFilterTab>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'updated' | 'created' | 'name'>('updated');
  const [showCreate, setShowCreate] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [clientName, setClientName] = useState('');
  const [projectType, setProjectType] = useState<ProjectType>('website');
  const [status, setStatus] = useState<ProjectStatus>('active');
  const [busy, setBusy] = useState(false);

  const filtered = [...projects]
    .filter((p) => {
      if (filterTab !== 'all' && filterTab !== 'recent' && p.status !== filterTab) {
        return false;
      }
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        (p.clientName ?? '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'created') return b.createdAt.localeCompare(a.createdAt);
      return b.updatedAt.localeCompare(a.updatedAt);
    });

  const visibleProjects = filterTab === 'recent' ? filtered.slice(0, 6) : filtered;

  async function handleCreateSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onCreateProject({
        name: name.trim(),
        description: description.trim(),
        projectType,
        clientName: clientName.trim() || undefined,
        status,
      });
      setName('');
      setDescription('');
      setClientName('');
      setShowCreate(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Projects dashboard" className="space-y-6">
      <div className="paper-sheet rounded-[4px] p-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <p className="font-mono-meta text-[11px] tracking-widest text-[var(--ink-tertiary)] uppercase">
              Mode B · Persistent Workspaces
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-medium tracking-tight text-[var(--ink-primary)]">
              Projects
            </h1>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Each workspace isolates analyses, traceable requirements, brief versions, and share
              links.
            </p>
          </div>

          <Button type="button" onClick={() => setShowCreate((prev) => !prev)}>
            <FolderPlus className="h-4 w-4" aria-hidden="true" />
            <span>{showCreate ? 'Close form' : 'New project'}</span>
          </Button>
        </div>

        {showCreate ? (
          <form
            onSubmit={(e) => void handleCreateSubmit(e)}
            className="mt-5 space-y-4 rounded-[2px] border border-[var(--border-strong)] bg-[var(--bg-canvas)]/70 p-4"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="new-proj-name" className="text-xs font-medium">
                  Project name
                </label>
                <Input
                  id="new-proj-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Acme Bakery Website"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="new-proj-type" className="text-xs font-medium">
                  Project type
                </label>
                <select
                  id="new-proj-type"
                  value={projectType}
                  onChange={(e) => setProjectType(e.target.value as ProjectType)}
                  className="h-9 w-full rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs"
                >
                  <option value="website">Website</option>
                  <option value="app">Application</option>
                  <option value="design">Design</option>
                  <option value="content">Content</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="new-proj-status" className="text-xs font-medium">
                  Initial status
                </label>
                <select
                  id="new-proj-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                  className="h-9 w-full rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs"
                >
                  <option value="draft">Draft</option>
                  <option value="active">Active</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="new-proj-client" className="text-xs font-medium">
                  Client name (optional)
                </label>
                <Input
                  id="new-proj-client"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="e.g. Sarah Jenkins"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="new-proj-desc" className="text-xs font-medium">
                  Summary description
                </label>
                <Textarea
                  id="new-proj-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Scope overview or client context..."
                  className="min-h-[64px]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowCreate(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={busy || !name.trim()}>
                {busy ? 'Creating...' : 'Create project'}
              </Button>
            </div>
          </form>
        ) : null}

        <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Filter projects by status"
            className="flex flex-wrap gap-1 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1"
          >
            {FILTER_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={filterTab === t.id}
                onClick={() => setFilterTab(t.id)}
                className={cn(
                  'cursor-pointer rounded-[2px] px-2.5 py-1 text-xs font-medium transition-colors',
                  filterTab === t.id
                    ? 'bg-[var(--ink-primary)] text-[var(--bg-surface)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-tertiary)]"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Search projects"
                placeholder="Search projects..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 w-52 pl-8 text-xs"
              />
            </div>

            <select
              aria-label="Sort projects"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'updated' | 'created' | 'name')}
              className="h-9 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 font-mono-meta text-xs"
            >
              <option value="updated">Sort: Last updated</option>
              <option value="created">Sort: Created date</option>
              <option value="name">Sort: Name</option>
            </select>
          </div>
        </div>

        {loading ? (
          <p className="mt-6 text-sm text-[var(--ink-secondary)]">Loading projects...</p>
        ) : visibleProjects.length === 0 ? (
          <div className="mt-6 rounded-[2px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-10 text-center">
            <p className="font-display text-lg text-[var(--ink-primary)]">No projects yet</p>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Create your first persistent workspace project or import an analysis from the
              Analyzer.
            </p>
            {!showCreate ? (
              <Button type="button" size="sm" className="mt-4" onClick={() => setShowCreate(true)}>
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Create project</span>
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="mt-5 divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
            {visibleProjects.map((project) => (
              <li
                key={project.id}
                className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenProject(project.id)}
                      className="cursor-pointer font-display text-lg font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] hover:underline"
                    >
                      {project.name}
                    </button>
                    <Badge variant={project.status === 'active' ? 'confirmed' : 'outline'}>
                      {project.status}
                    </Badge>
                    <Badge variant="outline">{project.projectType}</Badge>
                    {project.clientName ? (
                      <span className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
                        Client: {project.clientName}
                      </span>
                    ) : null}
                  </div>
                  {project.description ? (
                    <p className="line-clamp-2 text-sm text-[var(--ink-secondary)]">
                      {project.description}
                    </p>
                  ) : null}
                  <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)]">
                    Updated {new Date(project.updatedAt).toLocaleString()}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <Button type="button" size="sm" onClick={() => onOpenProject(project.id)}>
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Open</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void onDuplicateProject(project.id)}
                    aria-label={`Duplicate ${project.name}`}
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  {project.status !== 'archived' ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void onArchiveProject(project.id)}
                      aria-label={`Archive ${project.name}`}
                    >
                      <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void onDeleteProject(project.id)}
                    aria-label={`Delete ${project.name}`}
                  >
                    <Trash2
                      className="h-3.5 w-3.5 text-[var(--status-danger-fg)]"
                      aria-hidden="true"
                    />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
