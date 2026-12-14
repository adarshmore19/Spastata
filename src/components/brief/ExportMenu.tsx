import { Copy, Download, FileDown, FileText, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { copyTextWithFallback } from '@/lib/answerSheet';
import {
  downloadBriefPdfFile,
  downloadMarkdownFile,
  formatBriefAsMarkdown,
  formatBriefAsPlainText,
} from '@/lib/exportBrief';
import type {
  ClientQuestion,
  ContradictionFinding,
  DeliverableItem,
  ProjectBrief,
  Requirement,
  SessionBriefVersion,
} from '@/lib/types';

interface ExportMenuProps {
  brief: ProjectBrief;
  deliverables: readonly DeliverableItem[];
  questions: readonly ClientQuestion[];
  versions?: readonly SessionBriefVersion[];
  unclearRequirements?: readonly Requirement[];
  conflicts?: readonly ContradictionFinding[];
  onNotify: (title: string, tone?: 'default' | 'error') => void;
}

export function ExportMenu({
  brief,
  deliverables,
  questions,
  versions = [],
  unclearRequirements,
  conflicts,
  onNotify,
}: ExportMenuProps) {
  const exportOptions = {
    versions,
    unclearRequirements,
    conflicts,
  };

  async function copyToClipboard(content: string, label: string) {
    const ok = await copyTextWithFallback(content);
    if (ok) {
      onNotify(`Copied ${label} to clipboard`);
    } else {
      onNotify(`Could not copy ${label}. Please check browser clipboard permissions.`, 'error');
    }
  }

  function handleDownloadMarkdown() {
    const markdown = formatBriefAsMarkdown(brief, deliverables, questions, exportOptions);
    downloadMarkdownFile(markdown, `spastata-${brief.projectType}-brief.md`);
    onNotify('Downloaded Markdown brief (.md)');
  }

  function handleDownloadPdf() {
    downloadBriefPdfFile(
      brief,
      deliverables,
      questions,
      exportOptions,
      `spastata-${brief.projectType}-brief.pdf`,
    );
    onNotify('Downloaded PDF brief (.pdf)');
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
            formatBriefAsPlainText(brief, deliverables, questions, exportOptions),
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
            formatBriefAsMarkdown(brief, deliverables, questions, exportOptions),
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

      <Button type="button" variant="outline" size="sm" onClick={handleDownloadPdf}>
        <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Export .pdf</span>
      </Button>

      <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Print</span>
      </Button>
    </div>
  );
}
