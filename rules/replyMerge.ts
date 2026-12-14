import type {
  ClientChangeProposal,
  ClientSubmission,
  MissingDecision,
  ProjectType,
  ReplyMergeProposal,
  Requirement,
} from '../src/lib/types';
import { analyzeRequest } from './analyzer';
import { deduplicateRequirements } from './deduplicate';
import { detectMissingDecisionsWithTemplates } from './missingDecisions';
import { allocateNextRequirementId, applyRequirementTraceability } from './traceability';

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
  questionContext = '',
): string[] {
  const haystack = `${req.label} ${questionContext}`.toLowerCase();
  return resolvedMissingPool
    .filter((miss) => {
      if (miss.category.toLowerCase() === req.category.toLowerCase()) {
        return true;
      }
      if (haystack.includes('page') && miss.id.endsWith('-pages')) {
        return true;
      }
      if (
        (haystack.includes('content') || haystack.includes('copy')) &&
        miss.id.endsWith('-content')
      ) {
        return true;
      }
      if (
        (haystack.includes('auth') ||
          haystack.includes('login') ||
          haystack.includes('password') ||
          haystack.includes('account')) &&
        (miss.id.endsWith('-auth') || miss.id.includes('auth'))
      ) {
        return true;
      }
      if (
        (haystack.includes('payment') ||
          haystack.includes('stripe') ||
          haystack.includes('paypal') ||
          haystack.includes('billing')) &&
        (miss.id.endsWith('-payment') || miss.id.includes('payment'))
      ) {
        return true;
      }
      if (
        (haystack.includes('host') || haystack.includes('deploy') || haystack.includes('vercel')) &&
        (miss.id.endsWith('-hosting') || miss.id.endsWith('-deployment'))
      ) {
        return true;
      }
      if (
        (haystack.includes('role') ||
          haystack.includes('permission') ||
          haystack.includes('admin')) &&
        miss.id.endsWith('-roles')
      ) {
        return true;
      }
      return false;
    })
    .map((m) => m.id);
}

export interface StructuredReplyAnswerBlock {
  questionId: string;
  questionText: string;
  answerText: string;
}

const UNCERTAIN_ANSWER_RE =
  /\b(?:not decided|tbd|to be decided|to be confirmed|not sure|unsure|maybe|later|don'?t know|unknown|pending)\b/i;

/**
 * Parses formatted SPASTATA CLIENT REPLY text into structured Question ID / Question / Answer blocks.
 * Escaped lines (indented lines like "  Question ID:") remain part of the active answer.
 */
export function parseStructuredClientReply(replyText: string): StructuredReplyAnswerBlock[] {
  if (!/^Question ID:\s*/im.test(replyText)) {
    return [];
  }

  const lines = replyText.split(/\r?\n/);
  const blocks: StructuredReplyAnswerBlock[] = [];
  let current: StructuredReplyAnswerBlock | null = null;
  let activeField: 'question' | 'answer' | null = null;

  const flush = () => {
    if (current && current.questionId) {
      blocks.push({
        questionId: current.questionId.trim(),
        questionText: current.questionText.trim(),
        answerText: current.answerText.trim(),
      });
    }
  };

  for (const line of lines) {
    const qIdMatch = /^Question ID:\s*(.+)$/i.exec(line);
    if (qIdMatch?.[1]) {
      flush();
      current = {
        questionId: qIdMatch[1].trim(),
        questionText: '',
        answerText: '',
      };
      activeField = null;
      continue;
    }

    if (!current) continue;

    const qMatch = /^Question:\s*(.*)$/i.exec(line);
    if (qMatch && activeField !== 'answer') {
      current.questionText = qMatch[1] ?? '';
      activeField = 'question';
      continue;
    }

    const aMatch = /^Answer:\s*(.*)$/i.exec(line);
    if (aMatch) {
      current.answerText = aMatch[1] ?? '';
      activeField = 'answer';
      continue;
    }

    if (activeField === 'question') {
      current.questionText = [current.questionText, line].filter(Boolean).join('\n');
    } else if (activeField === 'answer') {
      const normalizedLine = line.startsWith('  Question ID:') ? line.slice(2) : line;
      current.answerText = current.answerText
        ? `${current.answerText}\n${normalizedLine}`
        : normalizedLine;
    }
  }

  flush();
  return blocks;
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
  replyRound = 1,
): ReplyMergeProposal[] {
  if (!replyText.trim()) {
    return [];
  }

  const proposals: ReplyMergeProposal[] = [];
  const usedIds = new Set<string>(existingRequirements.map((req) => req.id));
  let seq = 1;

  const appendSegmentProposals = (
    segmentText: string,
    questionContext?: { questionId: string; questionText: string },
  ) => {
    const cleanedSegment = segmentText.trim();
    if (!cleanedSegment || /^\[?unanswered\]?$/i.test(cleanedSegment)) {
      return;
    }

    const replyAnalysis = analyzeRequest(cleanedSegment, projectType);
    const replyMissing = detectMissingDecisionsWithTemplates(
      cleanedSegment,
      projectType,
      replyAnalysis.extractedEntities,
    );
    const stillMissingIds = new Set(replyMissing.map((entry) => entry.decision.id));
    const resolvedMissingPool = existingMissingDecisions.filter(
      (decision) => !stillMissingIds.has(decision.id),
    );

    let extractedCandidates: Requirement[] = [...replyAnalysis.requirements];

    // If a structured client answer is concrete plain English (e.g. "Email and password.")
    // without triggering numeric/tech extractors, create a conservative verifiable proposal.
    if (questionContext && extractedCandidates.length === 0) {
      const isUncertain = UNCERTAIN_ANSWER_RE.test(cleanedSegment);
      const shortQ = questionContext.questionText.replace(/\s+/g, ' ').slice(0, 72);
      extractedCandidates = [
        {
          id: 'REQ-000',
          category: 'scope',
          classification: isUncertain ? 'Unclear' : 'Confirmed',
          label: isUncertain
            ? `Open answer to ${questionContext.questionId} (${shortQ}): ${cleanedSegment}`
            : `Client confirmed (${questionContext.questionId} — ${shortQ}): ${cleanedSegment}`,
          sourceQuote: cleanedSegment,
          explanation: isUncertain
            ? `Client indicated uncertainty or deferred decision for ${questionContext.questionId}.`
            : `Direct client response to ${questionContext.questionId} requires freelancer approval before updating the brief.`,
          suggestedClarification: isUncertain
            ? `Follow up on ${questionContext.questionId} once a final decision is reached.`
            : undefined,
          verificationStatus: 'verified',
        },
      ];
    }

    for (const incoming of extractedCandidates) {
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
          ? findMatchingMissingIds(
              incoming,
              resolvedMissingPool,
              questionContext
                ? `${questionContext.questionText} ${cleanedSegment}`
                : cleanedSegment,
            )
          : [];

      const uniqueId = `reply-prop-${seq++}`;
      const stableReqId = allocateNextRequirementId(usedIds);
      usedIds.add(stableReqId);

      const proposedRequirement: Requirement = {
        ...incoming,
        id: stableReqId,
        sourceDocumentId: 'client-reply',
        origin: 'Rules',
        originalSource: 'client_reply',
        confirmationState: 'still_unresolved',
        confirmedInRound: replyRound,
        approvalStatus: 'Pending',
        explanation: questionContext
          ? `${incoming.explanation} (From ${questionContext.questionId})`
          : `${incoming.explanation} (From client reply)`,
      };

      if (contradicting) {
        proposals.push({
          id: uniqueId,
          kind: 'contradiction',
          proposedRequirement,
          existingRequirement: contradicting,
          resolvesMissingIds,
          contradictionNote: `Original request stated "${contradicting.sourceQuote ?? contradicting.label}", while client reply states "${incoming.sourceQuote ?? incoming.label}".`,
          sourceQuestionId: questionContext?.questionId,
          sourceQuestionText: questionContext?.questionText,
          status: 'pending',
        });
      } else {
        proposals.push({
          id: uniqueId,
          kind: resolvesMissingIds.length > 0 ? 'resolution' : 'new',
          proposedRequirement,
          resolvesMissingIds,
          sourceQuestionId: questionContext?.questionId,
          sourceQuestionText: questionContext?.questionText,
          status: 'pending',
        });
      }
    }
  };

  const structuredBlocks = parseStructuredClientReply(replyText);
  if (structuredBlocks.length > 0) {
    for (const block of structuredBlocks) {
      appendSegmentProposals(block.answerText, {
        questionId: block.questionId,
        questionText: block.questionText,
      });
    }
    return proposals;
  }

  appendSegmentProposals(replyText);
  return proposals;
}

/**
 * Applies a single user-approved reply proposal to requirements and missing decisions.
 */
export function applyApprovedReplyProposal(
  currentRequirements: readonly Requirement[],
  currentMissingDecisions: readonly MissingDecision[],
  proposal: ReplyMergeProposal,
  replyRound = 1,
): { requirements: Requirement[]; missingDecisions: MissingDecision[] } {
  const now = new Date().toISOString();
  let nextRequirements: Requirement[];

  if (proposal.kind === 'contradiction' && proposal.existingRequirement) {
    const existingItem = proposal.existingRequirement;
    const updatedItem: Requirement = {
      ...proposal.proposedRequirement,
      // Preserve the canonical requirement ID across contradiction replacements so references remain stable.
      id: existingItem.id,
      originalSource: existingItem.originalSource ?? 'initial_request',
      confirmationState: 'modified_in_reply',
      confirmedAt: now,
      confirmedInRound: replyRound,
      approvalStatus: 'Approved',
      modificationHistory: [
        ...(existingItem.modificationHistory ?? []),
        {
          timestamp: now,
          actor: 'User',
          action: 'reply_updated',
          field: 'sourceQuote',
          previousValue: existingItem.sourceQuote ?? existingItem.label,
          newValue: proposal.proposedRequirement.sourceQuote ?? proposal.proposedRequirement.label,
          note:
            proposal.contradictionNote ??
            (proposal.sourceQuestionId
              ? `Updated in reply round ${replyRound} via ${proposal.sourceQuestionId}.`
              : `Updated in reply round ${replyRound}.`),
        },
      ],
    };
    nextRequirements = currentRequirements.map((req) =>
      req.id === existingItem.id ? updatedItem : req,
    );
  } else {
    const isConfirmed = proposal.proposedRequirement.classification === 'Confirmed';
    const approvedItem: Requirement = {
      ...proposal.proposedRequirement,
      originalSource: 'client_reply',
      confirmationState: isConfirmed ? 'confirmed_in_reply' : 'still_unresolved',
      confirmedAt: isConfirmed ? now : undefined,
      confirmedInRound: replyRound,
      approvalStatus: 'Approved',
      modificationHistory: [
        ...(proposal.proposedRequirement.modificationHistory ?? []),
        {
          timestamp: now,
          actor: 'User',
          action: 'approved',
          newValue: proposal.proposedRequirement.sourceQuote ?? proposal.proposedRequirement.label,
          note: proposal.sourceQuestionId
            ? `Approved in reply round ${replyRound} (${proposal.sourceQuestionId}).`
            : `Approved in reply round ${replyRound}.`,
        },
      ],
    };
    nextRequirements = deduplicateRequirements([...currentRequirements, approvedItem]);
  }

  const resolvedSet = new Set(proposal.resolvesMissingIds);
  const nextMissingDecisions = currentMissingDecisions.filter((m) => !resolvedSet.has(m.id));
  const tracedRequirements = applyRequirementTraceability(nextRequirements, nextMissingDecisions, {
    replyRound,
  });

  return {
    requirements: tracedRequirements,
    missingDecisions: nextMissingDecisions,
  };
}

/**
 * Generates pending owner-reviewable ChangeProposals from an unauthenticated ClientSubmission
 * (question answers, additional notes, and explicit requirement decisions).
 * Never mutates requirements before owner approval.
 */
export function buildClientSubmissionProposals(
  submission: Pick<ClientSubmission, 'answers' | 'additionalNotes' | 'requirementDecisions'>,
  projectType: ProjectType,
  existingRequirements: readonly Requirement[],
  existingMissingDecisions: readonly MissingDecision[],
): ClientChangeProposal[] {
  const proposals: ClientChangeProposal[] = [];
  let seq = 1;

  const combinedTextParts: string[] = [];
  for (const ans of submission.answers) {
    if (ans.answer.trim()) {
      combinedTextParts.push(ans.answer.trim());
    }
  }
  if (submission.additionalNotes.trim()) {
    combinedTextParts.push(submission.additionalNotes.trim());
  }

  const combinedReply = combinedTextParts.join('\n');
  if (combinedReply.trim()) {
    const replyProposals = analyzeClientReply(
      combinedReply,
      projectType,
      existingRequirements,
      existingMissingDecisions,
    );

    for (const prop of replyProposals) {
      proposals.push({
        id: `cp-${seq++}`,
        kind:
          prop.kind === 'contradiction'
            ? 'contradiction'
            : prop.resolvesMissingIds.length > 0
              ? 'answer_requirement'
              : 'new_requirement',
        targetRequirementId: prop.existingRequirement?.id,
        summary: prop.proposedRequirement.label,
        proposedRequirement: {
          ...prop.proposedRequirement,
          sourceDocumentId: 'client-portal',
        },
        existingRequirement: prop.existingRequirement,
        resolvesMissingIds: prop.resolvesMissingIds,
        contradictionNote: prop.contradictionNote,
        reviewStatus: 'pending',
      });
    }
  }

  for (const decision of submission.requirementDecisions) {
    const target = existingRequirements.find((r) => r.id === decision.requirementId);
    if (!target) continue;

    proposals.push({
      id: `cp-${seq++}`,
      kind: 'client_decision',
      targetRequirementId: target.id,
      summary: `Client marked ${target.id} as "${decision.decision}"${decision.note ? `: ${decision.note}` : ''}`,
      existingRequirement: target,
      resolvesMissingIds: [],
      reviewStatus: 'pending',
    });
  }

  return proposals;
}

/**
 * Applies partial or full owner approval decisions across a submission's change proposals,
 * preserving immutable history entries for every approved and rejected change.
 */
export function applyReviewedSubmissionProposals(
  currentRequirements: readonly Requirement[],
  currentMissingDecisions: readonly MissingDecision[],
  proposals: readonly ClientChangeProposal[],
  decisions: ReadonlyArray<{
    proposalId: string;
    decision: 'approved' | 'rejected';
    note?: string;
  }>,
): {
  requirements: Requirement[];
  missingDecisions: MissingDecision[];
  updatedProposals: ClientChangeProposal[];
  appliedCount: number;
  rejectedCount: number;
} {
  const decisionMap = new Map(decisions.map((d) => [d.proposalId, d]));
  const now = new Date().toISOString();

  let nextRequirements = [...currentRequirements];
  let nextMissing = [...currentMissingDecisions];
  let appliedCount = 0;
  let rejectedCount = 0;

  const updatedProposals = proposals.map((prop) => {
    const review = decisionMap.get(prop.id);
    if (!review || prop.reviewStatus !== 'pending') {
      return prop;
    }

    if (review.decision === 'rejected') {
      rejectedCount++;
      return {
        ...prop,
        reviewStatus: 'rejected' as const,
        reviewNote: review.note,
        reviewedAt: now,
      };
    }

    appliedCount++;

    if (prop.kind === 'client_decision' && prop.targetRequirementId) {
      nextRequirements = nextRequirements.map((req) => {
        if (req.id !== prop.targetRequirementId) return req;
        const isClientReject = /as "rejected"/i.test(prop.summary);
        const nextApproval = isClientReject ? ('Rejected' as const) : ('Approved' as const);
        return {
          ...req,
          approvalStatus: nextApproval,
          modificationHistory: [
            ...(req.modificationHistory ?? []),
            {
              timestamp: now,
              actor: 'User',
              action: 'client_decision_applied',
              field: 'approvalStatus',
              previousValue: req.approvalStatus ?? 'Pending',
              newValue: nextApproval,
              note: review.note ?? prop.summary,
            },
          ],
        };
      });
    } else if (prop.proposedRequirement) {
      const merged = applyApprovedReplyProposal(nextRequirements, nextMissing, {
        id: prop.id,
        kind:
          prop.kind === 'contradiction'
            ? 'contradiction'
            : prop.resolvesMissingIds.length > 0
              ? 'resolution'
              : 'new',
        proposedRequirement: prop.proposedRequirement,
        existingRequirement: prop.existingRequirement,
        resolvesMissingIds: prop.resolvesMissingIds,
        contradictionNote: prop.contradictionNote,
        status: 'approved',
      });
      nextRequirements = merged.requirements;
      nextMissing = merged.missingDecisions;
    }

    return {
      ...prop,
      reviewStatus: 'approved' as const,
      reviewNote: review.note,
      reviewedAt: now,
    };
  });

  return {
    requirements: applyRequirementTraceability(nextRequirements, nextMissing),
    missingDecisions: nextMissing,
    updatedProposals,
    appliedCount,
    rejectedCount,
  };
}
