import { TBC_PLACEHOLDER } from './briefBuilder';
import type { ClientQuestion, DeliverableItem, ProjectBrief } from './types';

function formatListOrTbc(items: readonly string[], prefix = '- '): string {
  if (items.length === 0) {
    return `${prefix}${TBC_PLACEHOLDER}`;
  }
  return items.map((item) => `${prefix}${item}`).join('\n');
}

export function formatBriefAsPlainText(
  brief: ProjectBrief,
  deliverables: readonly DeliverableItem[],
  questions: readonly ClientQuestion[],
): string {
  const confirmedDeliverables = deliverables
    .filter((item) => item.source !== 'pending')
    .map((item) => `[${item.completed ? 'x' : ' '}] ${item.title}`);

  const lines: string[] = [
    `SPASTATA PROJECT BRIEF (${brief.projectType.toUpperCase()})`,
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
          .map((item) => `- ${item.label}${item.sourceQuote ? ` ("${item.sourceQuote}")` : ''}`)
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

  return lines.join('\n');
}

export function formatBriefAsMarkdown(
  brief: ProjectBrief,
  deliverables: readonly DeliverableItem[],
  questions: readonly ClientQuestion[],
): string {
  const confirmedDeliverables = deliverables
    .filter((item) => item.source !== 'pending')
    .map((item) => `- [${item.completed ? 'x' : ' '}] ${item.title}`);

  const sections: string[] = [
    `# Project Brief (${brief.projectType})`,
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
          .map((item) => `- **${item.label}** — Quote: \`"${item.sourceQuote ?? ''}"\``)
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

  return sections.join('\n');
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
