import { describe, expect, it } from 'vitest';
import { DEFAULT_VAGUE_TERMS, detectVagueTerms, type VagueTermEntry } from '../../rules/vagueTerms';

describe('vagueTerms detector', () => {
  it('covers all 6 required categories in DEFAULT_VAGUE_TERMS', () => {
    const categories = new Set(DEFAULT_VAGUE_TERMS.map((entry) => entry.category));
    expect(categories).toEqual(
      new Set(['design', 'performance', 'timeline', 'functionality', 'quality', 'scope']),
    );
    expect(DEFAULT_VAGUE_TERMS.length).toBeGreaterThanOrEqual(31);
  });

  it('flags modern website, simple application, ASAP deadline, fast performance, and user-friendly interface', () => {
    const modern = detectVagueTerms('Build a modern website for our studio.');
    const simple = detectVagueTerms('We want a simple application for inventory.');
    const asap = detectVagueTerms('Launch ASAP please.');
    const fast = detectVagueTerms('Build a fast checkout process.');
    const userFriendly = detectVagueTerms('Need a user-friendly interface for customers.');

    expect(modern.map((m) => m.term)).toContain('modern');
    expect(simple.map((m) => m.term)).toContain('simple');
    expect(asap.map((m) => m.term)).toContain('ASAP');
    expect(fast.map((m) => m.term)).toContain('fast');
    expect(userFriendly.map((m) => m.term)).toContain('user-friendly');
  });

  it('does NOT flag FastAPI framework as a vague performance term', () => {
    const matches = detectVagueTerms('Use the FastAPI framework with Python and PostgreSQL.');
    expect(matches).toHaveLength(0);
  });

  it('handles phrase-aware matching and avoids duplicate cards for repeated terms', () => {
    const text =
      'We want a Modern layout, Modern typography, and delivery As Soon As Possible for a complete solution.';
    const matches = detectVagueTerms(text);

    const modernMatch = matches.find((m) => m.term === 'modern');
    expect(modernMatch).toBeDefined();
    expect(modernMatch?.occurrences).toHaveLength(2);
    expect(modernMatch?.occurrences[0]?.quote).toBe('Modern');
    expect(modernMatch?.occurrences[1]?.quote).toBe('Modern');

    expect(matches.some((m) => m.term === 'as soon as possible')).toBe(true);
    expect(matches.some((m) => m.term === 'soon')).toBe(false);
    expect(matches.some((m) => m.term === 'complete solution')).toBe(true);
  });

  it('avoids accidental substring matches and contextual false positives', () => {
    const matches = detectVagueTerms(
      'We should clean up legacy records and support breakfast orders via FastAPI.',
    );
    expect(matches).toHaveLength(0);
  });

  it('supports configurable custom additions to the dictionary', () => {
    const custom: VagueTermEntry[] = [
      {
        term: 'world-class',
        category: 'quality',
        explanation: '"World-class" has no measurable acceptance criteria.',
        suggestedClarification: 'Which concrete quality or benchmark defines success?',
        matchStrategy: 'phrase',
      },
    ];

    const matches = detectVagueTerms('Deliver a world-class onboarding flow.', custom);
    expect(matches.map((m) => m.term)).toContain('world-class');
  });
});
