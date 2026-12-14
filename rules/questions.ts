import type {
  ClientQuestion,
  ContradictionFinding,
  QuestionPriority,
  Requirement,
} from '../src/lib/types';
import type { MissingDetectionRecord } from './missingDecisions';

const PRIORITY_ORDER: Record<QuestionPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

function inferUnclearPriority(req: Requirement): QuestionPriority {
  const cat = req.category.toLowerCase();
  if (cat === 'timeline' || cat === 'scope') {
    return 'high';
  }
  return 'medium';
}

/**
 * Generates deduplicated, prioritized client questions from Unclear, Missing, and Conflict items.
 * Targets 5–8 high-value questions when many gaps exist while retaining high-priority blockers first.
 */
export function generateClientQuestions(
  requirements: readonly Requirement[],
  missingRecords: readonly MissingDetectionRecord[],
  maxQuestions = 8,
  conflicts: readonly ContradictionFinding[] = [],
): ClientQuestion[] {
  const candidates: Array<Omit<ClientQuestion, 'id'>> = [];
  const seenRelatedIds = new Set<string>();
  const seenQuestions = new Set<string>();

  for (const conflict of conflicts) {
    if (conflict.resolutionStatus !== 'unresolved') {
      continue;
    }
    const normalizedQ = conflict.recommendedQuestion.trim().toLowerCase();
    if (seenRelatedIds.has(conflict.id) || seenQuestions.has(normalizedQ)) {
      continue;
    }
    seenRelatedIds.add(conflict.id);
    seenQuestions.add(normalizedQ);

    candidates.push({
      question: conflict.recommendedQuestion,
      priority: conflict.severity === 'low' ? 'medium' : 'high',
      explanation: conflict.explanation,
      relatedItemId: conflict.id,
    });
  }

  for (const record of missingRecords) {
    const normalizedQ = record.suggestedQuestion.trim().toLowerCase();
    if (seenRelatedIds.has(record.decision.id) || seenQuestions.has(normalizedQ)) {
      continue;
    }
    seenRelatedIds.add(record.decision.id);
    seenQuestions.add(normalizedQ);

    candidates.push({
      question: record.suggestedQuestion,
      priority: record.decision.priority,
      explanation: record.decision.explanation,
      relatedItemId: record.decision.id,
    });
  }

  for (const req of requirements) {
    if (req.classification !== 'Unclear' || !req.suggestedClarification) {
      continue;
    }

    const questionText = req.sourceQuote
      ? `${req.suggestedClarification} (Regarding "${req.sourceQuote}")`
      : req.suggestedClarification;
    const normalizedQ = questionText.trim().toLowerCase();

    if (seenRelatedIds.has(req.id) || seenQuestions.has(normalizedQ)) {
      continue;
    }
    seenRelatedIds.add(req.id);
    seenQuestions.add(normalizedQ);

    candidates.push({
      question: questionText,
      priority: inferUnclearPriority(req),
      explanation: req.explanation,
      relatedItemId: req.id,
    });
  }

  candidates.sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);

  const capped = candidates.slice(0, maxQuestions);
  return capped.map((item, idx) => ({
    id: `q-${idx + 1}`,
    ...item,
  }));
}
