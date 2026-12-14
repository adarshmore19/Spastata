import { useState } from 'react';
import { Search, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { GlobalSearchResult } from '@/lib/types';

interface GlobalSearchBarProps {
  onSearch: (query: string) => Promise<GlobalSearchResult[]>;
  onSelectResult: (result: GlobalSearchResult) => void;
}

export function GlobalSearchBar({ onSearch, onSelectResult }: GlobalSearchBarProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GlobalSearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!query.trim()) {
      setResults([]);
      setOpen(false);
      return;
    }
    setSearching(true);
    try {
      const list = await onSearch(query.trim());
      setResults(list);
      setOpen(true);
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="relative">
      <form onSubmit={(e) => void handleSubmit(e)} className="flex items-center gap-1.5">
        <div className="relative flex-1">
          <Input
            aria-label="Global workspace search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search REQs, briefs, specs, docs..."
            className="h-8 w-44 pr-7 text-xs sm:w-56"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear global search"
              onClick={() => {
                setQuery('');
                setResults([]);
                setOpen(false);
              }}
              className="absolute top-1.5 right-2 text-[var(--ink-tertiary)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <Button type="submit" size="sm" variant="outline" disabled={searching} aria-label="Search">
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </form>

      {open ? (
        <div
          role="region"
          aria-label="Global search results"
          className="paper-sheet absolute right-0 z-40 mt-2 w-80 max-w-[90vw] rounded-[4px] border border-[var(--border-strong)] p-3 shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
            <span className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase">
              Search results ({results.length})
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              Close
            </button>
          </div>
          {results.length === 0 ? (
            <p className="py-4 text-center text-xs text-[var(--ink-tertiary)]">
              No permitted matches for &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <ul className="mt-2 max-h-72 space-y-1.5 overflow-y-auto">
              {results.map((r) => (
                <li key={`${r.kind}-${r.id}`}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectResult(r);
                      setOpen(false);
                    }}
                    className="w-full cursor-pointer rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 text-left text-xs hover:border-[var(--accent-primary)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--ink-primary)]">{r.title}</span>
                      <Badge variant="outline">{r.kind}</Badge>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-[var(--ink-secondary)]">
                      {r.projectName} • {r.snippet}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
