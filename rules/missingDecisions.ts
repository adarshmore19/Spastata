import type { ExtractedEntity, MissingDecision, ProjectType } from '../src/lib/types';
import { APP_CHECKLIST } from './checklists/app';
import { CONTENT_CHECKLIST } from './checklists/content';
import { DESIGN_CHECKLIST } from './checklists/design';
import { OTHER_CHECKLIST } from './checklists/other';
import type { ChecklistItem } from './checklists/types';
import { WEBSITE_CHECKLIST } from './checklists/website';

const CHECKLIST_MAP: Record<ProjectType, readonly ChecklistItem[]> = {
  website: WEBSITE_CHECKLIST,
  app: APP_CHECKLIST,
  design: DESIGN_CHECKLIST,
  content: CONTENT_CHECKLIST,
  other: OTHER_CHECKLIST,
};

export function getChecklistForProjectType(projectType: ProjectType): readonly ChecklistItem[] {
  return CHECKLIST_MAP[projectType];
}

export interface MissingDetectionRecord {
  decision: MissingDecision;
  suggestedQuestion: string;
}

/**
 * Evaluates a project-type checklist against originalText and extracted entities.
 * Returns MissingDecision records with sourceQuote: null for unanswered items only.
 */
export function detectMissingDecisionsWithTemplates(
  originalText: string,
  projectType: ProjectType,
  entities: readonly ExtractedEntity[],
): MissingDetectionRecord[] {
  const checklist = getChecklistForProjectType(projectType);
  const missing: MissingDetectionRecord[] = [];

  for (const item of checklist) {
    if (item.applicableWhen && !item.applicableWhen(originalText)) {
      continue;
    }

    const answeredByPattern = item.answeredPatterns.some((pattern) => pattern.test(originalText));
    const answeredByEntities = item.answeredByEntity ? item.answeredByEntity(entities) : false;

    if (answeredByPattern || answeredByEntities) {
      continue;
    }

    missing.push({
      decision: {
        id: item.id,
        category: item.category,
        classification: 'Missing',
        label: item.label,
        sourceQuote: null,
        explanation: item.explanation,
        priority: item.priority,
      },
      suggestedQuestion: item.suggestedQuestion,
    });
  }

  return missing;
}

export function detectMissingDecisions(
  originalText: string,
  projectType: ProjectType,
  entities: readonly ExtractedEntity[],
): MissingDecision[] {
  return detectMissingDecisionsWithTemplates(originalText, projectType, entities).map(
    (entry) => entry.decision,
  );
}
