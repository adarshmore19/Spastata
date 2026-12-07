import { useCallback, useMemo, useState } from 'react';
import { buildBriefFromAnalysis, deriveDeliverablesFromAnalysis } from '@/lib/briefBuilder';
import { AnalyzeRequestSchema } from '@/lib/schemas';
import type {
  AnalysisResult,
  ClientQuestion,
  DeliverableItem,
  MissingDecision,
  ProjectBrief,
  ProjectType,
  ReplyMergeProposal,
  Requirement,
} from '@/lib/types';
import {
  defaultAnalysisService,
  DETERMINISTIC_DEMO_SCENARIO,
  rulesAnalysisService,
  type AnalysisService,
} from '@/services/analysisService';
import type { MockScenario } from '@/services/mockAnalyzer';
import { analyzeClientReply, applyApprovedReplyProposal } from '@rules/replyMerge';

export type WorkspaceView = 'analysis' | 'brief' | 'deliverables' | 'questions' | 'reply';

export function useSpastataWorkspace(service: AnalysisService = defaultAnalysisService) {
  const [requestText, setRequestText] = useState('');
  const [analyzedSourceText, setAnalyzedSourceText] = useState('');
  const [projectType, setProjectType] = useState<ProjectType>('website');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [isDemoMode, setIsDemoMode] = useState(false);

  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [requirements, setRequirements] = useState<Requirement[]>([]);
  const [missingDecisions, setMissingDecisions] = useState<MissingDecision[]>([]);
  const [brief, setBrief] = useState<ProjectBrief | null>(null);
  const [deliverables, setDeliverables] = useState<DeliverableItem[]>([]);
  const [questions, setQuestions] = useState<ClientQuestion[]>([]);
  const [replyText, setReplyText] = useState('');
  const [replyProposals, setReplyProposals] = useState<ReplyMergeProposal[]>([]);
  const [activeRequirementId, setActiveRequirementId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<WorkspaceView>('analysis');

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
    setBrief(result.brief);
    setDeliverables(deriveDeliverablesFromAnalysis(result.requirements, result.missingDecisions));
    setQuestions(result.questions);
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

  const clearWorkspace = useCallback(() => {
    setRequestText('');
    setAnalyzedSourceText('');
    setValidationError(null);
    setError(null);
    setIsDemoMode(false);
    setAnalysisResult(null);
    setRequirements([]);
    setMissingDecisions([]);
    setBrief(null);
    setDeliverables([]);
    setQuestions([]);
    setReplyText('');
    setReplyProposals([]);
    setActiveRequirementId(null);
    setActiveView('analysis');
  }, []);

  const updateRequirement = useCallback(
    (id: string, patch: { label?: string; suggestedClarification?: string }) => {
      setRequirements((prev) => {
        const next = prev.map((req) => (req.id === id ? { ...req, ...patch } : req));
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

  const resetBriefDraft = useCallback(() => {
    if (!analysisResult) return;
    setBrief(buildBriefFromAnalysis(analysisResult.projectType, requirements, missingDecisions));
  }, [analysisResult, missingDecisions, requirements]);

  const analyzeReply = useCallback(
    (textToMerge = replyText) => {
      if (!analysisResult || !textToMerge.trim()) return;
      const proposals = analyzeClientReply(
        textToMerge,
        analysisResult.projectType,
        requirements,
        missingDecisions,
      );
      setReplyProposals(proposals);
    },
    [analysisResult, missingDecisions, replyText, requirements],
  );

  const approveReplyProposal = useCallback(
    (proposalId: string) => {
      const proposal = replyProposals.find((p) => p.id === proposalId);
      if (!proposal || proposal.status !== 'pending' || !analysisResult) return;

      const applied = applyApprovedReplyProposal(requirements, missingDecisions, proposal);
      setRequirements(applied.requirements);
      setMissingDecisions(applied.missingDecisions);
      setBrief(
        buildBriefFromAnalysis(
          analysisResult.projectType,
          applied.requirements,
          applied.missingDecisions,
        ),
      );
      setDeliverables(
        deriveDeliverablesFromAnalysis(applied.requirements, applied.missingDecisions),
      );

      const resolvedSet = new Set(proposal.resolvesMissingIds);
      if (resolvedSet.size > 0) {
        setQuestions((prev) =>
          prev.filter((q) => !q.relatedItemId || !resolvedSet.has(q.relatedItemId)),
        );
      }

      setReplyProposals((prev) =>
        prev.map((item) => (item.id === proposalId ? { ...item, status: 'approved' } : item)),
      );
    },
    [analysisResult, missingDecisions, replyProposals, requirements],
  );

  const rejectReplyProposal = useCallback((proposalId: string) => {
    setReplyProposals((prev) =>
      prev.map((item) => (item.id === proposalId ? { ...item, status: 'rejected' } : item)),
    );
  }, []);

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
    brief,
    deliverables,
    questions,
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
    rejectReplyProposal,
    loadScenario,
    clearWorkspace,
    updateRequirement,
    resetBriefDraft,
    toggleDeliverable,
    updateDeliverableTitle,
    addDeliverable,
    removeDeliverable,
    updateQuestion,
  };
}
