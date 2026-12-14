import type {
  DeliverableItem,
  MissingDecision,
  ProjectBrief,
  ProjectType,
  Requirement,
} from './types';

export const TBC_PLACEHOLDER = 'To be confirmed';

const DELIVERABLE_CATEGORIES = new Set(['deliverable', 'deliverables', 'feature', 'output']);
const CONSTRAINT_CATEGORIES = new Set(['constraint', 'constraints', 'budget', 'technical']);
const OBJECTIVE_CATEGORIES = new Set(['objective', 'objectives', 'goal', 'goals']);
const RESPONSIBILITY_CATEGORIES = new Set([
  'responsibility',
  'responsibilities',
  'content',
  'owner',
]);
const TIMELINE_CATEGORIES = new Set(['timeline', 'deadline', 'schedule']);

/**
 * Generates an evidence-backed ProjectBrief strictly from Confirmed requirements.
 * Unconfirmed fields are always set to "To be confirmed".
 * Unclear and Missing items are never promoted into Confirmed facts.
 */
export function buildBriefFromAnalysis(
  projectType: ProjectType,
  requirements: readonly Requirement[],
  missingDecisions: readonly MissingDecision[],
): ProjectBrief {
  const confirmedItems = requirements.filter(
    (item) => item.classification === 'Confirmed' && item.approvalStatus !== 'Rejected',
  );
  const unclearItems = requirements.filter(
    (item) => item.classification === 'Unclear' && item.approvalStatus !== 'Rejected',
  );

  const deliverables = confirmedItems
    .filter((item) => DELIVERABLE_CATEGORIES.has(item.category.toLowerCase()))
    .map((item) => item.label);

  const constraints = confirmedItems
    .filter((item) => CONSTRAINT_CATEGORIES.has(item.category.toLowerCase()))
    .map((item) => item.label);

  const objectives = confirmedItems
    .filter((item) => OBJECTIVE_CATEGORIES.has(item.category.toLowerCase()))
    .map((item) => item.label);

  const responsibilities = confirmedItems
    .filter((item) => RESPONSIBILITY_CATEGORIES.has(item.category.toLowerCase()))
    .map((item) => item.label);

  const timelineItems = confirmedItems
    .filter((item) => TIMELINE_CATEGORIES.has(item.category.toLowerCase()))
    .map((item) => item.label);

  const overviewSeed = confirmedItems.find(
    (item) => item.category.toLowerCase() === 'overview' || item.category.toLowerCase() === 'scope',
  );

  const summary = overviewSeed
    ? overviewSeed.label
    : confirmedItems.length > 0
      ? `${confirmedItems.length} confirmed requirement(s) verified from the client request. Unconfirmed details remain "${TBC_PLACEHOLDER}".`
      : TBC_PLACEHOLDER;

  return {
    projectType,
    summary,
    objectives,
    deliverables,
    constraints,
    timeline: timelineItems.length > 0 ? timelineItems.join('; ') : TBC_PLACEHOLDER,
    responsibilities,
    confirmedItems,
    unclearItems,
    missingDecisions: [...missingDecisions],
  };
}

/**
 * Derives the interactive deliverables checklist from Confirmed requirements
 * and clearly distinguishes pending missing decisions.
 */
export function deriveDeliverablesFromAnalysis(
  requirements: readonly Requirement[],
  missingDecisions: readonly MissingDecision[],
): DeliverableItem[] {
  const confirmedDeliverables = requirements.filter(
    (item) =>
      item.classification === 'Confirmed' &&
      item.approvalStatus !== 'Rejected' &&
      DELIVERABLE_CATEGORIES.has(item.category.toLowerCase()),
  );

  const items: DeliverableItem[] = confirmedDeliverables.map((item) => ({
    id: `deliv-${item.id}`,
    title: item.label,
    completed: false,
    source: 'confirmed',
    relatedItemId: item.id,
  }));

  const pendingDeliverableDecisions = missingDecisions.filter(
    (decision) =>
      DELIVERABLE_CATEGORIES.has(decision.category.toLowerCase()) ||
      decision.label.toLowerCase().includes('deliverable') ||
      decision.label.toLowerCase().includes('definition of done'),
  );

  for (const decision of pendingDeliverableDecisions) {
    items.push({
      id: `deliv-pending-${decision.id}`,
      title: `${decision.label} (${TBC_PLACEHOLDER})`,
      completed: false,
      source: 'pending',
      relatedItemId: decision.id,
    });
  }

  return items;
}
