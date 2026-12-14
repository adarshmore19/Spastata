import { useState } from 'react';
import { Archive, Copy, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { Project, ProjectStatus, ProjectType } from '@/lib/types';

interface ProjectSettingsPanelProps {
  project: Project;
  onUpdateProject: (patch: {
    name?: string;
    description?: string;
    projectType?: ProjectType;
    clientName?: string | null;
    status?: ProjectStatus;
  }) => Promise<void>;
  onDuplicateProject: () => Promise<void>;
  onDeleteProject: () => Promise<void>;
}

export function ProjectSettingsPanel({
  project,
  onUpdateProject,
  onDuplicateProject,
  onDeleteProject,
}: ProjectSettingsPanelProps) {
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [clientName, setClientName] = useState(project.clientName ?? '');
  const [projectType, setProjectType] = useState<ProjectType>(project.projectType);
  const [status, setStatus] = useState<ProjectStatus>(project.status);
  const [busy, setBusy] = useState(false);

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await onUpdateProject({
        name: name.trim(),
        description: description.trim(),
        clientName: clientName.trim() ? clientName.trim() : null,
        projectType,
        status,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Project settings" className="mx-auto max-w-3xl space-y-6">
      <div className="paper-sheet rounded-[4px] p-6">
        <div className="border-b border-[var(--border-hairline)] pb-4">
          <p className="font-mono-meta text-[11px] tracking-widest text-[var(--ink-tertiary)] uppercase">
            Workspace Configuration
          </p>
          <h2 className="font-display mt-0.5 text-xl font-medium text-[var(--ink-primary)]">
            Project settings
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Changes save directly to your persistent PostgreSQL workspace. Brief versions stay
            immutable.
          </p>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="settings-proj-name" className="text-xs font-medium">
                Project name
              </label>
              <Input
                id="settings-proj-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="settings-proj-client" className="text-xs font-medium">
                Client name
              </label>
              <Input
                id="settings-proj-client"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="settings-proj-type" className="text-xs font-medium">
                Project type
              </label>
              <select
                id="settings-proj-type"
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
              <label htmlFor="settings-proj-status" className="text-xs font-medium">
                Project status
              </label>
              <select
                id="settings-proj-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                className="h-9 w-full rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs"
              >
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="completed">Completed</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="settings-proj-desc" className="text-xs font-medium">
              Description
            </label>
            <Textarea
              id="settings-proj-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="min-h-[84px]"
            />
          </div>

          <div className="flex flex-wrap justify-between gap-3 pt-2">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void onDuplicateProject()}
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Duplicate</span>
              </Button>
              {project.status !== 'archived' ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void onUpdateProject({ status: 'archived' })}
                >
                  <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Archive</span>
                </Button>
              ) : null}
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => void onDeleteProject()}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete project</span>
              </Button>
            </div>

            <Button type="submit" size="sm" disabled={busy || !name.trim()}>
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{busy ? 'Saving...' : 'Save project settings'}</span>
            </Button>
          </div>
        </form>
      </div>
    </section>
  );
}
