import type {
  MissingDecision,
  ProjectType,
  ReplyMergeProposal,
  Requirement,
} from '../src/lib/types';
import { analyzeRequest } from './analyzer';
import { deduplicateRequirements } from './deduplicate';
import { detectMissingDecisionsWithTemplates } from './missingDecisions';

function extractTopicSignature(req: Requirement): string | null {
  const prefixMatch =
    /^(Explicit\s+[a-z]+\s+count|Budget\/amount stated|Target date stated|Timeframe stated):/i.exec(
      req.label,
    );
  if (prefixMatch?.[1]) {
    return prefixMatch[1].toLowerCase();
  }
  if (req.category === 'responsibility' && /content|copy|asset|photo/i.test(req.label)) {
    return 'content-responsibility';
  }
  return null;
}

function findMatchingMissingIds(
  req: Requirement,
  resolvedMissingPool: readonly MissingDecision[],
): string[] {
  const labelLower = req.label.toLowerCase();
  return resolvedMissingPool
    .filter((miss) => {
      if (miss.category.toLowerCase() === req.category.toLowerCase()) {
        return true;
      }
      if (labelLower.includes('pages') && miss.id.endsWith('-pages')) {
        return true;
      }
      if (
        (labelLower.includes('content') || labelLower.includes('copy')) &&
        miss.id.endsWith('-content')
      ) {
        return true;
      }
      return false;
    })
    .map((m) => m.id);
}

/**
 * Analyses a follow-up client reply independently and produces pending merge proposals
 * (including contradiction comparisons) requiring explicit user approval.
 */
export function analyzeClientReply(
  replyText: string,
  projectType: ProjectType,
  existingRequirements: readonly Requirement[],
  existingMissingDecisions: readonly MissingDecision[],
): ReplyMergeProposal[] {
  if (!replyText.trim()) {
    return [];
  }

  const replyAnalysis = analyzeRequest(replyText, projectType);
  const replyMissing = detectMissingDecisionsWithTemplates(
    replyText,
    projectType,
    replyAnalysis.extractedEntities,
  );
  const stillMissingIds = new Set(replyMissing.map((entry) => entry.decision.id));
  const resolvedMissingPool = existingMissingDecisions.filter(
    (decision) => !stillMissingIds.has(decision.id),
  );

  const proposals: ReplyMergeProposal[] = [];
  let seq = 1;

  for (const incoming of replyAnalysis.requirements) {
    const incomingQuoteLower = (incoming.sourceQuote ?? '').trim().toLowerCase();
    const isExactDuplicate = existingRequirements.some(
      (existing) =>
        (existing.sourceQuote ?? '').trim().toLowerCase() === incomingQuoteLower &&
        existing.classification === incoming.classification,
    );
    if (isExactDuplicate) {
      continue;
    }

    const incomingTopic = extractTopicSignature(incoming);
    const contradicting = incomingTopic
      ? existingRequirements.find(
          (existing) =>
            existing.classification === 'Confirmed' &&
            incoming.classification === 'Confirmed' &&
            extractTopicSignature(existing) === incomingTopic &&
            (existing.sourceQuote ?? '').trim().toLowerCase() !== incomingQuoteLower,
        )
      : undefined;

    const resolvesMissingIds =
      incoming.classification === 'Confirmed'
        ? findMatchingMissingIds(incoming, resolvedMissingPool)
        : [];

    const uniqueId = `reply-prop-${seq++}`;
    const proposedRequirement: Requirement = {
      ...incoming,
      id: `reply-${incoming.id}-${seq}`,
      explanation: `${incoming.explanation} (From client reply)`,
    };

    if (contradicting) {
      proposals.push({
        id: uniqueId,
        kind: 'contradiction',
        proposedRequirement,
        existingRequirement: contradicting,
        resolvesMissingIds,
        contradictionNote: `Original request stated "${contradicting.sourceQuote ?? contradicting.label}", while client reply states "${incoming.sourceQuote ?? incoming.label}".`,
        status: 'pending',
      });
    } else {
      proposals.push({
        id: uniqueId,
        kind: resolvesMissingIds.length > 0 ? 'resolution' : 'new',
        proposedRequirement,
        resolvesMissingIds,
        status: 'pending',
      });
    }
  }

  return proposals;
}

/**
 * Applies a single user-approved reply proposal to requirements and missing decisions.
 */
export function applyApprovedReplyProposal(
  currentRequirements: readonly Requirement[],
  currentMissingDecisions: readonly MissingDecision[],
  proposal: ReplyMergeProposal,
): { requirements: Requirement[]; missingDecisions: MissingDecision[] } {
  let nextRequirements: Requirement[];

  if (proposal.kind === 'contradiction' && proposal.existingRequirement) {
    const targetId = proposal.existingRequirement.id;
    nextRequirements = currentRequirements.map((req) =>
      req.id === targetId ? proposal.proposedRequirement : req,
    );
  } else {
    nextRequirements = deduplicateRequirements([
      ...currentRequirements,
      proposal.proposedRequirement,
    ]);
  }

  const resolvedSet = new Set(proposal.resolvesMissingIds);
  const nextMissingDecisions = currentMissingDecisions.filter((m) => !resolvedSet.has(m.id));

  return {
    requirements: nextRequirements,
    missingDecisions: nextMissingDecisions,
  };
}
