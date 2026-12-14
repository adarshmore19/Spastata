import type {
  AnalysisResult,
  ApprovedChangeRecord,
  BriefVersion,
  BriefVersionDiff,
  ClientQuestion,
  ContradictionFinding,
  DeliverableItem,
  MissingDecision,
  ProjectBrief,
  Requirement,
  SessionBriefVersion,
} from './types';
import { compareBriefVersions } from '@rules/versionDiff';

export const SESSION_HISTORY_STORAGE_KEY = 'spastata.session.brief_history.v1';

export interface StoredSessionWorkspaceState {
  v: 1;
  savedAt: string;
  requestText: string;
  analyzedSourceText: string;
  projectType: AnalysisResult['projectType'];
  analysisResult: AnalysisResult;
  requirements: Requirement[];
  missingDecisions: MissingDecision[];
  conflicts: ContradictionFinding[];
  brief: ProjectBrief;
  deliverables: DeliverableItem[];
  questions?: ClientQuestion[];
  versions: SessionBriefVersion[];
  activeReplyRound: number;
  roundHasApprovedChanges: boolean;
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Reads multi-round brief history strictly from browser sessionStorage.
 * Never reads or writes localStorage, IndexedDB, or server storage.
 */
export function loadSessionWorkspaceState(): StoredSessionWorkspaceState | null {
  if (typeof window === 'undefined' || !window.sessionStorage) {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(SESSION_HISTORY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSessionWorkspaceState>;
    if (
      parsed.v !== 1 ||
      !Array.isArray(parsed.versions) ||
      !parsed.analysisResult ||
      !parsed.brief
    ) {
      return null;
    }
    return parsed as StoredSessionWorkspaceState;
  } catch {
    return null;
  }
}

export function saveSessionWorkspaceState(state: StoredSessionWorkspaceState): void {
  if (typeof window === 'undefined' || !window.sessionStorage) {
    return;
  }
  try {
    window.sessionStorage.setItem(SESSION_HISTORY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore browser session quota issues gracefully; in-memory state stays intact.
  }
}

export function clearSessionWorkspaceState(): void {
  if (typeof window === 'undefined' || !window.sessionStorage) {
    return;
  }
  try {
    window.sessionStorage.removeItem(SESSION_HISTORY_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors gracefully.
  }
}

export function createInitialSessionVersion(params: {
  requirements: readonly Requirement[];
  missingDecisions: readonly MissingDecision[];
  conflicts: readonly ContradictionFinding[];
  brief: ProjectBrief;
  timestamp?: string;
}): SessionBriefVersion {
  const timestamp = params.timestamp ?? new Date().toISOString();
  return {
    versionId: 'sess-v1',
    versionNumber: 1,
    parentVersionId: null,
    timestamp,
    sourceReplyRound: 0,
    approvedChanges: [],
    requirementSnapshot: deepClone([...params.requirements]),
    missingSnapshot: deepClone([...params.missingDecisions]),
    conflictSnapshot: deepClone([...params.conflicts]),
    briefSnapshot: deepClone(params.brief),
    changeSummary: 'Initial project requirements.',
  };
}

export function createNextSessionVersion(
  previousVersions: readonly SessionBriefVersion[],
  params: {
    replyRound: number;
    approvedChanges: readonly ApprovedChangeRecord[];
    requirements: readonly Requirement[];
    missingDecisions: readonly MissingDecision[];
    conflicts: readonly ContradictionFinding[];
    brief: ProjectBrief;
    timestamp?: string;
  },
): SessionBriefVersion {
  const latest = previousVersions[previousVersions.length - 1];
  const nextNumber = latest ? latest.versionNumber + 1 : 1;
  const timestamp = params.timestamp ?? new Date().toISOString();
  const labels = params.approvedChanges
    .map((change) => change.label.replace(/\s+/g, ' ').trim())
    .slice(0, 3);
  const suffix =
    params.approvedChanges.length > 3 ? ` (+${params.approvedChanges.length - 3} more)` : '';
  const summaryDetail =
    labels.length > 0 ? `${labels.join('; ')}${suffix}.` : 'Approved client reply updates.';

  return {
    versionId: `sess-v${nextNumber}`,
    versionNumber: nextNumber,
    parentVersionId: latest?.versionId ?? null,
    timestamp,
    sourceReplyRound: params.replyRound,
    approvedChanges: deepClone([...params.approvedChanges]),
    requirementSnapshot: deepClone([...params.requirements]),
    missingSnapshot: deepClone([...params.missingDecisions]),
    conflictSnapshot: deepClone([...params.conflicts]),
    briefSnapshot: deepClone(params.brief),
    changeSummary: `Client reply round ${params.replyRound} approved. ${summaryDetail}`,
  };
}

function adaptSessionVersionToBriefVersion(version: SessionBriefVersion): BriefVersion {
  return {
    id: version.versionId,
    projectId: 'anonymous-session',
    parentVersionId: version.parentVersionId ?? undefined,
    versionNumber: version.versionNumber,
    authorId: 'session-user',
    authorName: 'Session workspace',
    description: version.changeSummary,
    changeSummary: version.changeSummary,
    approvalStatus: 'approved',
    briefSnapshot: version.briefSnapshot,
    requirementSnapshot: version.requirementSnapshot,
    missingSnapshot: version.missingSnapshot,
    conflictSnapshot: version.conflictSnapshot,
    createdAt: version.timestamp,
  };
}

/**
 * Compares any two immutable in-session brief versions using P0 canonical requirement diffing.
 */
export function compareSessionBriefVersions(
  fromVersion: SessionBriefVersion,
  toVersion: SessionBriefVersion,
): BriefVersionDiff {
  return compareBriefVersions(
    adaptSessionVersionToBriefVersion(fromVersion),
    adaptSessionVersionToBriefVersion(toVersion),
  );
}
