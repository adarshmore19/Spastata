import { describe, expect, it } from 'vitest';
import { analyzeRequest } from '../../rules/analyzer';
import { analyzeClientReply, applyApprovedReplyProposal } from '../../rules/replyMerge';

describe('Client Reply Merge (I2)', () => {
  it('Scenario C: proposes confirmed requirements and missing resolutions from client reply without mutating state before approval', () => {
    const original = 'Build a website for my clothing store.';
    const baseline = analyzeRequest(original, 'website');
    const reply = "We need 8 pages, and we'll provide the content.";

    const proposals = analyzeClientReply(
      reply,
      'website',
      baseline.requirements,
      baseline.missingDecisions,
    );

    expect(proposals.length).toBeGreaterThanOrEqual(2);
    expect(proposals.every((p) => p.status === 'pending')).toBe(true);

    const pagesProposal = proposals.find((p) => p.proposedRequirement.sourceQuote === '8 pages');
    const contentProposal = proposals.find((p) =>
      (p.proposedRequirement.sourceQuote ?? '').toLowerCase().includes("we'll provide the content"),
    );

    expect(pagesProposal).toBeDefined();
    expect(pagesProposal?.proposedRequirement.classification).toBe('Confirmed');
    expect(pagesProposal?.proposedRequirement.verificationStatus).toBe('verified');
    expect(pagesProposal?.resolvesMissingIds).toContain('website-pages');

    expect(contentProposal).toBeDefined();
    expect(contentProposal?.proposedRequirement.classification).toBe('Confirmed');
    expect(contentProposal?.proposedRequirement.verificationStatus).toBe('verified');
    expect(contentProposal?.resolvesMissingIds).toContain('website-content');

    // Applying one proposal updates requirements and resolves matching missing decisions
    const afterPages = applyApprovedReplyProposal(
      baseline.requirements,
      baseline.missingDecisions,
      pagesProposal!,
    );
    expect(afterPages.requirements.some((r) => r.sourceQuote === '8 pages')).toBe(true);
    expect(afterPages.missingDecisions.some((m) => m.id === 'website-pages')).toBe(false);

    const afterContent = applyApprovedReplyProposal(
      afterPages.requirements,
      afterPages.missingDecisions,
      contentProposal!,
    );
    expect(
      afterContent.requirements.some((r) =>
        (r.sourceQuote ?? '').toLowerCase().includes("we'll provide the content"),
      ),
    ).toBe(true);
    expect(afterContent.missingDecisions.some((m) => m.id === 'website-content')).toBe(false);
  });

  it('Scenario D: flags contradictory page counts, preserves original evidence, and requires approval before replacing', () => {
    const original = 'Build 5 pages.';
    const baseline = analyzeRequest(original, 'website');
    const reply = 'Actually, we need 8 pages.';

    const proposals = analyzeClientReply(
      reply,
      'website',
      baseline.requirements,
      baseline.missingDecisions,
    );

    const contradiction = proposals.find((p) => p.kind === 'contradiction');
    expect(contradiction).toBeDefined();
    expect(contradiction?.status).toBe('pending');
    expect(contradiction?.existingRequirement?.sourceQuote).toBe('5 pages');
    expect(contradiction?.proposedRequirement.sourceQuote).toBe('8 pages');
    expect(contradiction?.contradictionNote).toMatch(/5 pages.*8 pages/i);

    // Before approval, baseline still holds 5 pages
    expect(baseline.requirements.some((r) => r.sourceQuote === '5 pages')).toBe(true);
    expect(baseline.requirements.some((r) => r.sourceQuote === '8 pages')).toBe(false);

    // After user approves contradiction update, 5 pages is replaced by 8 pages
    const updated = applyApprovedReplyProposal(
      baseline.requirements,
      baseline.missingDecisions,
      contradiction!,
    );
    expect(updated.requirements.some((r) => r.sourceQuote === '8 pages')).toBe(true);
    expect(updated.requirements.some((r) => r.sourceQuote === '5 pages')).toBe(false);
  });

  it('detects contradictory budgets and deadlines from client replies', () => {
    const original = 'Build a website with $4,000 budget by June 30, 2027.';
    const baseline = analyzeRequest(original, 'website');
    const reply = 'Updated scope: budget is $7,500 and launch deadline is July 15, 2027.';

    const proposals = analyzeClientReply(
      reply,
      'website',
      baseline.requirements,
      baseline.missingDecisions,
    );

    const contradictions = proposals.filter((p) => p.kind === 'contradiction');
    expect(contradictions).toHaveLength(2);
    expect(contradictions.some((c) => c.proposedRequirement.sourceQuote === '$7,500')).toBe(true);
    expect(contradictions.some((c) => c.proposedRequirement.sourceQuote === 'July 15, 2027')).toBe(
      true,
    );
  });
});
