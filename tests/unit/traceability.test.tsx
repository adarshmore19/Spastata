import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from '@/App';
import { RequirementSchema } from '@/lib/schemas';
import type { AIProvider } from '@/services/ai/AIProvider';
import { AIService } from '@/services/ai/AIService';
import { runAnalysisPipeline } from '@/services/analysis/analysisPipeline';
import { rulesAnalysisService } from '@/services/analysisService';
import { analyzeRequest } from '../../rules/analyzer';
import { deduplicateRequirements } from '../../rules/deduplicate';
import { analyzeClientReply, applyApprovedReplyProposal } from '../../rules/replyMerge';

describe('Requirement Traceability System & Trust Report (P0-2)', () => {
  it('assigns deterministic canonical REQ-XXX IDs, provenance metadata, and exact source offsets', () => {
    const text = 'Build a modern 5-page React website with ₹50,000 budget.';
    const first = analyzeRequest(text, 'website');
    const second = analyzeRequest(text, 'website');

    expect(first.requirements).toHaveLength(4);
    expect(first.requirements.map((r) => r.id)).toEqual(second.requirements.map((r) => r.id));
    expect([...first.requirements.map((r) => r.id)].sort()).toEqual([
      'REQ-001',
      'REQ-002',
      'REQ-003',
      'REQ-004',
    ]);

    for (const req of first.requirements) {
      expect(req.id).toMatch(/^REQ-\d{3,}$/);
      expect(req.origin).toBe('Rules');
      expect(req.sourceDocumentId).toBe('initial-request');
      expect(req.createdAt).toBeTruthy();
      expect(req.modificationHistory?.length).toBeGreaterThanOrEqual(1);
      if (req.sourceQuote && req.sourceSpan) {
        expect(text.slice(req.sourceSpan.start, req.sourceSpan.end)).toBe(req.sourceQuote);
      }
    }

    expect(first.trustSummary).toBeDefined();
    expect(first.trustSummary?.ruleGeneratedCount).toBe(first.requirements.length);
    expect(first.trustSummary?.aiProposedCount).toBe(0);
  });

  it('keeps baseline REQ-XXX IDs stable when AI findings are merged and when client replies are processed', async () => {
    const text = 'Build a 5-page React website.';
    const baseline = analyzeRequest(text, 'website');
    const baselineIds = baseline.requirements.map((r) => [r.sourceQuote, r.id]);

    const provider: AIProvider = {
      name: 'mock-ai',
      model: 'mock-model',
      extractStructured: vi.fn().mockResolvedValue({
        provider: 'mock-ai',
        model: 'mock-model',
        rawText: JSON.stringify({
          items: [
            {
              label: '5-page layout',
              quote: '5-page',
              candidateCategory: 'explicit',
              category: 'deliverable',
              reason: 'Duplicate page count.',
            },
            {
              label: 'Marketing site positioning',
              quote: 'website',
              candidateCategory: 'explicit',
              category: 'objective',
              reason: 'Additional AI insight.',
            },
          ],
          context: { projectType: 'website', summary: 'Advisory' },
        }),
      }),
    };

    const combined = await runAnalysisPipeline(text, 'website', {
      aiService: new AIService(provider),
      providerName: 'mock-ai',
      modelName: 'mock-model',
    });

    for (const [quote, expectedId] of baselineIds) {
      const found = combined.requirements.find((r) => r.sourceQuote === quote);
      expect(found?.id).toBe(expectedId);
    }

    const aiAdded = combined.requirements.find((r) => r.origin === 'AI');
    expect(aiAdded).toBeDefined();
    expect(aiAdded?.approvalStatus).toBe('Pending');
    expect(aiAdded?.id).toMatch(/^REQ-\d{3,}$/);
    expect(new Set(combined.requirements.map((r) => r.id)).size).toBe(combined.requirements.length);

    // Reply merge must preserve existing unchanged IDs and allocate collision-safe REQ-XXX IDs
    const proposals = analyzeClientReply(
      'Budget is $5,000 and make it 8 pages.',
      'website',
      combined.requirements,
      combined.missingDecisions,
    );
    const budgetProp = proposals.find((p) => p.proposedRequirement.sourceQuote === '$5,000');
    const contradictionProp = proposals.find((p) => p.kind === 'contradiction');
    expect(budgetProp?.proposedRequirement.id).toMatch(/^REQ-\d{3,}$/);
    expect(combined.requirements.some((r) => r.id === budgetProp?.proposedRequirement.id)).toBe(
      false,
    );

    const afterBudget = applyApprovedReplyProposal(
      combined.requirements,
      combined.missingDecisions,
      budgetProp!,
    );
    expect(afterBudget.requirements.find((r) => r.sourceQuote === 'React')?.id).toBe(
      combined.requirements.find((r) => r.sourceQuote === 'React')?.id,
    );

    // Contradiction replacement retains existing ID slot and logs modification history
    const afterContradiction = applyApprovedReplyProposal(
      afterBudget.requirements,
      afterBudget.missingDecisions,
      contradictionProp!,
    );
    const updatedPages = afterContradiction.requirements.find((r) => r.sourceQuote === '8 pages');
    expect(updatedPages?.id).toBe(contradictionProp?.existingRequirement?.id);
    expect(updatedPages?.modificationHistory?.some((h) => h.action === 'reply_updated')).toBe(true);
  });

  it('links explicit requirement dependencies without promoting missing decisions into Confirmed', async () => {
    const text = 'Build an e-commerce store with payment integration and hosting setup.';
    const provider: AIProvider = {
      name: 'mock-ai',
      model: 'mock-model',
      extractStructured: vi.fn().mockResolvedValue({
        provider: 'mock-ai',
        model: 'mock-model',
        rawText: JSON.stringify({
          items: [
            {
              label: 'Payment integration support',
              quote: 'payment integration',
              candidateCategory: 'explicit',
              category: 'feature',
              reason: 'Requested checkout payment processing.',
            },
          ],
          context: { projectType: 'website', summary: 'Advisory' },
        }),
      }),
    };

    const result = await runAnalysisPipeline(text, 'website', {
      aiService: new AIService(provider),
      providerName: 'mock-ai',
      modelName: 'mock-model',
    });

    const payReq = result.requirements.find((r) => r.sourceQuote === 'payment integration');
    expect(payReq).toBeDefined();
    expect(payReq?.dependencies?.length).toBeGreaterThanOrEqual(1);
    expect(payReq?.dependencies?.[0]?.targetId).toBe('website-payments');
    expect(payReq?.dependencies?.[0]?.satisfied).toBe(false);
    expect(result.missingDecisions.some((m) => m.id === 'website-payments')).toBe(true);
  });

  it('maintains backward schema compatibility for minimal requirements and deduplicates cleanly', () => {
    const legacyReq = {
      id: 'legacy-1',
      category: 'constraint',
      classification: 'Confirmed' as const,
      label: 'Technology specified: React',
      sourceQuote: 'React',
      explanation: 'Explicit framework.',
      verificationStatus: 'verified' as const,
    };

    expect(RequirementSchema.safeParse(legacyReq).success).toBe(true);
    const deduped = deduplicateRequirements([legacyReq, { ...legacyReq, id: 'legacy-2' }]);
    expect(deduped).toHaveLength(1);
  });

  it('supports search by REQ-ID, origin filtering, approval transitions, and Trust Summary in UI', async () => {
    render(<App analysisService={rulesAnalysisService} />);

    fireEvent.click(screen.getByRole('button', { name: 'Explicit dates & scope' }));
    fireEvent.click(screen.getByRole('button', { name: /Analyse/i }));

    const trustSummary = await screen.findByTestId('analysis-trust-summary');
    expect(within(trustSummary).getByText('Total findings')).toBeInTheDocument();
    expect(within(trustSummary).getByText('Verified evidence')).toBeInTheDocument();

    // Edit REQ-001 label and verify ID stays REQ-001 + history shows up
    const editButtons = screen.getAllByRole('button', { name: /^Edit /i });
    fireEvent.click(editButtons[0]!);
    fireEvent.change(screen.getByLabelText('Requirement description'), {
      target: { value: 'Edited milestone requirement' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(screen.getByText('REQ-001')).toBeInTheDocument();
    expect(screen.getByText(/History \(2\)/i)).toBeInTheDocument();

    // Reject REQ-001 and verify it moves to Rejected badge & is excluded from Confirmed Brief
    fireEvent.click(screen.getByRole('button', { name: 'Reject REQ-001' }));
    expect(screen.getByText('Rejected')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Project Brief/i }));
    const preview = screen.getByLabelText('Rendered brief preview');
    expect(within(preview).queryByText('Edited milestone requirement')).not.toBeInTheDocument();

    // Back to Analysis tab: search by REQ-001 and filter by origin AI (empty) vs Rules
    fireEvent.click(screen.getByRole('tab', { name: /Analysis & Quotes/i }));
    const searchInput = screen.getByLabelText(/Search requirements by ID or description/i);
    fireEvent.change(searchInput, { target: { value: 'REQ-001' } });
    expect(screen.getByText('Edited milestone requirement')).toBeInTheDocument();
    expect(screen.queryByText('REQ-002')).not.toBeInTheDocument();

    const originSelect = screen.getByLabelText(/^Origin$/i);
    fireEvent.change(originSelect, { target: { value: 'AI' } });
    expect(screen.getByText(/No matching items found/i)).toBeInTheDocument();
  });
});
