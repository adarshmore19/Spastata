import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from '@/App';
import type { AIProvider } from '@/services/ai/AIProvider';
import { AIService } from '@/services/ai/AIService';
import { runAnalysisPipeline } from '@/services/analysis/analysisPipeline';
import { rulesAnalysisService } from '@/services/analysisService';
import { analyzeRequest } from '../../rules/analyzer';
import {
  detectIntraRequestContradictions,
  verifyAIContradictionProposals,
} from '../../rules/contradictions';
import { extractExplicitDetails } from '../../rules/extractors';

describe('Requirement Contradiction Engine (P0-1)', () => {
  it('detects Example A: direct contradiction (completely offline vs real-time cloud sync)', () => {
    const text =
      'The website must work completely offline. All application data must synchronize with the cloud in real time.';
    const result = analyzeRequest(text, 'app');

    expect(result.conflicts?.length).toBeGreaterThanOrEqual(1);
    const conflict = result.conflicts?.find((c) => c.category === 'direct_contradiction');
    expect(conflict).toBeDefined();
    expect(conflict?.severity).toBe('critical');
    expect(conflict?.verificationStatus).toBe('verified');
    expect(conflict?.resolutionStatus).toBe('unresolved');
    expect(conflict?.firstQuote).toBe('The website must work completely offline.');
    expect(conflict?.secondQuote).toBe(
      'All application data must synchronize with the cloud in real time.',
    );
  });

  it('detects Example B: mutually exclusive registration decisions', () => {
    const text =
      'The application must not require user registration. Every user must have an individual authenticated account.';
    const result = analyzeRequest(text, 'app');

    const conflict = result.conflicts?.find((c) => c.category === 'mutually_exclusive');
    expect(conflict).toBeDefined();
    expect(conflict?.severity).toBe('critical');
    expect(conflict?.verificationStatus).toBe('verified');
  });

  it('detects Example C: numeric conflict between page limit and enumerated page list', () => {
    const text =
      'The website must contain exactly five pages. We need separate pages for Home, About, Services, Products, Blog, Contact and Careers.';
    const result = analyzeRequest(text, 'website');

    const conflict = result.conflicts?.find((c) => c.category === 'numeric_conflict');
    expect(conflict).toBeDefined();
    expect(conflict?.firstQuote).toBe('five pages');
    expect(conflict?.secondQuote).toContain('Home, About, Services, Products, Blog, Contact');
    expect(conflict?.verificationStatus).toBe('verified');
  });

  it('detects Example D: timeline inconsistency for 3-day full enterprise CRM & dashboard scope', () => {
    const text =
      'The entire project must be delivered within three days. Include a complete custom CRM, payment integration, analytics and an admin dashboard.';
    const result = analyzeRequest(text, 'app');

    const conflict = result.conflicts?.find((c) => c.category === 'timeline_inconsistency');
    expect(conflict).toBeDefined();
    expect(conflict?.severity).toBe('critical');
    expect(conflict?.verificationStatus).toBe('verified');
  });

  it('classifies budget and scope tension strictly as a potential risk, not a logical contradiction', () => {
    const text =
      'Budget is $800 total. Build an e-commerce platform with custom CRM, payment integration, analytics and an admin dashboard.';
    const result = analyzeRequest(text, 'app');

    const risk = result.conflicts?.find((c) => c.category === 'budget_scope_tension');
    expect(risk).toBeDefined();
    expect(risk?.isPotentialRisk).toBe(true);
    expect(risk?.severity).toBe('medium');
    expect(risk?.verificationStatus).toBe('verified');
  });

  it('detects technical constraint conflicts and conditional conflicts', () => {
    const techText =
      'Build a static HTML website only with no backend. Store accounts in PostgreSQL.';
    const techResult = analyzeRequest(techText, 'website');
    expect(techResult.conflicts?.some((c) => c.category === 'technical_conflict')).toBe(true);

    const conditionalText =
      'Never store any customer data on our servers. When checkout finishes, store every customer order profile for support.';
    const condResult = analyzeRequest(conditionalText, 'app');
    expect(condResult.conflicts?.some((c) => c.category === 'conditional_conflict')).toBe(true);
  });

  it('avoids false positives on compatible requirements, asset milestones, and sub-page counts', () => {
    const benignRequests = [
      'Rebuild our 8-page marketing site in Webflow by June 30, 2026. Deliverables: homepage, 5 product pages, pricing page, and contact form. Budget cap is $6,500. Client provides all copy and brand assets by May 15, 2026.',
      'Build a website with optional guest checkout without registration, while registered members can create an optional account.',
      'Create a clean 6-page portfolio website in React with dark mode and contact form.',
    ];

    for (const text of benignRequests) {
      const entities = extractExplicitDetails(text);
      const conflicts = detectIntraRequestContradictions(text, entities);
      expect(conflicts).toHaveLength(0);
    }
  });

  it('detects multiple distinct conflicts within a single request', () => {
    const text =
      'The website must contain exactly 4 pages. We need separate pages for Home, About, Services, Pricing, Blog and Contact. The app must work completely offline, and all application data must synchronize with the cloud in real time.';
    const result = analyzeRequest(text, 'website');

    const categories = new Set(result.conflicts?.map((c) => c.category));
    expect(categories.has('numeric_conflict')).toBe(true);
    expect(categories.has('direct_contradiction')).toBe(true);
    expect(result.conflicts?.every((c) => c.verificationStatus === 'verified')).toBe(true);
  });

  it('rejects unverifiable AI-proposed conflict evidence and preserves verified ones', async () => {
    const verified = verifyAIContradictionProposals('The site must launch on iOS only.', [
      {
        category: 'technical_conflict',
        severity: 'high',
        firstStatement: 'iOS exclusive release',
        secondStatement: 'Fabricated Android demand',
        firstQuote: 'iOS only',
        secondQuote: 'Must ship full Android app simultaneously', // Fabricated quote
        explanation: 'Should be rejected.',
        recommendedQuestion: 'Confirm platform.',
      },
    ]);

    expect(verified.verified).toHaveLength(0);
    expect(verified.rejectedCount).toBe(1);

    const fakeProvider: AIProvider = {
      name: 'mock-ai',
      model: 'mock-model',
      extractStructured: vi.fn().mockResolvedValue({
        provider: 'mock-ai',
        model: 'mock-model',
        durationMs: 4,
        rawText: JSON.stringify({
          items: [
            {
              label: 'React frontend',
              quote: 'React frontend',
              candidateCategory: 'explicit',
              category: 'constraint',
              reason: 'Named frontend framework.',
            },
          ],
          conflicts: [
            {
              category: 'technical_conflict',
              severity: 'high',
              firstStatement: 'Static only',
              secondStatement: 'Fabricated DB',
              firstQuote: 'React frontend',
              secondQuote: 'Nonexistent PostgreSQL quote',
              explanation: 'Fabricated conflict.',
              recommendedQuestion: 'Verify stack.',
            },
          ],
          context: { projectType: 'website', summary: 'Advisory' },
        }),
      }),
    };

    const result = await runAnalysisPipeline('Build a React frontend marketing site.', 'website', {
      aiService: new AIService(fakeProvider),
      providerName: 'mock-ai',
      modelName: 'mock-model',
    });

    expect(result.conflicts ?? []).toHaveLength(0);
    expect(result.verification.discardedCount).toBe(1);
    expect(result.warnings.some((w) => /conflict proposal/i.test(w))).toBe(true);
  });

  it('allows resolving conflicts in the UI only with an explicit decision note and preserves decision history', async () => {
    render(<App analysisService={rulesAnalysisService} />);

    const textarea = screen.getByLabelText(/^Client request$/i);
    fireEvent.change(textarea, {
      target: {
        value:
          'The website must work completely offline. All application data must synchronize with the cloud in real time.',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /Analyse/i }));

    const conflictPanel = await screen.findByTestId('conflict-analysis-panel');
    expect(within(conflictPanel).getByText('Critical')).toBeInTheDocument();
    expect(within(conflictPanel).getByText('Unresolved')).toBeInTheDocument();

    fireEvent.click(within(conflictPanel).getByRole('button', { name: /Mark resolved/i }));
    fireEvent.click(within(conflictPanel).getByRole('button', { name: /Save decision/i }));

    // Requires explicit explanation
    expect(
      within(conflictPanel).getByText(/explicit decision or explanation is required/i),
    ).toBeInTheDocument();

    fireEvent.change(within(conflictPanel).getByLabelText(/Decision explanation/i), {
      target: { value: 'Client confirmed offline caching with sync on reconnect.' },
    });
    fireEvent.click(within(conflictPanel).getByRole('button', { name: /Save decision/i }));

    expect(within(conflictPanel).getByText('Resolved')).toBeInTheDocument();
    expect(within(conflictPanel).getByText(/Decision log \(1\)/i)).toBeInTheDocument();
    expect(
      within(conflictPanel).getByText(/Client confirmed offline caching with sync on reconnect/i),
    ).toBeInTheDocument();
  });
});
