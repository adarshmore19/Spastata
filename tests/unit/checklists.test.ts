import { describe, expect, it } from 'vitest';
import { APP_CHECKLIST } from '../../rules/checklists/app';
import { CONTENT_CHECKLIST } from '../../rules/checklists/content';
import { DESIGN_CHECKLIST } from '../../rules/checklists/design';
import { OTHER_CHECKLIST } from '../../rules/checklists/other';
import { WEBSITE_CHECKLIST } from '../../rules/checklists/website';
import { extractExplicitDetails } from '../../rules/extractors';
import { detectMissingDecisions } from '../../rules/missingDecisions';

describe('project-type checklists and missing-decision detection', () => {
  it('defines all required items across all 5 project types', () => {
    expect(WEBSITE_CHECKLIST).toHaveLength(10);
    expect(APP_CHECKLIST).toHaveLength(11);
    expect(DESIGN_CHECKLIST).toHaveLength(9);
    expect(CONTENT_CHECKLIST).toHaveLength(10);
    expect(OTHER_CHECKLIST).toHaveLength(7);
  });

  it('surfaces core missing decisions on an empty website specification without irrelevant payment prompts', () => {
    const missing = detectMissingDecisions('Build a website.', 'website', []);
    const ids = missing.map((item) => item.id);

    expect(ids).toContain('website-pages');
    expect(ids).toContain('website-content');
    expect(ids).toContain('website-deadline');
    expect(ids).not.toContain('website-payments');
    for (const item of missing) {
      expect(item.sourceQuote).toBeNull();
      expect(item.classification).toBe('Missing');
    }
  });

  it('marks website-payments as Missing only when payment/ecommerce context is present without gateway details', () => {
    const missing = detectMissingDecisions('Build an online store with checkout.', 'website', []);
    expect(missing.map((m) => m.id)).toContain('website-payments');

    const answered = detectMissingDecisions(
      'Build an online store with Stripe checkout.',
      'website',
      extractExplicitDetails('Build an online store with Stripe checkout.'),
    );
    expect(answered.map((m) => m.id)).not.toContain('website-payments');
  });

  it('marks Number of pages as answered for "Build a website containing five pages."', () => {
    const text = 'Build a website containing five pages.';
    const entities = extractExplicitDetails(text);
    const missing = detectMissingDecisions(text, 'website', entities);

    expect(missing.map((m) => m.id)).not.toContain('website-pages');
  });

  it('marks Content responsibility as answered for "Our team will provide all website content."', () => {
    const text = 'Our team will provide all website content.';
    const missing = detectMissingDecisions(text, 'website', []);

    expect(missing.map((m) => m.id)).not.toContain('website-content');
  });

  it('marks Target platforms as answered for an application specifying iOS and Android', () => {
    const text = 'Build an iOS and Android mobile app for field technicians.';
    const missing = detectMissingDecisions(text, 'app', []);

    expect(missing.map((m) => m.id)).not.toContain('app-platforms');
  });

  it('marks Design deliverables as answered when deliverables are explicitly listed', () => {
    const text = 'Deliverables: homepage wireframe, mobile mockups, and Figma UI kit.';
    const entities = extractExplicitDetails(text);
    const missing = detectMissingDecisions(text, 'design', entities);

    expect(missing.map((m) => m.id)).not.toContain('design-deliverables');
  });
});
