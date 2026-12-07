import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TBC_PLACEHOLDER } from '@/lib/briefBuilder';

interface EditableListSectionProps {
  idPrefix: string;
  title: string;
  items: readonly string[];
  emptyMessage?: string;
  addPlaceholder: string;
  onAdd: (value: string) => void;
  onUpdate: (index: number, value: string) => void;
  onRemove: (index: number) => void;
}

export function EditableListSection({
  idPrefix,
  title,
  items,
  emptyMessage = TBC_PLACEHOLDER,
  addPlaceholder,
  onAdd,
  onUpdate,
  onRemove,
}: EditableListSectionProps) {
  const [newItem, setNewItem] = useState('');

  function handleAdd(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = newItem.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setNewItem('');
  }

  return (
    <div className="space-y-2.5 print-break-inside-avoid">
      <h3 className="font-mono-meta text-xs font-medium tracking-wider text-[var(--ink-secondary)] uppercase">
        {title}
      </h3>

      {items.length === 0 ? (
        <p className="border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-meta text-xs text-[var(--ink-secondary)]">
          {emptyMessage}
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((item, index) => (
            <li key={`${idPrefix}-${index}`} className="flex items-center gap-2">
              <label htmlFor={`${idPrefix}-item-${index}`} className="sr-only">
                {title} item {index + 1}
              </label>
              <Input
                id={`${idPrefix}-item-${index}`}
                value={item}
                onChange={(e) => onUpdate(index, e.target.value)}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="no-print shrink-0 text-[var(--ink-tertiary)] hover:text-[var(--status-danger-fg)]"
                aria-label={`Remove ${item}`}
                onClick={() => onRemove(index)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={handleAdd} className="no-print flex items-center gap-2">
        <label htmlFor={`${idPrefix}-add`} className="sr-only">
          Add {title.toLowerCase()}
        </label>
        <Input
          id={`${idPrefix}-add`}
          value={newItem}
          onChange={(e) => setNewItem(e.target.value)}
          placeholder={addPlaceholder}
        />
        <Button type="submit" variant="outline" size="sm" className="h-10 px-3.5">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Add</span>
        </Button>
      </form>
    </div>
  );
}
