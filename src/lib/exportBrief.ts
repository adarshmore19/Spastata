import { renderLinesToPdfBytes, wrapTextLines, type PdfContentLine } from '@rules/specExporter';
import { TBC_PLACEHOLDER } from './briefBuilder';
import type {
  ClientQuestion,
  ContradictionFinding,
  DeliverableItem,
  ProjectBrief,
  Requirement,
  SessionBriefVersion,
} from './types';

function formatListOrTbc(items: readonly string[], prefix = '- '): string {
  if (items.length === 0) {
    return `${prefix}${TBC_PLACEHOLDER}`;
  }
  return items.map((item) => `${prefix}${item}`).join('\n');
}

export interface BriefExportOptions {
  title?: string;
  versions?: readonly SessionBriefVersion[];
  unclearRequirements?: readonly Requirement[];
  conflicts?: readonly ContradictionFinding[];
}

export function formatChangeLogLines(versions: readonly SessionBriefVersion[] = []): string[] {
  if (versions.length === 0) return [];
  return versions.map((v) => {
    const dateStamp = v.timestamp.slice(0, 19).replace('T', ' ');
    const roundLabel = v.sourceReplyRound === 0 ? 'Initial' : `Reply Round ${v.sourceReplyRound}`;
    return `Version ${v.versionNumber} (${roundLabel} · ${dateStamp}Z): ${v.changeSummary}`;
  });
}

export function formatBriefAsPlainText(
  brief: ProjectBrief,
  deliverables: readonly DeliverableItem[],
  questions: readonly ClientQuestion[],
  options: BriefExportOptions = {},
): string {
  const confirmedDeliverables = deliverables
    .filter((item) => item.source !== 'pending')
    .map((item) => `[${item.completed ? 'x' : ' '}] ${item.title}`);

  const latestVersion = options.versions?.[options.versions.length - 1];
  const changeLog = formatChangeLogLines(options.versions);

  const lines: string[] = [
    options.title
      ? `${options.title.toUpperCase()} (${brief.projectType.toUpperCase()})`
      : `SPASTATA PROJECT BRIEF (${brief.projectType.toUpperCase()})`,
    ...(latestVersion ? [`Version: v${latestVersion.versionNumber}`] : []),
    '='.repeat(48),
    '',
    'PROJECT OVERVIEW',
    brief.summary || TBC_PLACEHOLDER,
    '',
    'PROJECT OBJECTIVES',
    formatListOrTbc(brief.objectives),
    '',
    'CONFIRMED REQUIREMENTS',
    brief.confirmedItems.length > 0
      ? brief.confirmedItems
          .map(
            (item) =>
              `- [${item.id}] ${item.label}${item.sourceQuote ? ` ("${item.sourceQuote}")` : ''}`,
          )
          .join('\n')
      : `- ${TBC_PLACEHOLDER}`,
    '',
    'DELIVERABLES',
    confirmedDeliverables.length > 0
      ? confirmedDeliverables.join('\n')
      : formatListOrTbc(brief.deliverables),
    '',
    'CONSTRAINTS & TIMELINE',
    `Timeline: ${brief.timeline || TBC_PLACEHOLDER}`,
    formatListOrTbc(brief.constraints),
    '',
    'MISSING DECISIONS (TO BE CONFIRMED)',
    brief.missingDecisions.length > 0
      ? brief.missingDecisions
          .map((item) => `- ${item.label}: ${TBC_PLACEHOLDER} (${item.explanation})`)
          .join('\n')
      : '- None',
    '',
    'CLIENT QUESTIONS',
    questions.length > 0
      ? questions
          .map((q, idx) => `${idx + 1}. [${q.priority.toUpperCase()}] ${q.question}`)
          .join('\n')
      : '- None',
  ];

  if (changeLog.length > 0) {
    lines.push('', 'VERSION CHANGE LOG (APPROVED CHANGES ONLY)', ...changeLog.map((c) => `- ${c}`));
  }

  return lines.join('\n');
}

export function formatBriefAsMarkdown(
  brief: ProjectBrief,
  deliverables: readonly DeliverableItem[],
  questions: readonly ClientQuestion[],
  options: BriefExportOptions = {},
): string {
  const confirmedDeliverables = deliverables
    .filter((item) => item.source !== 'pending')
    .map((item) => `- [${item.completed ? 'x' : ' '}] ${item.title}`);

  const latestVersion = options.versions?.[options.versions.length - 1];
  const changeLog = formatChangeLogLines(options.versions);

  const sections: string[] = [
    `# ${options.title || `Project Brief (${brief.projectType})`}${latestVersion ? ` — Version ${latestVersion.versionNumber}` : ''}`,
    '',
    '## Project Overview',
    brief.summary || TBC_PLACEHOLDER,
    '',
    '## Project Objectives',
    formatListOrTbc(brief.objectives),
    '',
    '## Confirmed Requirements',
    brief.confirmedItems.length > 0
      ? brief.confirmedItems
          .map(
            (item) => `- **[${item.id}] ${item.label}** — Quote: \`"${item.sourceQuote ?? ''}"\``,
          )
          .join('\n')
      : `- ${TBC_PLACEHOLDER}`,
    '',
    '## Deliverables',
    confirmedDeliverables.length > 0
      ? confirmedDeliverables.join('\n')
      : formatListOrTbc(brief.deliverables),
    '',
    '## Constraints & Timeline',
    `- **Timeline:** ${brief.timeline || TBC_PLACEHOLDER}`,
    formatListOrTbc(brief.constraints),
    '',
    '## Missing Decisions',
    brief.missingDecisions.length > 0
      ? brief.missingDecisions
          .map((item) => `- **${item.label}:** ${TBC_PLACEHOLDER} — ${item.explanation}`)
          .join('\n')
      : '- None',
    '',
    '## Client Questions',
    questions.length > 0
      ? questions.map((q) => `- **[${q.priority.toUpperCase()}]** ${q.question}`).join('\n')
      : '- None',
  ];

  if (changeLog.length > 0) {
    sections.push('', '## Version Change Log', ...changeLog.map((c) => `- ${c}`));
  }

  return sections.join('\n');
}

/**
 * Generates a structured multi-page PDF 1.4 export of the current brief,
 * retaining requirement IDs, evidence quotes, contradictions, open questions, and approved change log.
 */
export function exportBriefToPdfBytes(
  brief: ProjectBrief,
  deliverables: readonly DeliverableItem[],
  questions: readonly ClientQuestion[],
  options: BriefExportOptions = {},
): Uint8Array {
  const latestVersion = options.versions?.[options.versions.length - 1];
  const title = options.title || `Spastata Project Brief (${brief.projectType.toUpperCase()})`;
  const versionLine = latestVersion
    ? `Version: v${latestVersion.versionNumber} | Updated: ${latestVersion.timestamp.slice(0, 10)}`
    : `Type: ${brief.projectType.toUpperCase()} | Generated: ${new Date().toISOString().slice(0, 10)}`;

  const unclearList = options.unclearRequirements ?? brief.unclearItems ?? [];
  const conflicts = options.conflicts ?? [];
  const confirmedDeliverables = deliverables.filter((item) => item.source !== 'pending');
  const changeLog = formatChangeLogLines(options.versions);

  const lines: PdfContentLine[] = [
    { text: title, bold: true },
    { text: versionLine },
    { text: '' },
    { text: '1. PROJECT SUMMARY', bold: true },
    ...wrapTextLines(brief.summary || TBC_PLACEHOLDER).map((text) => ({ text })),
    { text: '' },
    { text: '2. PROJECT OBJECTIVES', bold: true },
    ...(brief.objectives.length > 0
      ? brief.objectives.flatMap((obj) => wrapTextLines(`- ${obj}`).map((text) => ({ text })))
      : [{ text: `- ${TBC_PLACEHOLDER}` }]),
    { text: '' },
    { text: '3. CONFIRMED REQUIREMENTS (EVIDENCE-BACKED)', bold: true },
    ...(brief.confirmedItems.length > 0
      ? brief.confirmedItems.flatMap((item) => {
          const quotePart = item.sourceQuote ? ` | Evidence: "${item.sourceQuote}"` : '';
          const roundPart =
            item.confirmedInRound !== undefined && item.confirmedInRound > 0
              ? ` [Round ${item.confirmedInRound}]`
              : '';
          return wrapTextLines(`- [${item.id}]${roundPart} ${item.label}${quotePart}`).map(
            (text) => ({ text }),
          );
        })
      : [{ text: `- ${TBC_PLACEHOLDER}` }]),
    { text: '' },
    { text: '4. UNCLEAR REQUIREMENTS (NEEDS CLARIFICATION)', bold: true },
    ...(unclearList.length > 0
      ? unclearList.flatMap((item) =>
          wrapTextLines(
            `- [${item.id}] ${item.label}${item.sourceQuote ? ` | Quote: "${item.sourceQuote}"` : ''}`,
          ).map((text) => ({ text })),
        )
      : [{ text: '- None' }]),
    { text: '' },
    { text: '5. DELIVERABLES & CONSTRAINTS', bold: true },
    ...(confirmedDeliverables.length > 0
      ? confirmedDeliverables.flatMap((d) =>
          wrapTextLines(`- [${d.completed ? 'x' : ' '}] ${d.title}`).map((text) => ({ text })),
        )
      : formatListOrTbc(brief.deliverables)
          .split('\n')
          .flatMap((d) => wrapTextLines(d).map((text) => ({ text })))),
    ...wrapTextLines(`Timeline: ${brief.timeline || TBC_PLACEHOLDER}`).map((text) => ({ text })),
    ...brief.constraints.flatMap((c) => wrapTextLines(`- ${c}`).map((text) => ({ text }))),
    { text: '' },
    { text: '6. MISSING DECISIONS (TO BE CONFIRMED)', bold: true },
    ...(brief.missingDecisions.length > 0
      ? brief.missingDecisions.flatMap((m) =>
          wrapTextLines(`- [${m.id}] ${m.label}: ${TBC_PLACEHOLDER}`).map((text) => ({ text })),
        )
      : [{ text: '- None' }]),
  ];

  if (conflicts.length > 0) {
    lines.push({ text: '' }, { text: '7. DETECTED CONTRADICTIONS', bold: true });
    conflicts.forEach((conf) => {
      lines.push(
        ...wrapTextLines(
          `- [${conf.id} | ${conf.resolutionStatus}] "${conf.firstQuote}" vs "${conf.secondQuote}" — ${conf.explanation}`,
        ).map((text) => ({ text })),
      );
    });
  }

  lines.push(
    { text: '' },
    { text: `${conflicts.length > 0 ? '8' : '7'}. CLIENT CLARIFICATION QUESTIONS`, bold: true },
    ...(questions.length > 0
      ? questions.flatMap((q, idx) =>
          wrapTextLines(`${idx + 1}. [${q.id} | ${q.priority.toUpperCase()}] ${q.question}`).map(
            (text) => ({ text }),
          ),
        )
      : [{ text: '- None' }]),
  );

  if (changeLog.length > 0) {
    lines.push(
      { text: '' },
      { text: 'VERSION CHANGE LOG (APPROVED MERGES ONLY)', bold: true },
      ...changeLog.flatMap((entry) => wrapTextLines(`- ${entry}`).map((text) => ({ text }))),
    );
  }

  return renderLinesToPdfBytes(lines, `Spastata Brief (${brief.projectType})`);
}

export function downloadBinaryFile(bytes: Uint8Array, filename: string, mimeType: string): void {
  const safeCopy = new Uint8Array(bytes);
  const blob = new Blob([safeCopy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadMarkdownFile(content: string, filename = 'spastata-brief.md'): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadBriefPdfFile(
  brief: ProjectBrief,
  deliverables: readonly DeliverableItem[],
  questions: readonly ClientQuestion[],
  options: BriefExportOptions = {},
  filename = 'spastata-brief.pdf',
): void {
  const bytes = exportBriefToPdfBytes(brief, deliverables, questions, options);
  downloadBinaryFile(bytes, filename, 'application/pdf');
}
