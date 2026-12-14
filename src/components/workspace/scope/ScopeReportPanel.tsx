import { Copy, Download, FileText, Printer } from 'lucide-react';
import { formatScopeReportAsMarkdown } from '@rules/scopeReport';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { downloadMarkdownFile } from '@/lib/exportBrief';
import type { ActivityEvent, ScopeIntelligenceReport } from '@/lib/types';

interface ScopeReportPanelProps {
  report: ScopeIntelligenceReport;
  scopeEvents: readonly ActivityEvent[];
  onNotify: (msg: string, tone?: 'default' | 'error') => void;
}

export function ScopeReportPanel({ report, scopeEvents, onNotify }: ScopeReportPanelProps) {
  const markdown = formatScopeReportAsMarkdown(report);

  async function handleCopyMarkdown() {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(markdown);
      onNotify('Copied Scope Intelligence Report (Markdown)');
    } catch {
      onNotify('Unable to copy report to clipboard.', 'error');
    }
  }

  function handleDownload() {
    const slug = report.project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadMarkdownFile(markdown, `${slug || 'spastata'}-scope-report.md`);
    onNotify('Exported Scope Intelligence Report (.md)');
  }

  return (
    <div className="space-y-6">
      {/* Scope Audit History */}
      <div className="paper-sheet rounded-[4px] p-6">
        <h3 className="font-display text-lg font-medium text-[var(--ink-primary)]">
          Scope approval & change timeline ({report.approvalHistory.length + scopeEvents.length})
        </h3>
        {report.approvalHistory.length === 0 && scopeEvents.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--ink-tertiary)]">
            No baseline or scope change decisions recorded yet.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--border-hairline)]">
            {report.approvalHistory.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      item.decision === 'approved'
                        ? 'confirmed'
                        : item.decision === 'rejected'
                          ? 'destructive'
                          : 'unclear'
                    }
                  >
                    {item.decision}
                  </Badge>
                  <span className="font-mono-meta text-[var(--ink-tertiary)]">
                    {item.targetType} ({item.targetId.slice(0, 14)})
                  </span>
                  {item.note ? (
                    <span className="text-[var(--ink-primary)]">{item.note}</span>
                  ) : null}
                </div>
                <span className="font-mono-meta text-[11px] text-[var(--ink-tertiary)]">
                  {new Date(item.decidedAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Report Export & Preview */}
      <div className="paper-sheet rounded-[4px] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <h3 className="font-display text-xl font-medium text-[var(--ink-primary)]">
              Scope Intelligence Report
            </h3>
            <p className="text-xs text-[var(--ink-secondary)]">
              Audit-grade summary preserving verbatim quotes, REQ-XXX provenance, and explicit
              approvals.
            </p>
          </div>
          <div className="no-print flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleCopyMarkdown()}
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy Markdown</span>
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleDownload}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export .md</span>
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print / PDF</span>
            </Button>
          </div>
        </div>

        <div className="mt-4 space-y-3 text-sm">
          <div className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
            <p className="font-mono-meta flex items-center gap-1.5 text-[11px] text-[var(--ink-tertiary)] uppercase">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Recommended Actions
            </p>
            <ul className="mt-2 space-y-1 text-xs text-[var(--ink-primary)]">
              {report.recommendedActions.map((act, idx) => (
                <li key={idx}>• {act}</li>
              ))}
            </ul>
          </div>

          <pre className="max-h-[460px] overflow-auto rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 font-mono-meta text-xs leading-relaxed whitespace-pre-wrap text-[var(--ink-primary)]">
            {markdown}
          </pre>
        </div>
      </div>
    </div>
  );
}
