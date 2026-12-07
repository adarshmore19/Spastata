import { describe, expect, it } from 'vitest';
import { extractExplicitDetails } from '../../rules/extractors';

describe('explicit extractors', () => {
  it('extracts written and numeric quantities accurately without misclassifying unrelated numbers', () => {
    const text =
      'Build Five pages with Three user roles, 12 endpoints, 4 screens, 8 features, and 500 users for phase 2.';
    const entities = extractExplicitDetails(text);

    const pages = entities.find((e) => e.subtype === 'pages');
    const roles = entities.find((e) => e.subtype === 'roles');
    const endpoints = entities.find((e) => e.subtype === 'endpoints');
    const screens = entities.find((e) => e.subtype === 'screens');
    const features = entities.find((e) => e.subtype === 'features');
    const users = entities.find((e) => e.subtype === 'users');

    expect(pages).toMatchObject({ value: 5, sourceQuote: 'Five pages', type: 'quantity' });
    expect(roles).toMatchObject({ value: 3, sourceQuote: 'Three user roles', type: 'quantity' });
    expect(endpoints).toMatchObject({ value: 12, sourceQuote: '12 endpoints' });
    expect(screens).toMatchObject({ value: 4, sourceQuote: '4 screens' });
    expect(features).toMatchObject({ value: 8, sourceQuote: '8 features' });
    expect(users).toMatchObject({ value: 500, sourceQuote: '500 users' });

    for (const entity of entities) {
      expect(text.slice(entity.startIndex, entity.endIndex)).toBe(entity.sourceQuote);
    }
  });

  it('extracts currency values across INR/₹, USD/$, EUR/€, and GBP/£', () => {
    const text = 'Budget options: ₹50,000 or $6,500 or €4,000 or £2,500 or INR 75000.';
    const entities = extractExplicitDetails(text).filter((e) => e.type === 'currency');

    expect(entities.map((e) => [e.unit, e.value, e.sourceQuote])).toEqual([
      ['INR', 50000, '₹50,000'],
      ['USD', 6500, '$6,500'],
      ['EUR', 4000, '€4,000'],
      ['GBP', 2500, '£2,500'],
      ['INR', 75000, 'INR 75000'],
    ]);
  });

  it('extracts multiple date formats and distinguishes explicit deadlines from uncertain date mentions', () => {
    const explicitText =
      'Launch deadline 30 June, milestone 15/05/2026, freeze 2026-06-01, kickoff 01-05-2026.';
    const explicitDates = extractExplicitDetails(explicitText).filter((e) => e.type === 'date');

    expect(explicitDates.map((d) => d.sourceQuote)).toEqual([
      '30 June',
      '15/05/2026',
      '2026-06-01',
      '01-05-2026',
    ]);
    expect(explicitDates[0]?.interpretationStatus).toBe('explicit');

    const uncertainText = 'Build a website. We discussed 30 June.';
    const uncertainDates = extractExplicitDetails(uncertainText).filter((e) => e.type === 'date');

    expect(uncertainDates).toHaveLength(1);
    expect(uncertainDates[0]?.sourceQuote).toBe('30 June');
    expect(uncertainDates[0]?.interpretationStatus).toBe('uncertain');
  });

  it('extracts durations across days, weeks, months, years, and hours including number words', () => {
    const text =
      'Three-month duration with 2 weeks for discovery, 10 days QA, 40 hours support, and 1 year hosting.';
    const durations = extractExplicitDetails(text).filter((e) => e.type === 'duration');

    expect(durations.map((d) => [d.value, d.unit, d.sourceQuote])).toEqual([
      [3, 'months', 'Three-month'],
      [2, 'weeks', '2 weeks'],
      [10, 'days', '10 days'],
      [40, 'hours', '40 hours'],
      [1, 'years', '1 year'],
    ]);
  });

  it('extracts technology mentions and supports configurable custom technologies', () => {
    const text = 'Stack uses React, Next.js, Node.js, Python, FastAPI, PostgreSQL, and Astro.';
    const techs = extractExplicitDetails(text, { customTechnologies: ['Astro'] }).filter(
      (e) => e.type === 'technology',
    );

    expect(techs.map((t) => t.sourceQuote)).toEqual([
      'React',
      'Next.js',
      'Node.js',
      'Python',
      'FastAPI',
      'PostgreSQL',
      'Astro',
    ]);
  });
});
