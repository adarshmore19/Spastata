import { Copy, Download, FileText, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  downloadMarkdownFile,
  formatBriefAsMarkdown,
  formatBriefAsPlainText,
} from '@/lib/exportBrief';
import type { ClientQuestion, DeliverableItem, ProjectBrief } from '@/lib/types';

interface ExportMenuProps {
  brief: ProjectBrief;
  deliverables: readonly DeliverableItem[];
  questions: readonly ClientQuestion[];
  onNotify: (title: string, tone?: 'default' | 'error') => void;
}

export function ExportMenu({ brief, deliverables, questions, onNotify }: ExportMenuProps) {
  async function copyToClipboard(content: string, label: string) {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(content);
      onNotify(`Copied ${label} to clipboard`);
    } catch {
      onNotify(`Could not copy ${label}. Please check browser clipboard permissions.`, 'error');
    }
  }

  function handleDownloadMarkdown() {
    const markdown = formatBriefAsMarkdown(brief, deliverables, questions);
    downloadMarkdownFile(markdown, `spastata-${brief.projectType}-brief.md`);
    onNotify('Downloaded Markdown brief (.md)');
  }

  return (
    <div
      role="toolbar"
      aria-label="Brief export actions"
      className="no-print flex flex-wrap items-center gap-2"
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          void copyToClipboard(
            formatBriefAsPlainText(brief, deliverables, questions),
            'plain text brief',
          )
        }
      >
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Copy plain text</span>
      </Button>

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          void copyToClipboard(
            formatBriefAsMarkdown(brief, deliverables, questions),
            'Markdown brief',
          )
        }
      >
        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Copy Markdown</span>
      </Button>

      <Button type="button" variant="outline" size="sm" onClick={handleDownloadMarkdown}>
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Export .md</span>
      </Button>

      <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Print</span>
      </Button>
    </div>
  );
}
