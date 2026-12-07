import { describe, expect, it } from 'vitest';
import type { Requirement } from '../../src/lib/types';
import { verifyQuote, verifyRequirementsQuotes } from '../../rules/quoteVerifier';

describe('quoteVerifier', () => {
  it('verifies an exact substring quote with original offsets', () => {
    const text = 'Build a 5-page marketing website by June 30.';
    const result = verifyQuote(text, '5-page marketing website');

    expect(result.valid).toBe(true);
    expect(result.matchType).toBe('exact');
    expect(result.startIndex).toBe(8);
    expect(result.endIndex).toBe(32);
    expect(result.matchedQuote).toBe('5-page marketing website');
  });

  it('verifies a quote despite different whitespace and newlines while preserving original slice', () => {
    const text = 'We need a\n  five   pages\tmarketing site.';
    const result = verifyQuote(text, 'five pages marketing site');

    expect(result.valid).toBe(true);
    expect(result.normalizedMatch).toBe(true);
    expect(result.matchType).toBe('whitespace_normalized');
    expect(result.matchedQuote).toBe('five   pages\tmarketing site');
    expect(text.slice(result.startIndex!, result.endIndex!)).toBe('five   pages\tmarketing site');
  });

  it('verifies a quote with different capitalization and returns original casing', () => {
    const text = 'Please build a React and PostgreSQL portal.';
    const result = verifyQuote(text, 'react and postgresql');

    expect(result.valid).toBe(true);
    expect(result.matchType).toBe('case_insensitive');
    expect(result.matchedQuote).toBe('React and PostgreSQL');
  });

  it('rejects fabricated quotes with a failure reason', () => {
    const text = 'Build a modern website for our bakery.';
    const result = verifyQuote(text, 'budget is $10,000');

    expect(result.valid).toBe(false);
    expect(result.matchType).toBe('none');
    expect(result.startIndex).toBeNull();
    expect(result.reason).toMatch(/not found/i);
  });

  it('rejects partial mid-word quotes that split words', () => {
    const text = 'Use the FastAPI framework and build 5 pages.';
    const fastInsideFastApi = verifyQuote(text, 'fast');
    const partialPage = verifyQuote(text, '5 page');

    expect(fastInsideFastApi.valid).toBe(false);
    expect(partialPage.valid).toBe(false);
  });

  it('verifies quotes across Unicode punctuation variants while preserving original text', () => {
    const text = 'Client’s budget is ₹50,000 for “modern” styling.';
    const result = verifyQuote(text, `Client's budget is ₹50,000 for "modern"`);

    expect(result.valid).toBe(true);
    expect(result.matchedQuote).toBe('Client’s budget is ₹50,000 for “modern”');
  });

  it('resolves duplicate source phrases to successive occurrences', () => {
    const text = 'We want a modern layout and a modern checkout.';
    const first = verifyQuote(text, 'modern', { occurrenceIndex: 0 });
    const second = verifyQuote(text, 'modern', { occurrenceIndex: 1 });

    expect(first.valid).toBe(true);
    expect(second.valid).toBe(true);
    expect(first.startIndex).toBe(10);
    expect(second.startIndex).toBe(30);
  });

  it('demotes unverified Confirmed items only with fallback evidence and discards fabricated ones', () => {
    const text = 'Build a 5-page website quickly.';
    const candidates: Array<Requirement & { fallbackQuote?: string }> = [
      {
        id: 'c1',
        category: 'deliverable',
        classification: 'Confirmed',
        label: '5-page website',
        sourceQuote: '5-page website',
        explanation: 'Explicitly stated.',
        verificationStatus: 'unverified',
      },
      {
        id: 'c2',
        category: 'timeline',
        classification: 'Confirmed',
        label: 'Urgent launch',
        sourceQuote: 'deliver by tomorrow',
        fallbackQuote: 'quickly',
        explanation: 'Timeline mention.',
        verificationStatus: 'unverified',
      },
      {
        id: 'c3',
        category: 'budget',
        classification: 'Confirmed',
        label: 'Invented budget',
        sourceQuote: '$50,000',
        explanation: 'Fabricated.',
        verificationStatus: 'unverified',
      },
    ];

    const { verified, summary } = verifyRequirementsQuotes(text, candidates);

    expect(verified).toHaveLength(2);
    expect(verified[0]?.classification).toBe('Confirmed');
    expect(verified[0]?.verificationStatus).toBe('verified');
    expect(verified[1]?.classification).toBe('Unclear');
    expect(verified[1]?.sourceQuote).toBe('quickly');
    expect(verified[1]?.verificationStatus).toBe('verified');
    expect(summary.demotedCount).toBe(1);
    expect(summary.discardedCount).toBe(1);
    expect(summary.allConfirmedVerified).toBe(true);
  });
});
