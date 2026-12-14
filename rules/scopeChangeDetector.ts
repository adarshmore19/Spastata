function randomUUID(): string {
  return globalThis.crypto.randomUUID();
}
import type {
  ContradictionFinding,
  ProjectType,
  Requirement,
  ScopeBaseline,
  ScopeChangeClassification,
  ScopeChangeProposal,
  ScopeChangeSourceType,
} from '../src/lib/types';
import { analyzeRequest } from './analyzer';
import { detectIntraRequestContradictions, splitClausesWithOffsets } from './contradictions';
import { extractExplicitDetails } from './extractors';
import { verifyQuote } from './quoteVerifier';
import { analyzeProposalImpact } from './scopeImpact';
import { allocateNextRequirementId } from './traceability';

export interface AIScopeSemanticHint {
  quote: string;
  relatedBaselineReqId?: string;
  classificationHint: 'added' | 'modified' | 'removed' | 'uncertain';
  reason: string;
}

export interface DetectScopeChangesInput {
  projectId: string;
  baseline: ScopeBaseline;
  incomingText: string;
  projectType: ProjectType;
  sourceType: ScopeChangeSourceType;
  sourceId?: string;
  sourceLabel?: string;
  aiSemanticHints?: readonly AIScopeSemanticHint[];
}

export interface DetectScopeChangesOutput {
  proposals: ScopeChangeProposal[];
  rejectedAiHintCount: number;
  warnings: string[];
}

const STOPWORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'to',
  'for',
  'of',
  'in',
  'on',
  'with',
  'by',
  'must',
  'should',
  'will',
  'can',
  'need',
  'needs',
  'we',
  'users',
  'user',
  'system',
  'app',
  'website',
  'application',
  'project',
  'feature',
  'requirement',
  'add',
  'build',
  'support',
  'include',
  'please',
  'also',
  'able',
]);

const TOKEN_SYNONYMS: Record<string, string> = {
  pictures: 'media',
  picture: 'media',
  photos: 'media',
  photo: 'media',
  images: 'media',
  image: 'media',
  videos: 'media',
  video: 'media',
  avatars: 'media',
  avatar: 'media',
  uploads: 'upload',
  uploading: 'upload',
  uploaded: 'upload',
  notifications: 'notification',
  alerts: 'notification',
  emails: 'email',
  pages: 'page',
  roles: 'role',
  users: 'user',
  accounts: 'account',
  dashboards: 'dashboard',
  integrations: 'integration',
  payments: 'payment',
  databases: 'database',
};

function tokenizeNormalized(text: string): Set<string> {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((t) => TOKEN_SYNONYMS[t] ?? t)
    .filter((t) => t.length > 2 && !STOPWORDS.has(t));
  return new Set(tokens);
}

function normalizePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function hasConstraintDelta(baseText: string, newText: string): boolean {
  const baseNums = baseText.match(/\d+/g) ?? [];
  const newNums = newText.match(/\d+/g) ?? [];
  if (newNums.join(',') !== baseNums.join(',') && (newNums.length > 0 || baseNums.length > 0)) {
    return true;
  }
  return /\b(?:up\s+to|mb|gb|max|minimum|only|without|and\s+video|and\s+audio|plus|multi|every|real[-\s]?time)\b/i.test(
    newText,
  );
}

const REMOVAL_VERB_RE =
  /\b(?:remove|drop|cancel|cut|eliminate|exclude|skip|strip\s+out|no\s+longer\s+need|don't\s+need|do\s+not\s+need)\b/i;

function matchBaselineTarget(
  text: string,
  baselineReqs: readonly Requirement[],
  labelAndQuote?: { label?: string; quote?: string },
): {
  requirement: Requirement | null;
  matchKind: 'id' | 'exact' | 'modified' | 'ambiguous' | 'none';
  similarity: number;
} {
  const explicitIdMatch = /\b(REQ-\d{3,})\b/i.exec(text);
  if (explicitIdMatch?.[1]) {
    const found = baselineReqs.find(
      (r) => r.id.toUpperCase() === explicitIdMatch[1]!.toUpperCase(),
    );
    if (found) {
      return { requirement: found, matchKind: 'id', similarity: 1 };
    }
  }

  const normIncoming = normalizePhrase(text);
  const normLabel = normalizePhrase(labelAndQuote?.label ?? '');
  const normQuote = normalizePhrase(labelAndQuote?.quote ?? '');
  const incomingTokens = tokenizeNormalized(text);

  let bestReq: Requirement | null = null;
  let bestScore = 0;

  for (const baseReq of baselineReqs) {
    const normBaseLabel = normalizePhrase(baseReq.label);
    const normBaseQuote = normalizePhrase(baseReq.sourceQuote ?? '');
    if (
      normIncoming === normBaseLabel ||
      (normLabel && normLabel === normBaseLabel) ||
      (normQuote &&
        (normQuote === normBaseLabel || (normBaseQuote && normQuote === normBaseQuote))) ||
      (normBaseQuote && normIncoming === normBaseQuote)
    ) {
      return { requirement: baseReq, matchKind: 'exact', similarity: 1 };
    }

    const baseTokens = tokenizeNormalized(`${baseReq.label} ${baseReq.sourceQuote ?? ''}`);
    const sim = jaccardSimilarity(incomingTokens, baseTokens);
    if (sim > bestScore) {
      bestScore = sim;
      bestReq = baseReq;
    }
  }

  if (!bestReq) {
    return { requirement: null, matchKind: 'none', similarity: 0 };
  }

  const combinedNewText = `${bestReq.label} ${text}`;
  const sharesMediaUpload =
    tokenizeNormalized(text).has('upload') && tokenizeNormalized(bestReq.label).has('upload');
  const sharedCoreCount = [...incomingTokens].filter((t) =>
    tokenizeNormalized(`${bestReq.label} ${bestReq.sourceQuote ?? ''}`).has(t),
  ).length;

  if (
    bestScore >= 0.45 ||
    sharesMediaUpload ||
    (sharedCoreCount >= 2 && hasConstraintDelta(bestReq.label, text))
  ) {
    if (normalizePhrase(bestReq.label) === normIncoming) {
      return { requirement: bestReq, matchKind: 'exact', similarity: bestScore };
    }
    return { requirement: bestReq, matchKind: 'modified', similarity: bestScore };
  }

  if (bestScore >= 0.25 || sharedCoreCount >= 2) {
    return { requirement: bestReq, matchKind: 'ambiguous', similarity: bestScore };
  }

  // Keep variable referenced cleanly for domain extensibility
  void combinedNewText;
  return { requirement: null, matchKind: 'none', similarity: bestScore };
}

function checkBaselineConflict(
  baseReq: Requirement,
  incomingClauseText: string,
  incomingOriginalText: string,
): ContradictionFinding | null {
  const baseText = baseReq.sourceQuote ?? baseReq.label;
  const combined = `${baseText}\n${incomingClauseText}`;
  const entities = extractExplicitDetails(combined);
  const conflicts = detectIntraRequestContradictions(combined, entities);
  if (conflicts.length === 0) {
    // Check baseline exclusion list or registration/2FA negation cases
    return null;
  }

  for (const conflict of conflicts) {
    const firstInBase =
      verifyQuote(baseText, conflict.firstQuote).valid &&
      verifyQuote(incomingOriginalText, conflict.secondQuote).valid;
    const secondInBase =
      verifyQuote(baseText, conflict.secondQuote).valid &&
      verifyQuote(incomingOriginalText, conflict.firstQuote).valid;

    if (firstInBase) {
      return {
        ...conflict,
        id: `SCONF-${randomUUID().slice(0, 6).toUpperCase()}`,
        verificationStatus: 'verified',
      };
    }
    if (secondInBase) {
      return {
        ...conflict,
        id: `SCONF-${randomUUID().slice(0, 6).toUpperCase()}`,
        firstStatement: conflict.secondStatement,
        secondStatement: conflict.firstStatement,
        firstQuote: conflict.secondQuote,
        secondQuote: conflict.firstQuote,
        verificationStatus: 'verified',
      };
    }
  }
  return null;
}

function checkExclusionConflict(
  baseline: ScopeBaseline,
  incomingClauseText: string,
  incomingOriginalText: string,
): { exclusionText: string; finding: ContradictionFinding } | null {
  const incomingTokens = tokenizeNormalized(incomingClauseText);
  for (const excl of baseline.scopeExclusions) {
    const exclTokens = tokenizeNormalized(excl.text);
    const overlap = [...incomingTokens].filter((t) => exclTokens.has(t));
    if (overlap.length >= 1 && incomingTokens.size > 0) {
      const verifiedIncoming = verifyQuote(incomingOriginalText, incomingClauseText);
      if (!verifiedIncoming.valid || !verifiedIncoming.matchedQuote) continue;
      return {
        exclusionText: excl.text,
        finding: {
          id: `SCONF-${randomUUID().slice(0, 6).toUpperCase()}`,
          category: 'direct_contradiction',
          severity: 'high',
          firstStatement: `Baseline explicit exclusion: ${excl.text}`,
          secondStatement: `Incoming request asks for: ${verifiedIncoming.matchedQuote}`,
          firstQuote: excl.text,
          secondQuote: verifiedIncoming.matchedQuote,
          explanation: `Requested capability overlaps with baseline explicit exclusion "${excl.text}". Accepting this requires lifting or revising the exclusion.`,
          recommendedQuestion: `The approved baseline explicitly excludes "${excl.text}". Should we include it now as an approved scope expansion?`,
          origin: 'rules',
          verificationStatus: 'verified',
          resolutionStatus: 'unresolved',
          decisionHistory: [],
        },
      };
    }
  }
  return null;
}

function synthesizeAtomicRequirements(
  incomingText: string,
  projectType: ProjectType,
): Requirement[] {
  const analyzed = analyzeRequest(incomingText, projectType);
  const clauses = splitClausesWithOffsets(incomingText);
  const items: Requirement[] = [];
  const usedQuotes = new Set<string>();

  for (const req of analyzed.requirements) {
    const qNorm = normalizePhrase(req.sourceQuote ?? '');
    if (qNorm) usedQuotes.add(qNorm);
    items.push(req);
  }

  // Ensure distinct incoming capability clauses (e.g. "Add two-factor authentication.") are captured cleanly
  // even when they don't contain explicit quantities/tech stacks or vague words.
  let seq = 1;
  for (const clause of clauses) {
    const trimmed = clause.text.trim();
    if (!trimmed) continue;
    if (REMOVAL_VERB_RE.test(trimmed)) continue;

    const normClause = normalizePhrase(trimmed);
    const alreadyCovered = [...usedQuotes].some(
      (q) => q === normClause || q.includes(normClause) || normClause.includes(q),
    );
    if (alreadyCovered) continue;

    const cleanLabel = trimmed
      .replace(/^(?:also\s+|we\s+need\s+(?:to\s+)?|please\s+|add\s+|include\s+)/i, '')
      .replace(/[.!?]+$/, '')
      .trim();
    if (!cleanLabel || cleanLabel.length < 4) continue;

    const verified = verifyQuote(incomingText, trimmed);
    if (!verified.valid || !verified.matchedQuote) continue;

    items.push({
      id: `INCOMING-${seq++}`,
      category: 'functional',
      classification: 'Confirmed',
      label: cleanLabel.charAt(0).toUpperCase() + cleanLabel.slice(1),
      sourceQuote: verified.matchedQuote,
      explanation: 'Explicitly requested capability clause in incoming update.',
      verificationStatus: 'verified',
      origin: 'Rules',
      priority: 'medium',
      approvalStatus: 'Pending',
      sourceSpan:
        verified.startIndex !== null && verified.endIndex !== null
          ? { start: verified.startIndex, end: verified.endIndex }
          : undefined,
    });
    usedQuotes.add(normClause);
  }

  return items;
}

/**
 * Compares an incoming client message, portal note, or brief update against an approved baseline.
 * Never silently mutates the baseline and never marks an unmentioned baseline item as removed.
 */
export function detectScopeChanges(input: DetectScopeChangesInput): DetectScopeChangesOutput {
  const { projectId, baseline, incomingText, projectType, sourceType } = input;
  if (!incomingText.trim()) {
    return { proposals: [], rejectedAiHintCount: 0, warnings: [] };
  }

  const now = new Date().toISOString();
  const baselineReqs = baseline.approvedRequirements;
  const usedReqIds = new Set<string>(baselineReqs.map((r) => r.id));
  const proposals: ScopeChangeProposal[] = [];
  const handledBaselineIds = new Set<string>();
  const warnings: string[] = [];
  let rejectedAiHintCount = 0;

  // 1. Explicit removal intent detector (never infers removal merely by absence)
  const clauses = splitClausesWithOffsets(incomingText);
  for (const clause of clauses) {
    if (!REMOVAL_VERB_RE.test(clause.text)) continue;

    const match = matchBaselineTarget(clause.text, baselineReqs);
    if (!match.requirement || handledBaselineIds.has(match.requirement.id)) continue;

    const quoteCheck = verifyQuote(incomingText, clause.text);
    if (!quoteCheck.valid || !quoteCheck.matchedQuote) continue;

    handledBaselineIds.add(match.requirement.id);
    const id = `prop-${randomUUID()}`;
    const baseProposal: ScopeChangeProposal = {
      id,
      projectId,
      baselineId: baseline.id,
      sourceType,
      sourceId: input.sourceId,
      sourceLabel: input.sourceLabel,
      classification: 'removed',
      relatedRequirementIds: [match.requirement.id],
      originalRequirement: match.requirement,
      evidenceQuote: quoteCheck.matchedQuote,
      verificationStatus: 'verified',
      confidence: match.matchKind === 'id' || match.similarity >= 0.45 ? 'high' : 'medium',
      explanation: `Incoming message explicitly requests removing baselined requirement ${match.requirement.id} ("${match.requirement.label}").`,
      reviewStatus: 'pending',
      createdAt: now,
    };
    baseProposal.impact = analyzeProposalImpact(baseProposal, baseline, projectType);
    proposals.push(baseProposal);
  }

  // 2. Analyze incoming requirements & compare conservatively against baseline
  const incomingItems = synthesizeAtomicRequirements(incomingText, projectType);

  for (const incoming of incomingItems) {
    const verifiedIncoming = incoming.sourceQuote
      ? verifyQuote(incomingText, incoming.sourceQuote)
      : { valid: false, matchedQuote: null };

    if (!verifiedIncoming.valid || !verifiedIncoming.matchedQuote) {
      continue;
    }

    // Check cross-baseline logical contradictions first
    let foundConflict: ContradictionFinding | null = null;
    let conflictedBaseReq: Requirement | undefined;
    for (const baseReq of baselineReqs) {
      const conflict = checkBaselineConflict(baseReq, verifiedIncoming.matchedQuote, incomingText);
      if (conflict) {
        foundConflict = conflict;
        conflictedBaseReq = baseReq;
        break;
      }
    }

    if (foundConflict && conflictedBaseReq) {
      const id = `prop-${randomUUID()}`;
      const newReqId = allocateNextRequirementId(usedReqIds);
      usedReqIds.add(newReqId);
      const prop: ScopeChangeProposal = {
        id,
        projectId,
        baselineId: baseline.id,
        sourceType,
        sourceId: input.sourceId,
        sourceLabel: input.sourceLabel,
        classification: 'potential_conflict',
        relatedRequirementIds: [conflictedBaseReq.id],
        originalRequirement: conflictedBaseReq,
        proposedRequirement: {
          ...incoming,
          id: newReqId,
          approvalStatus: 'Pending',
          sourceDocumentId: sourceType,
        },
        evidenceQuote: verifiedIncoming.matchedQuote,
        verificationStatus: 'verified',
        confidence: 'high',
        explanation: foundConflict.explanation,
        conflictFinding: foundConflict,
        reviewStatus: 'pending',
        createdAt: now,
      };
      prop.impact = analyzeProposalImpact(prop, baseline, projectType);
      proposals.push(prop);
      continue;
    }

    // Check baseline explicit exclusions overlap
    const exclConflict = checkExclusionConflict(
      baseline,
      verifiedIncoming.matchedQuote,
      incomingText,
    );
    if (exclConflict) {
      const id = `prop-${randomUUID()}`;
      const newReqId = allocateNextRequirementId(usedReqIds);
      usedReqIds.add(newReqId);
      const prop: ScopeChangeProposal = {
        id,
        projectId,
        baselineId: baseline.id,
        sourceType,
        sourceId: input.sourceId,
        sourceLabel: input.sourceLabel,
        classification: 'potential_conflict',
        relatedRequirementIds: [],
        proposedRequirement: {
          ...incoming,
          id: newReqId,
          approvalStatus: 'Pending',
          sourceDocumentId: sourceType,
        },
        evidenceQuote: verifiedIncoming.matchedQuote,
        verificationStatus: 'verified',
        confidence: 'medium',
        explanation: exclConflict.finding.explanation,
        conflictFinding: exclConflict.finding,
        reviewStatus: 'pending',
        createdAt: now,
      };
      prop.impact = analyzeProposalImpact(prop, baseline, projectType);
      proposals.push(prop);
      continue;
    }

    // Match against baseline requirements
    const match = matchBaselineTarget(
      `${incoming.label} ${verifiedIncoming.matchedQuote}`,
      baselineReqs,
      { label: incoming.label, quote: verifiedIncoming.matchedQuote },
    );
    const id = `prop-${randomUUID()}`;

    if (match.matchKind === 'exact' && match.requirement) {
      const prop: ScopeChangeProposal = {
        id,
        projectId,
        baselineId: baseline.id,
        sourceType,
        sourceId: input.sourceId,
        sourceLabel: input.sourceLabel,
        classification: 'unchanged',
        relatedRequirementIds: [match.requirement.id],
        originalRequirement: match.requirement,
        proposedRequirement: { ...match.requirement },
        evidenceQuote: verifiedIncoming.matchedQuote,
        verificationStatus: 'verified',
        confidence: 'high',
        explanation: `Matches baselined requirement ${match.requirement.id} verbatim without scope changes.`,
        reviewStatus: 'approved',
        createdAt: now,
      };
      proposals.push(prop);
      continue;
    }

    if ((match.matchKind === 'modified' || match.matchKind === 'id') && match.requirement) {
      const prop: ScopeChangeProposal = {
        id,
        projectId,
        baselineId: baseline.id,
        sourceType,
        sourceId: input.sourceId,
        sourceLabel: input.sourceLabel,
        classification: 'modified',
        relatedRequirementIds: [match.requirement.id],
        originalRequirement: match.requirement,
        proposedRequirement: {
          ...incoming,
          id: match.requirement.id,
          approvalStatus: 'Pending',
          sourceDocumentId: sourceType,
        },
        evidenceQuote: verifiedIncoming.matchedQuote,
        verificationStatus: 'verified',
        confidence: match.similarity >= 0.55 || match.matchKind === 'id' ? 'high' : 'medium',
        explanation: `Modifies constraints or details of baselined requirement ${match.requirement.id} ("${match.requirement.label}").`,
        reviewStatus: 'pending',
        createdAt: now,
      };
      prop.impact = analyzeProposalImpact(prop, baseline, projectType);
      proposals.push(prop);
      continue;
    }

    if (match.matchKind === 'ambiguous' && match.requirement) {
      const prop: ScopeChangeProposal = {
        id,
        projectId,
        baselineId: baseline.id,
        sourceType,
        sourceId: input.sourceId,
        sourceLabel: input.sourceLabel,
        classification: 'uncertain',
        relatedRequirementIds: [match.requirement.id],
        originalRequirement: match.requirement,
        proposedRequirement: {
          ...incoming,
          id: allocateNextRequirementId(usedReqIds),
          approvalStatus: 'Pending',
          sourceDocumentId: sourceType,
        },
        evidenceQuote: verifiedIncoming.matchedQuote,
        verificationStatus: 'verified',
        confidence: 'low',
        explanation: `Partially overlaps with ${match.requirement.id} ("${match.requirement.label}"), but ambiguity requires human review to decide whether this modifies or extends scope.`,
        reviewStatus: 'needs_clarification',
        createdAt: now,
      };
      usedReqIds.add(prop.proposedRequirement!.id);
      prop.impact = analyzeProposalImpact(prop, baseline, projectType);
      proposals.push(prop);
      continue;
    }

    const newReqId = allocateNextRequirementId(usedReqIds);
    usedReqIds.add(newReqId);
    const classification: ScopeChangeClassification =
      incoming.classification === 'Unclear' ? 'uncertain' : 'added';

    const prop: ScopeChangeProposal = {
      id,
      projectId,
      baselineId: baseline.id,
      sourceType,
      sourceId: input.sourceId,
      sourceLabel: input.sourceLabel,
      classification,
      relatedRequirementIds: [],
      proposedRequirement: {
        ...incoming,
        id: newReqId,
        approvalStatus: 'Pending',
        sourceDocumentId: sourceType,
      },
      evidenceQuote: verifiedIncoming.matchedQuote,
      verificationStatus: 'verified',
      confidence: classification === 'added' ? 'high' : 'low',
      explanation:
        classification === 'uncertain'
          ? 'Incoming statement uses vague terminology and cannot be confirmed without clarification.'
          : 'New requirement capability not present in the currently approved baseline.',
      reviewStatus: classification === 'uncertain' ? 'needs_clarification' : 'pending',
      createdAt: now,
    };
    prop.impact = analyzeProposalImpact(prop, baseline, projectType);
    proposals.push(prop);
  }

  // 3. Process optional untrusted AI semantic hints with strict quote & ID verification
  if (input.aiSemanticHints && input.aiSemanticHints.length > 0) {
    const existingQuotes = new Set(
      proposals.map((p) => normalizePhrase(p.evidenceQuote ?? '')).filter(Boolean),
    );
    for (const hint of input.aiSemanticHints) {
      const check = verifyQuote(incomingText, hint.quote);
      if (!check.valid || !check.matchedQuote) {
        rejectedAiHintCount += 1;
        continue;
      }
      const norm = normalizePhrase(check.matchedQuote);
      if (existingQuotes.has(norm)) continue;

      const verifiedBase = hint.relatedBaselineReqId
        ? baselineReqs.find((r) => r.id === hint.relatedBaselineReqId)
        : undefined;

      // Semantic similarity alone must never conclude identical/unchanged; route uncertain cases for review.
      const safeClassification: ScopeChangeClassification =
        hint.classificationHint === 'removed' && REMOVAL_VERB_RE.test(check.matchedQuote)
          ? 'removed'
          : verifiedBase && hint.classificationHint === 'modified'
            ? 'modified'
            : verifiedBase
              ? 'uncertain'
              : hint.classificationHint === 'added'
                ? 'added'
                : 'uncertain';

      const reqId = verifiedBase ? verifiedBase.id : allocateNextRequirementId(usedReqIds);
      if (!verifiedBase) usedReqIds.add(reqId);

      const prop: ScopeChangeProposal = {
        id: `prop-${randomUUID()}`,
        projectId,
        baselineId: baseline.id,
        sourceType,
        sourceId: input.sourceId,
        sourceLabel: input.sourceLabel,
        classification: safeClassification,
        relatedRequirementIds: verifiedBase ? [verifiedBase.id] : [],
        originalRequirement: verifiedBase,
        proposedRequirement:
          safeClassification !== 'removed'
            ? {
                id: reqId,
                category: verifiedBase?.category ?? 'functional',
                classification: safeClassification === 'uncertain' ? 'Unclear' : 'Confirmed',
                label: check.matchedQuote,
                sourceQuote: check.matchedQuote,
                explanation: hint.reason,
                verificationStatus: 'verified',
                origin: 'AI',
                priority: 'medium',
                approvalStatus: 'Pending',
              }
            : undefined,
        evidenceQuote: check.matchedQuote,
        verificationStatus: 'verified',
        confidence: 'medium',
        explanation: `${hint.reason} (AI-proposed; requires human confirmation)`,
        reviewStatus: safeClassification === 'uncertain' ? 'needs_clarification' : 'pending',
        createdAt: now,
      };
      prop.impact = analyzeProposalImpact(prop, baseline, projectType);
      proposals.push(prop);
      existingQuotes.add(norm);
    }
    if (rejectedAiHintCount > 0) {
      warnings.push(
        `Rejected ${rejectedAiHintCount} AI semantic hint(s) whose evidence quotes could not be verified verbatim.`,
      );
    }
  }

  return { proposals, rejectedAiHintCount, warnings };
}
