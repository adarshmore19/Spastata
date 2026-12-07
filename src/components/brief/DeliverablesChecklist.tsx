import { useState } from 'react';
import { Check, HelpCircle, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { DeliverableItem } from '@/lib/types';
import { cn } from '@/lib/utils';

interface DeliverablesChecklistProps {
  items: readonly DeliverableItem[];
  onToggle: (id: string) => void;
  onUpdateTitle: (id: string, title: string) => void;
  onAdd: (title: string) => void;
  onRemove: (id: string) => void;
}

export function DeliverablesChecklist({
  items,
  onToggle,
  onUpdateTitle,
  onAdd,
  onRemove,
}: DeliverablesChecklistProps) {
  const [newTitle, setNewTitle] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const actionableItems = items.filter((item) => item.source !== 'pending');
  const pendingItems = items.filter((item) => item.source === 'pending');
  const completedCount = actionableItems.filter((item) => item.completed).length;
  const progressPercent =
    actionableItems.length > 0 ? Math.round((completedCount / actionableItems.length) * 100) : 0;

  function handleAddSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setNewTitle('');
  }

  function startEdit(item: DeliverableItem) {
    setEditingId(item.id);
    setDraftTitle(item.title);
  }

  function saveEdit(id: string) {
    const trimmed = draftTitle.trim();
    if (!trimmed) return;
    onUpdateTitle(id, trimmed);
    setEditingId(null);
  }

  return (
    <section aria-label="Deliverables checklist" className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <aside className="paper-sheet space-y-5 rounded-[4px] p-6 lg:sticky lg:top-24 lg:col-span-4 lg:self-start">
        <div className="border-b border-[var(--border-hairline)] pb-4">
          <p className="font-mono-meta text-[11px] tracking-widest text-[var(--accent-primary)] uppercase">
            Scope Ledger
          </p>
          <h2 className="font-display mt-1 text-2xl font-medium tracking-tight text-[var(--ink-primary)]">
            Deliverables checklist
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
            Built only from Confirmed requirements. Unresolved items stay quarantined as pending.
          </p>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-baseline justify-between">
            <span className="font-mono-meta text-xs text-[var(--ink-secondary)] uppercase">
              Completion
            </span>
            <p className="font-mono-meta text-sm font-semibold text-[var(--ink-primary)]">
              {completedCount} of {actionableItems.length} completed
            </p>
          </div>
          <div className="h-1.5 w-full overflow-hidden bg-[var(--bg-subtle)]">
            <div
              className="h-full bg-[var(--accent-primary)] transition-[width] duration-200"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {pendingItems.length > 0 ? (
          <div className="space-y-2.5 border-t border-[var(--border-hairline)] pt-4">
            <h3 className="font-mono-meta text-[11px] tracking-wider text-[var(--ink-tertiary)] uppercase">
              Pending scope decisions ({pendingItems.length})
            </h3>
            <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
              {pendingItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-2 py-2.5 text-xs text-[var(--ink-secondary)]"
                >
                  <div className="flex items-start gap-2">
                    <HelpCircle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-tertiary)]"
                      aria-hidden="true"
                    />
                    <span>{item.title}</span>
                  </div>
                  <Badge variant="missing" className="shrink-0">
                    Pending
                  </Badge>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </aside>

      <div className="paper-sheet space-y-5 rounded-[4px] p-6 lg:col-span-8">
        {actionableItems.length === 0 ? (
          <p className="border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-6 text-sm text-[var(--ink-secondary)]">
            No confirmed deliverables yet. Add an item below or confirm deliverable scope with the
            client.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
            {actionableItems.map((item) => {
              const isEditing = editingId === item.id;
              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <input
                      id={`deliverable-check-${item.id}`}
                      type="checkbox"
                      checked={item.completed}
                      onChange={() => onToggle(item.id)}
                      className="h-4 w-4 cursor-pointer rounded-[2px] border-[var(--border-strong)] accent-[var(--accent-primary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                    />

                    {isEditing ? (
                      <div className="flex flex-1 items-center gap-2">
                        <label htmlFor={`deliverable-edit-${item.id}`} className="sr-only">
                          Edit deliverable title
                        </label>
                        <Input
                          id={`deliverable-edit-${item.id}`}
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                        />
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => saveEdit(item.id)}
                          aria-label="Save deliverable"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setEditingId(null)}
                          aria-label="Cancel editing deliverable"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    ) : (
                      <label
                        htmlFor={`deliverable-check-${item.id}`}
                        className={cn(
                          'cursor-pointer text-base font-medium transition-colors',
                          item.completed
                            ? 'text-[var(--ink-tertiary)] line-through'
                            : 'text-[var(--ink-primary)]',
                        )}
                      >
                        {item.title}
                      </label>
                    )}
                  </div>

                  {!isEditing ? (
                    <div className="no-print flex items-center gap-2">
                      <Badge variant={item.source === 'confirmed' ? 'confirmed' : 'outline'}>
                        {item.source === 'confirmed' ? 'Confirmed' : 'Added'}
                      </Badge>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Edit ${item.title}`}
                        onClick={() => startEdit(item)}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove ${item.title}`}
                        onClick={() => onRemove(item.id)}
                      >
                        <Trash2
                          className="h-3.5 w-3.5 text-[var(--ink-tertiary)] hover:text-[var(--status-danger-fg)]"
                          aria-hidden="true"
                        />
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}

        <form onSubmit={handleAddSubmit} className="no-print flex items-center gap-2.5 pt-2">
          <label htmlFor="new-deliverable-input" className="sr-only">
            Add deliverable item
          </label>
          <Input
            id="new-deliverable-input"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Add a deliverable item..."
          />
          <Button type="submit" variant="outline" className="shrink-0">
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add item</span>
          </Button>
        </form>
      </div>
    </section>
  );
}
