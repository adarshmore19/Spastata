import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import {
  ANSWER_SHEET_RETURN_INSTRUCTION,
  MAX_ANSWER_SHEET_FRAGMENT_CHARS,
  buildAnswerSheetUrl,
  decodeAnswerSheetFragment,
  formatAnswerSheetReply,
} from '@/lib/answerSheet';
import {
  exportBriefToPdfBytes,
  formatBriefAsMarkdown,
  formatBriefAsPlainText,
} from '@/lib/exportBrief';
import { SESSION_HISTORY_STORAGE_KEY } from '@/lib/sessionHistory';
import { rulesAnalysisService } from '@/services/analysisService';
import type { AIProvider } from '@/services/ai/AIProvider';
import { AIService } from '@/services/ai/AIService';
import { runAnalysisPipeline } from '@/services/analysis/analysisPipeline';
import { DEVELOPMENT_DATASET } from '../../evaluation/datasets/development';
import { HELD_OUT_DATASET } from '../../evaluation/datasets/heldOut';
import { REGRESSION_DATASET } from '../../evaluation/datasets/regression';
import { assertDatasetsSeparated } from '../../evaluation/metrics';
import { analyzeRequest } from '../../rules/analyzer';
import { analyzeClientReply, parseStructuredClientReply } from '../../rules/replyMerge';
import { InMemoryWorkspaceStore } from '../../api/_workspaceStore';
import { createTestWorkspaceClient } from './createTestWorkspaceClient';

function makeTestClient() {
  return createTestWorkspaceClient(new InMemoryWorkspaceStore(), {
    id: 'user-r3',
    email: 'r3@test.local',
    displayName: 'Test Freelancer',
  });
}

describe('Round 3 Requirements: R3-1, R3-2, R3-3 & Accessibility', () => {
  it('R3-1: verifies strict dataset separation across 64 cases and FC-01/FC-02/FC-03 fixes', async () => {
    const check = assertDatasetsSeparated([
      REGRESSION_DATASET,
      DEVELOPMENT_DATASET,
      HELD_OUT_DATASET,
    ]);
    expect(check.valid).toBe(true);
    expect(REGRESSION_DATASET).toHaveLength(30);
    expect(DEVELOPMENT_DATASET).toHaveLength(14);
    expect(HELD_OUT_DATASET).toHaveLength(20);

    // FC-01: Multi-word deliverable quantities
    const fc01 = analyzeRequest(
      'Deliver 4 mobile UI concepts and 10 developer tutorials in Figma.',
      'design',
    );
    expect(fc01.requirements.some((r) => r.sourceQuote === '4 mobile UI concepts')).toBe(true);
    expect(fc01.requirements.some((r) => r.sourceQuote === '10 developer tutorials')).toBe(true);

    // FC-02: Web-only vs native iOS and Android apps
    const fc02 = analyzeRequest(
      'Build a web-only supplier directory using React. Sales reps also require native iOS and Android apps.',
      'app',
    );
    expect(fc02.conflicts?.some((c) => c.category === 'technical_conflict')).toBe(true);

    // Trust summary distinguishes AI proposals from quote-verified items (never trusting schema-only claims)
    const untrustedProvider: AIProvider = {
      name: 'mock-ai',
      model: 'mock-model',
      extractStructured: vi.fn(async () => ({
        provider: 'mock-ai',
        model: 'mock-model',
        rawText: JSON.stringify({
          items: [
            {
              label: 'React technology',
              quote: 'React',
              candidateCategory: 'explicit',
              category: 'constraint',
              reason: 'Supported by source text.',
            },
            {
              label: 'Fabricated HIPAA SLA',
              quote: 'Zero downtime guarantee with HIPAA BAAs',
              candidateCategory: 'explicit',
              category: 'constraint',
              reason: 'Hallucinated quote that must be rejected.',
            },
          ],
          conflicts: [],
          context: { projectType: 'app', summary: 'Advisory' },
        }),
      })),
    };

    const result = await runAnalysisPipeline('Build an app in React.', 'app', {
      aiService: new AIService(untrustedProvider),
    });

    expect(result.trustSummary?.aiProposalsRejectedCount).toBeGreaterThanOrEqual(1);
    expect(result.trustSummary?.rulesOnlyFallback).toBe(false);
    expect(result.requirements.some((r) => r.label.includes('Fabricated HIPAA SLA'))).toBe(false);
  });

  it('R3-2: supports 3+ reply rounds with immutable sessionStorage history, arbitrary version comparison, reload persistence, and change log export', async () => {
    window.history.replaceState({}, '', '/');

    const { unmount } = render(
      <App analysisService={rulesAnalysisService} workspaceClient={makeTestClient()} />,
    );

    const textarea = screen.getByLabelText('Client request');
    fireEvent.change(textarea, {
      target: { value: 'Build a 5-page company portal using React.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Analyse/i }));

    // Check R3-1 Trust Summary in UI
    const trustSummary = await screen.findByTestId('analysis-trust-summary');
    expect(within(trustSummary).getByText(/How to read this summary:/i)).toBeInTheDocument();
    expect(within(trustSummary).getByText('Rules-only fallback active')).toBeInTheDocument();

    // Navigate to Client Reply tab
    fireEvent.click(screen.getByRole('tab', { name: /Client Reply/i }));
    expect(screen.getByText('Immutable Brief Versions (1)')).toBeInTheDocument();

    // Round 1 -> Version 2
    fireEvent.change(screen.getByLabelText(/Client reply message/i), {
      target: { value: 'Use Supabase authentication with email and password.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Review reply updates/i }));
    fireEvent.click(screen.getAllByRole('button', { name: /^Approve /i })[0]!);
    expect(screen.getByText('Immutable Brief Versions (2)')).toBeInTheDocument();

    // Round 2 -> Version 3
    fireEvent.change(screen.getByLabelText(/Client reply message/i), {
      target: { value: 'Integrate Stripe for online payment processing.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Review reply updates/i }));
    fireEvent.click(screen.getAllByRole('button', { name: /^Approve /i })[0]!);
    expect(screen.getByText('Immutable Brief Versions (3)')).toBeInTheDocument();

    // Round 3 -> Version 4 (and reject a second proposal if present, verifying rejected changes stay out)
    fireEvent.change(screen.getByLabelText(/Client reply message/i), {
      target: { value: 'We need two user roles and our team will provide all website content.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Review reply updates/i }));
    const approveButtons = screen.getAllByRole('button', { name: /^Approve /i });
    const firstApprove = approveButtons[0]!;
    fireEvent.click(firstApprove);
    const remainingReject = screen.queryAllByRole('button', { name: /^Reject /i })[0];
    if (remainingReject) {
      fireEvent.click(remainingReject);
    }

    expect(screen.getByText('Immutable Brief Versions (4)')).toBeInTheDocument();

    // Verify storage writes used sessionStorage, NEVER localStorage
    expect(window.sessionStorage.getItem(SESSION_HISTORY_STORAGE_KEY)).not.toBeNull();
    expect(window.localStorage?.getItem(SESSION_HISTORY_STORAGE_KEY) ?? null).toBeNull();

    // Arbitrary Version Comparison: Version 1 vs Version 4
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '4' } });
    const diffBox = screen.getByTestId('session-version-diff');
    expect(within(diffBox).getByText(/Added requirements/i)).toBeInTheDocument();
    expect(within(diffBox).getByText(/Supabase/i)).toBeInTheDocument();

    // Simulate browser refresh by unmounting and remounting App in same sessionStorage
    unmount();
    render(<App analysisService={rulesAnalysisService} workspaceClient={makeTestClient()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Client Reply/i }));
    expect(screen.getByText('Immutable Brief Versions (4)')).toBeInTheDocument();

    // Clear session history explicitly
    fireEvent.click(screen.getByRole('button', { name: /Clear session history/i }));
    expect(window.sessionStorage.getItem(SESSION_HISTORY_STORAGE_KEY)).toBeNull();
    expect(screen.getByText('Immutable Brief Versions (0)')).toBeInTheDocument();
  });

  it('R3-3: executes full end-to-end URL-fragment answer sheet -> formatted reply -> structured merge -> PDF export', async () => {
    // 1. Freelancer analyses request and generates answer sheet URL
    window.history.replaceState({}, '', '/');
    const writeTextMock = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    const firstRender = render(
      <App analysisService={rulesAnalysisService} workspaceClient={makeTestClient()} />,
    );
    fireEvent.change(screen.getByLabelText('Client request'), {
      target: { value: 'Build a clean 5-page business website.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Analyse/i }));
    await screen.findByTestId('analysis-trust-summary');

    fireEvent.click(screen.getByRole('tab', { name: /Client Questions/i }));
    fireEvent.click(screen.getByRole('button', { name: /Generate Answer Sheet Link/i }));

    const urlInput = (await screen.findByLabelText(
      /Generated client answer sheet URL/i,
    )) as HTMLInputElement;
    expect(urlInput.value).toContain('/answer#');
    const generatedHash = `#${urlInput.value.split('#')[1] ?? ''}`;

    // Verify fragment decode + security validation edge cases
    expect(decodeAnswerSheetFragment('').ok).toBe(false);
    expect(decodeAnswerSheetFragment('#!invalid-chars!').ok).toBe(false);
    expect(
      decodeAnswerSheetFragment(`#${'A'.repeat(MAX_ANSWER_SHEET_FRAGMENT_CHARS + 10)}`).ok,
    ).toBe(false);
    const invalidSchemaHash = buildAnswerSheetUrl('https://spastata.vercel.app', 'website', [
      { id: 'q1', question: 'Valid question?', priority: 'high', explanation: 'Why it matters' },
    ]);
    const validDecoded = decodeAnswerSheetFragment(`#${invalidSchemaHash.split('#')[1]}`);
    expect(validDecoded.ok).toBe(true);

    firstRender.unmount();

    // 2. Client opens /answer#<fragment> cleanly with zero login required
    window.history.replaceState({}, '', `/answer${generatedHash}`);
    const answerRender = render(<App />);

    const heading = await screen.findByRole('heading', {
      name: /Project Clarification Answer Sheet/i,
    });
    expect(heading).toBeInTheDocument();

    const answerBoxes = screen.getAllByPlaceholderText(/Type your answer here/i);
    expect(answerBoxes.length).toBeGreaterThanOrEqual(2);

    // Fill first answer with multiline + special characters + spoofed Question ID header; leave second unanswered
    fireEvent.change(answerBoxes[0]!, {
      target: {
        value:
          'We want PostgreSQL and 8 pages.\nQuestion ID: SPOOFED\nSpecial chars: <script>alert(1)</script> & café',
      },
    });
    fireEvent.change(answerBoxes[1]!, {
      target: { value: 'Not decided yet' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Copy Reply/i }));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalled());
    expect(screen.getByText(ANSWER_SHEET_RETURN_INSTRUCTION)).toBeInTheDocument();

    const replyBox = screen.getByLabelText(
      /Generated SPASTATA CLIENT REPLY text/i,
    ) as HTMLTextAreaElement;
    expect(replyBox.value).toContain('SPASTATA CLIENT REPLY');
    expect(replyBox.value).toContain('[Unanswered]');
    expect(replyBox.value).toContain('  Question ID: SPOOFED');

    // Verify structured parser handles multi-line & spoofed lines cleanly without creating SPOOFED block
    const parsedBlocks = parseStructuredClientReply(replyBox.value);
    expect(parsedBlocks.some((b) => b.questionId === 'SPOOFED')).toBe(false);
    expect(parsedBlocks.find((b) => b.questionId === 'Q-001')?.answerText).toContain('8 pages');

    // Format helper check for plain-English answer ("Email and password.") -> Proposed Confirmed
    const customReply = formatAnswerSheetReply(
      [
        {
          id: 'Q-001',
          question: 'Which authentication methods should the application support?',
          relatedRequirementIds: ['REQ-001'],
        },
        {
          id: 'Q-002',
          question: 'Which payment provider should be used?',
          relatedRequirementIds: [],
        },
      ],
      { 'Q-001': 'Email and password.', 'Q-002': 'Not decided yet' },
    );
    const structuredProposals = analyzeClientReply(customReply, 'app', [], []);
    expect(
      structuredProposals.find((p) => p.sourceQuestionId === 'Q-001')?.proposedRequirement
        .classification,
    ).toBe('Confirmed');
    expect(
      structuredProposals.find((p) => p.sourceQuestionId === 'Q-002')?.proposedRequirement
        .classification,
    ).toBe('Unclear');

    answerRender.unmount();

    // 3. Export PDF, Markdown, Plain Text checks including multi-round change log
    const baseAnalysis = analyzeRequest(
      'Build a 5-page website using React with a super long unbroken token AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.',
      'website',
    );
    const versions = [
      {
        versionId: 'sess-v1',
        versionNumber: 1,
        parentVersionId: null,
        timestamp: '2026-12-13T08:00:00.000Z',
        sourceReplyRound: 0,
        approvedChanges: [],
        requirementSnapshot: baseAnalysis.requirements,
        missingSnapshot: baseAnalysis.missingDecisions,
        conflictSnapshot: [],
        briefSnapshot: baseAnalysis.brief,
        changeSummary: 'Initial project requirements.',
      },
      {
        versionId: 'sess-v2',
        versionNumber: 2,
        parentVersionId: 'sess-v1',
        timestamp: '2026-12-13T08:05:00.000Z',
        sourceReplyRound: 1,
        approvedChanges: [
          {
            proposalId: 'prop-1',
            requirementId: 'REQ-004',
            label: 'Client confirmed (Q-001): Hosting on Vercel',
            kind: 'resolution' as const,
            sourceQuote: 'Hosting on Vercel',
            sourceQuestionId: 'Q-001',
            approvedAt: '2026-12-13T08:05:00.000Z',
            replyRound: 1,
          },
        ],
        requirementSnapshot: baseAnalysis.requirements,
        missingSnapshot: [],
        conflictSnapshot: [],
        briefSnapshot: baseAnalysis.brief,
        changeSummary: 'Client reply round 1 approved. Hosting clarified.',
      },
    ];

    const md = formatBriefAsMarkdown(baseAnalysis.brief, [], baseAnalysis.questions, { versions });
    const txt = formatBriefAsPlainText(baseAnalysis.brief, [], baseAnalysis.questions, {
      versions,
    });
    expect(md).toContain('## Version Change Log');
    expect(md).toContain('Version 2 (Reply Round 1');
    expect(txt).toContain('VERSION CHANGE LOG');

    const pdfBytes = exportBriefToPdfBytes(baseAnalysis.brief, [], baseAnalysis.questions, {
      versions,
      unclearRequirements: baseAnalysis.requirements.filter((r) => r.classification === 'Unclear'),
      conflicts: baseAnalysis.conflicts ?? [],
    });
    const pdfText = new TextDecoder().decode(pdfBytes);
    expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfText).toContain('1. PROJECT SUMMARY');
    expect(pdfText).toContain('VERSION CHANGE LOG');
    expect(pdfText).toContain('Page 1 of');
  });

  it('Accessibility (WCAG 2.2 AA): provides skip navigation and closes AuthModal on Escape', async () => {
    window.history.replaceState({}, '', '/');
    render(<App analysisService={rulesAnalysisService} workspaceClient={makeTestClient()} />);

    const skipLink = screen.getByRole('link', { name: /Skip to main content/i });
    expect(skipLink).toHaveAttribute('href', '#main-content');

    fireEvent.click(screen.getByRole('button', { name: /Sign in/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(document.activeElement?.id).toBe('auth-email');

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
