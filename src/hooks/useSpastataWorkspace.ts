import { useCallback, useEffect, useMemo, useState } from 'react';
import { buildBriefFromAnalysis, deriveDeliverablesFromAnalysis } from '@/lib/briefBuilder';
import { AnalyzeRequestSchema } from '@/lib/schemas';
import {
  clearSessionWorkspaceState,
  createInitialSessionVersion,
  createNextSessionVersion,
  loadSessionWorkspaceState,
  saveSessionWorkspaceState,
} from '@/lib/sessionHistory';
import type {
  AnalysisResult,
  ApprovalStatus,
  ApprovedChangeRecord,
  ClientQuestion,
  ConflictResolutionStatus,
  ContradictionFinding,
  DeliverableItem,
  MissingDecision,
  ProjectBrief,
  ProjectType,
  ReplyMergeProposal,
  Requirement,
  SessionBriefVersion,
} from '@/lib/types';
import {
  defaultAnalysisService,
  DETERMINISTIC_DEMO_SCENARIO,
  rulesAnalysisService,
  type AnalysisService,
} from '@/services/analysisService';
import type { MockScenario } from '@/services/mockAnalyzer';
import { analyzeClientReply, applyApprovedReplyProposal } from '@rules/replyMerge';
import { buildTrustSummary } from '@rules/traceability';

export type WorkspaceView = 'analysis' | 'brief' | 'deliverables' | 'questions' | 'reply';

export function useSpastataWorkspace(service: AnalysisService = defaultAnalysisService) {
  const [restoredSession] = useState(() => loadSessionWorkspaceState());

  const [requestText, setRequestText] = useState(restoredSession?.requestText ?? '');
  const [analyzedSourceText, setAnalyzedSourceText] = useState(
    restoredSession?.analyzedSourceText ?? '',
  );
  const [projectType, setProjectType] = useState<ProjectType>(
    restoredSession?.projectType ?? 'website',
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [isDemoMode, setIsDemoMode] = useState(false);

  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(
    restoredSession?.analysisResult ?? null,
  );
  const [requirements, setRequirements] = useState<Requirement[]>(
    restoredSession?.requirements ?? [],
  );
  const [missingDecisions, setMissingDecisions] = useState<MissingDecision[]>(
    restoredSession?.missingDecisions ?? [],
  );
  const [conflicts, setConflicts] = useState<ContradictionFinding[]>(
    restoredSession?.conflicts ?? [],
  );
  const [brief, setBrief] = useState<ProjectBrief | null>(restoredSession?.brief ?? null);
  const [deliverables, setDeliverables] = useState<DeliverableItem[]>(
    restoredSession?.deliverables ?? [],
  );
  const [questions, setQuestions] = useState<ClientQuestion[]>(
    restoredSession?.questions ?? restoredSession?.analysisResult?.questions ?? [],
  );
  const [sessionVersions, setSessionVersions] = useState<SessionBriefVersion[]>(
    restoredSession?.versions ?? [],
  );
  const [activeReplyRound, setActiveReplyRound] = useState<number>(
    restoredSession?.activeReplyRound ?? 1,
  );
  const [roundHasApprovedChanges, setRoundHasApprovedChanges] = useState<boolean>(
    restoredSession?.roundHasApprovedChanges ?? false,
  );
  const [replyText, setReplyText] = useState('');
  const [replyProposals, setReplyProposals] = useState<ReplyMergeProposal[]>([]);
  const [activeRequirementId, setActiveRequirementId] = useState<string | null>(
    restoredSession?.requirements[0]?.id ?? null,
  );
  const [activeView, setActiveView] = useState<WorkspaceView>('analysis');

  useEffect(() => {
    if (!analysisResult || !brief || sessionVersions.length === 0) return;
    saveSessionWorkspaceState({
      v: 1,
      savedAt: new Date().toISOString(),
      requestText,
      analyzedSourceText,
      projectType,
      analysisResult,
      requirements,
      missingDecisions,
      conflicts,
      brief,
      deliverables,
      questions,
      versions: sessionVersions,
      activeReplyRound,
      roundHasApprovedChanges,
    });
  }, [
    activeReplyRound,
    analysisResult,
    analyzedSourceText,
    brief,
    conflicts,
    deliverables,
    missingDecisions,
    projectType,
    questions,
    requestText,
    requirements,
    roundHasApprovedChanges,
    sessionVersions,
  ]);

  const handleTextChange = useCallback((value: string) => {
    setRequestText(value);
    setValidationError(null);
  }, []);

  const applyResult = useCallback((result: AnalysisResult, demoMode: boolean) => {
    setIsDemoMode(demoMode);
    setAnalysisResult(result);
    setAnalyzedSourceText(result.originalText);
    setRequirements(result.requirements);
    setMissingDecisions(result.missingDecisions);
    setConflicts(result.conflicts ?? []);
    setBrief(result.brief);
    const derivedDeliverables = deriveDeliverablesFromAnalysis(
      result.requirements,
      result.missingDecisions,
    );
    setDeliverables(derivedDeliverables);
    setQuestions(result.questions);
    setSessionVersions([
      createInitialSessionVersion({
        requirements: result.requirements,
        missingDecisions: result.missingDecisions,
        conflicts: result.conflicts ?? [],
        brief: result.brief,
        timestamp: result.analyzedAt,
      }),
    ]);
    setActiveReplyRound(1);
    setRoundHasApprovedChanges(false);
    setReplyText('');
    setReplyProposals([]);
    setActiveRequirementId(result.requirements[0]?.id ?? null);
    setActiveView('analysis');
  }, []);

  const runAnalysis = useCallback(
    async (
      textToAnalyze = requestText,
      typeToAnalyze = projectType,
      overrideService?: AnalysisService,
      demoMode = false,
    ) => {
      const parsed = AnalyzeRequestSchema.safeParse({
        text: textToAnalyze,
        projectType: typeToAnalyze,
      });

      if (!parsed.success) {
        setValidationError(
          parsed.error.issues[0]?.message ?? 'Please enter a client project request to analyse.',
        );
        return;
      }

      setValidationError(null);
      setError(null);
      setIsLoading(true);

      try {
        const activeService = overrideService ?? service;
        const result = await activeService.analyze({
          text: textToAnalyze,
          projectType: typeToAnalyze,
        });
        applyResult(result, demoMode);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to analyze request.');
      } finally {
        setIsLoading(false);
      }
    },
    [applyResult, projectType, requestText, service],
  );

  const runOfflineRules = useCallback(async () => {
    await runAnalysis(requestText, projectType, rulesAnalysisService, true);
  }, [projectType, requestText, runAnalysis]);

  const runDeterministicDemo = useCallback(async () => {
    setRequestText(DETERMINISTIC_DEMO_SCENARIO.text);
    setProjectType(DETERMINISTIC_DEMO_SCENARIO.projectType);
    await runAnalysis(
      DETERMINISTIC_DEMO_SCENARIO.text,
      DETERMINISTIC_DEMO_SCENARIO.projectType,
      rulesAnalysisService,
      true,
    );
  }, [runAnalysis]);

  const loadScenario = useCallback((scenario: MockScenario) => {
    setRequestText(scenario.text);
    setProjectType(scenario.projectType);
    setValidationError(null);
    setError(null);
  }, []);

  const clearSessionHistory = useCallback(() => {
    clearSessionWorkspaceState();
    setSessionVersions([]);
    setActiveReplyRound(1);
    setRoundHasApprovedChanges(false);
  }, []);

  const clearWorkspace = useCallback(() => {
    clearSessionWorkspaceState();
    setRequestText('');
    setAnalyzedSourceText('');
    setValidationError(null);
    setError(null);
    setIsDemoMode(false);
    setAnalysisResult(null);
    setRequirements([]);
    setMissingDecisions([]);
    setConflicts([]);
    setBrief(null);
    setDeliverables([]);
    setQuestions([]);
    setSessionVersions([]);
    setActiveReplyRound(1);
    setRoundHasApprovedChanges(false);
    setReplyText('');
    setReplyProposals([]);
    setActiveRequirementId(null);
    setActiveView('analysis');
  }, []);

  const updateRequirement = useCallback(
    (id: string, patch: { label?: string; suggestedClarification?: string }) => {
      const now = new Date().toISOString();
      setRequirements((prev) => {
        const next = prev.map((req) => {
          if (req.id !== id) return req;
          const historyEntries = [...(req.modificationHistory ?? [])];
          if (patch.label !== undefined && patch.label !== req.label) {
            historyEntries.push({
              timestamp: now,
              actor: 'User',
              action: 'edited',
              field: 'label',
              previousValue: req.label,
              newValue: patch.label,
            });
          }
          return {
            ...req,
            ...patch,
            modificationHistory: historyEntries,
          };
        });
        if (analysisResult) {
          setBrief((currentBrief) => {
            if (!currentBrief) return currentBrief;
            const rebuilt = buildBriefFromAnalysis(
              analysisResult.projectType,
              next,
              missingDecisions,
            );
            return {
              ...currentBrief,
              confirmedItems: rebuilt.confirmedItems,
              unclearItems: rebuilt.unclearItems,
            };
          });
        }
        return next;
      });
    },
    [analysisResult, missingDecisions],
  );

  const setRequirementApproval = useCallback(
    (id: string, status: ApprovalStatus) => {
      const now = new Date().toISOString();
      setRequirements((prev) => {
        const next = prev.map((req) =>
          req.id === id
            ? {
                ...req,
                approvalStatus: status,
                modificationHistory: [
                  ...(req.modificationHistory ?? []),
                  {
                    timestamp: now,
                    actor: 'User' as const,
                    action: status.toLowerCase(),
                    field: 'approvalStatus',
                    previousValue: req.approvalStatus ?? 'Pending',
                    newValue: status,
                  },
                ],
              }
            : req,
        );
        if (analysisResult) {
          setBrief((currentBrief) => {
            if (!currentBrief) return currentBrief;
            const rebuilt = buildBriefFromAnalysis(
              analysisResult.projectType,
              next,
              missingDecisions,
            );
            return {
              ...currentBrief,
              confirmedItems: rebuilt.confirmedItems,
              unclearItems: rebuilt.unclearItems,
            };
          });
          setDeliverables(deriveDeliverablesFromAnalysis(next, missingDecisions));
        }
        return next;
      });
    },
    [analysisResult, missingDecisions],
  );

  const resetBriefDraft = useCallback(() => {
    if (!analysisResult) return;
    setBrief(buildBriefFromAnalysis(analysisResult.projectType, requirements, missingDecisions));
  }, [analysisResult, missingDecisions, requirements]);

  const analyzeReply = useCallback(
    (textToMerge = replyText) => {
      if (!analysisResult || !textToMerge.trim()) return;
      const nextRound = roundHasApprovedChanges ? activeReplyRound + 1 : activeReplyRound;
      if (nextRound !== activeReplyRound) {
        setActiveReplyRound(nextRound);
        setRoundHasApprovedChanges(false);
      }
      const proposals = analyzeClientReply(
        textToMerge,
        analysisResult.projectType,
        requirements,
        missingDecisions,
        nextRound,
      );
      setReplyProposals(proposals);
    },
    [
      activeReplyRound,
      analysisResult,
      missingDecisions,
      replyText,
      requirements,
      roundHasApprovedChanges,
    ],
  );

  const approveReplyProposal = useCallback(
    (proposalId: string) => {
      const proposal = replyProposals.find((p) => p.id === proposalId);
      if (!proposal || proposal.status !== 'pending' || !analysisResult) return;

      const applied = applyApprovedReplyProposal(
        requirements,
        missingDecisions,
        proposal,
        activeReplyRound,
      );
      const nextBrief = buildBriefFromAnalysis(
        analysisResult.projectType,
        applied.requirements,
        applied.missingDecisions,
      );
      setRequirements(applied.requirements);
      setMissingDecisions(applied.missingDecisions);
      setBrief(nextBrief);
      setDeliverables(
        deriveDeliverablesFromAnalysis(applied.requirements, applied.missingDecisions),
      );

      const resolvedSet = new Set(proposal.resolvesMissingIds);
      if (resolvedSet.size > 0) {
        setQuestions((prev) =>
          prev.filter((q) => !q.relatedItemId || !resolvedSet.has(q.relatedItemId)),
        );
      }

      const now = new Date().toISOString();
      const targetId = proposal.existingRequirement?.id ?? proposal.proposedRequirement.id;
      const changeRecord: ApprovedChangeRecord = {
        proposalId: proposal.id,
        requirementId: targetId,
        label: proposal.proposedRequirement.label,
        kind: proposal.kind,
        sourceQuote: proposal.proposedRequirement.sourceQuote,
        sourceQuestionId: proposal.sourceQuestionId,
        approvedAt: now,
        replyRound: activeReplyRound,
      };
      setSessionVersions((prev) => {
        const base =
          prev.length > 0
            ? prev
            : [
                createInitialSessionVersion({
                  requirements,
                  missingDecisions,
                  conflicts,
                  brief: brief ?? analysisResult.brief,
                  timestamp: analysisResult.analyzedAt,
                }),
              ];
        return [
          ...base,
          createNextSessionVersion(base, {
            replyRound: activeReplyRound,
            approvedChanges: [changeRecord],
            requirements: applied.requirements,
            missingDecisions: applied.missingDecisions,
            conflicts,
            brief: nextBrief,
            timestamp: now,
          }),
        ];
      });
      setRoundHasApprovedChanges(true);

      setReplyProposals((prev) =>
        prev.map((item) => (item.id === proposalId ? { ...item, status: 'approved' } : item)),
      );
    },
    [
      activeReplyRound,
      analysisResult,
      brief,
      conflicts,
      missingDecisions,
      replyProposals,
      requirements,
    ],
  );

  const approveAllReplyProposals = useCallback(() => {
    if (!analysisResult) return;
    const pending = replyProposals.filter((p) => p.status === 'pending');
    if (pending.length === 0) return;

    let nextReqs = [...requirements];
    let nextMissing = [...missingDecisions];
    const resolvedAll = new Set<string>();
    const changeRecords: ApprovedChangeRecord[] = [];
    const now = new Date().toISOString();

    for (const proposal of pending) {
      const applied = applyApprovedReplyProposal(nextReqs, nextMissing, proposal, activeReplyRound);
      nextReqs = applied.requirements;
      nextMissing = applied.missingDecisions;
      proposal.resolvesMissingIds.forEach((id) => resolvedAll.add(id));
      changeRecords.push({
        proposalId: proposal.id,
        requirementId: proposal.existingRequirement?.id ?? proposal.proposedRequirement.id,
        label: proposal.proposedRequirement.label,
        kind: proposal.kind,
        sourceQuote: proposal.proposedRequirement.sourceQuote,
        sourceQuestionId: proposal.sourceQuestionId,
        approvedAt: now,
        replyRound: activeReplyRound,
      });
    }

    const nextBrief = buildBriefFromAnalysis(analysisResult.projectType, nextReqs, nextMissing);
    setRequirements(nextReqs);
    setMissingDecisions(nextMissing);
    setBrief(nextBrief);
    setDeliverables(deriveDeliverablesFromAnalysis(nextReqs, nextMissing));

    if (resolvedAll.size > 0) {
      setQuestions((prev) =>
        prev.filter((q) => !q.relatedItemId || !resolvedAll.has(q.relatedItemId)),
      );
    }

    setSessionVersions((prev) => {
      const base =
        prev.length > 0
          ? prev
          : [
              createInitialSessionVersion({
                requirements,
                missingDecisions,
                conflicts,
                brief: brief ?? analysisResult.brief,
                timestamp: analysisResult.analyzedAt,
              }),
            ];
      return [
        ...base,
        createNextSessionVersion(base, {
          replyRound: activeReplyRound,
          approvedChanges: changeRecords,
          requirements: nextReqs,
          missingDecisions: nextMissing,
          conflicts,
          brief: nextBrief,
          timestamp: now,
        }),
      ];
    });
    setRoundHasApprovedChanges(true);

    const approvedIds = new Set(pending.map((p) => p.id));
    setReplyProposals((prev) =>
      prev.map((item) => (approvedIds.has(item.id) ? { ...item, status: 'approved' } : item)),
    );
  }, [
    activeReplyRound,
    analysisResult,
    brief,
    conflicts,
    missingDecisions,
    replyProposals,
    requirements,
  ]);

  const rejectReplyProposal = useCallback((proposalId: string) => {
    setReplyProposals((prev) =>
      prev.map((item) => (item.id === proposalId ? { ...item, status: 'rejected' } : item)),
    );
  }, []);

  const resolveConflict = useCallback(
    (conflictId: string, status: ConflictResolutionStatus, note: string) => {
      const trimmedNote = note.trim();
      if (!trimmedNote) return;

      const decidedAt = new Date().toISOString();
      setConflicts((prev) =>
        prev.map((conflict) =>
          conflict.id === conflictId
            ? {
                ...conflict,
                resolutionStatus: status,
                decisionNote: trimmedNote,
                decisionHistory: [
                  ...conflict.decisionHistory,
                  {
                    status,
                    note: trimmedNote,
                    decidedBy: 'User',
                    decidedAt,
                  },
                ],
              }
            : conflict,
        ),
      );
    },
    [],
  );

  const toggleDeliverable = useCallback((id: string) => {
    setDeliverables((prev) =>
      prev.map((item) => (item.id === id ? { ...item, completed: !item.completed } : item)),
    );
  }, []);

  const updateDeliverableTitle = useCallback((id: string, title: string) => {
    setDeliverables((prev) => prev.map((item) => (item.id === id ? { ...item, title } : item)));
  }, []);

  const addDeliverable = useCallback((title: string) => {
    setDeliverables((prev) => [
      ...prev,
      {
        id: `deliv-custom-${Date.now()}`,
        title,
        completed: false,
        source: 'custom',
      },
    ]);
  }, []);

  const removeDeliverable = useCallback((id: string) => {
    setDeliverables((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const updateQuestion = useCallback((id: string, questionText: string) => {
    setQuestions((prev) =>
      prev.map((item) => (item.id === id ? { ...item, question: questionText } : item)),
    );
  }, []);

  const relatedItemLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const req of requirements) {
      map.set(req.id, req.label);
    }
    for (const miss of missingDecisions) {
      map.set(miss.id, miss.label);
    }
    return map;
  }, [missingDecisions, requirements]);

  const trustSummary = useMemo(() => {
    if (!analysisResult) return null;
    return buildTrustSummary(
      requirements,
      missingDecisions,
      conflicts,
      analysisResult.verification,
      { rulesOnlyFallback: analysisResult.reviewLevel === 'rules_only' },
    );
  }, [analysisResult, conflicts, missingDecisions, requirements]);

  return {
    requestText,
    analyzedSourceText,
    projectType,
    isLoading,
    isDemoMode,
    error,
    validationError,
    analysisResult,
    requirements,
    missingDecisions,
    conflicts,
    trustSummary,
    brief,
    deliverables,
    questions,
    sessionVersions,
    activeReplyRound,
    replyText,
    replyProposals,
    activeRequirementId,
    activeView,
    relatedItemLabels,
    setProjectType,
    setReplyText,
    setActiveRequirementId,
    setActiveView,
    setBrief,
    handleTextChange,
    runAnalysis,
    runOfflineRules,
    runDeterministicDemo,
    analyzeReply,
    approveReplyProposal,
    approveAllReplyProposals,
    rejectReplyProposal,
    resolveConflict,
    loadScenario,
    clearWorkspace,
    clearSessionHistory,
    updateRequirement,
    setRequirementApproval,
    resetBriefDraft,
    toggleDeliverable,
    updateDeliverableTitle,
    addDeliverable,
    removeDeliverable,
    updateQuestion,
  };
}
