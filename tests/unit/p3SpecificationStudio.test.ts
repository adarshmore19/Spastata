import { describe, expect, it } from 'vitest';
import { parseUploadedDocument } from '../../rules/documentParser';
import {
  exportSpecToDocxBytes,
  exportSpecToPdfBytes,
  formatSpecAsMarkdown,
  formatSpecAsPlainText,
} from '../../rules/specExporter';
import {
  compareSpecificationRevisions,
  generateSpecificationDocument,
  regenerateSpecificationSection,
  SPEC_NOT_SPECIFIED,
  SPECIFICATION_TEMPLATES,
} from '../../rules/specGenerator';
import type { Project, Requirement } from '../../src/lib/types';

const SAMPLE_PROJECT: Project = {
  id: 'proj-spec-1',
  ownerId: 'user-1',
  name: 'LedgerPay Platform',
  description: 'Merchant checkout portal',
  projectType: 'app',
  clientName: 'LedgerCo',
  status: 'active',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const CONFIRMED_REQS: Requirement[] = [
  {
    id: 'REQ-001',
    category: 'functional',
    classification: 'Confirmed',
    label: 'Online payment processing using Stripe',
    sourceQuote: 'Online payment processing using Stripe',
    explanation: 'Verified from request',
    verificationStatus: 'verified',
    origin: 'Rules',
    priority: 'high',
    approvalStatus: 'Approved',
  },
  {
    id: 'REQ-002',
    category: 'security',
    classification: 'Confirmed',
    label: 'Administrator role access control',
    sourceQuote: 'Administrator role access control',
    explanation: 'Verified from request',
    verificationStatus: 'verified',
    origin: 'Rules',
    priority: 'medium',
    approvalStatus: 'Approved',
  },
];

describe('P3 Specification Studio, Story Generation & Multi-Format Exports', () => {
  it('generates dedicated structured documents across all 12 templates without fabricating deadlines or budgets', () => {
    expect(SPECIFICATION_TEMPLATES).toHaveLength(12);

    for (const template of SPECIFICATION_TEMPLATES) {
      const doc = generateSpecificationDocument({
        project: SAMPLE_PROJECT,
        docType: template.docType,
        requirements: CONFIRMED_REQS,
        missingDecisions: [
          {
            id: 'miss-deadline',
            category: 'timeline',
            classification: 'Missing',
            label: 'Launch deadline',
            sourceQuote: null,
            explanation: 'No target launch date supplied.',
            priority: 'high',
          },
        ],
        createdBy: 'user-1',
      });

      expect(doc.docType).toBe(template.docType);
      expect(doc.sections.length).toBe(template.sectionTitles.length);
      expect(doc.missingInfoWarnings.some((w) => w.includes('Launch deadline'))).toBe(true);
    }

    const sow = generateSpecificationDocument({
      project: SAMPLE_PROJECT,
      docType: 'sow',
      requirements: CONFIRMED_REQS,
      missingDecisions: [],
      createdBy: 'user-1',
    });
    const scheduleSec = sow.sections.find((s) => s.title.includes('Schedule'));
    expect(scheduleSec?.body).toContain(SPEC_NOT_SPECIFIED);
  });

  it('generates evidence-linked User Stories with Given/When/Then criteria marked proposed', () => {
    const doc = generateSpecificationDocument({
      project: SAMPLE_PROJECT,
      docType: 'user_stories',
      requirements: CONFIRMED_REQS,
      missingDecisions: [],
      createdBy: 'user-1',
    });

    expect(doc.userStories).toHaveLength(2);
    expect(doc.userStories[0]?.storyId).toBe('US-001');
    expect(doc.userStories[0]?.statement).toMatch(/^As a .+, I want to .+, so that .+\.$/);
    expect(doc.userStories[0]?.sourceRequirementIds).toEqual(['REQ-001']);
    expect(doc.userStories[0]?.evidenceQuotes).toEqual(['Online payment processing using Stripe']);
    expect(doc.userStories[0]?.acceptanceCriteria[0]?.isProposed).toBe(true);
    expect(doc.userStories[1]?.role).toBe('administrator');
  });

  it('regenerates a single section without overwriting edits to other sections and diffs revisions', () => {
    const doc = generateSpecificationDocument({
      project: SAMPLE_PROJECT,
      docType: 'prd',
      requirements: CONFIRMED_REQS,
      missingDecisions: [],
      createdBy: 'user-1',
    });

    const sec0 = doc.sections[0]!;
    const sec1 = doc.sections[1]!;

    const manuallyEdited = {
      ...doc,
      sections: doc.sections.map((s) =>
        s.id === sec0.id
          ? { ...s, body: 'CUSTOM EXEC SUMMARY BY OWNER' }
          : s.id === sec1.id
            ? { ...s, body: 'TEMPORARY OVERWRITE' }
            : s,
      ),
    };

    const regenerated = regenerateSpecificationSection(manuallyEdited, sec1.id, {
      project: SAMPLE_PROJECT,
      confirmed: CONFIRMED_REQS,
      unclear: [],
      missing: [],
    });

    expect(regenerated.sections.find((s) => s.id === sec0.id)?.body).toBe(
      'CUSTOM EXEC SUMMARY BY OWNER',
    );
    expect(regenerated.sections.find((s) => s.id === sec1.id)?.body).not.toBe(
      'TEMPORARY OVERWRITE',
    );

    const withRev2 = {
      ...manuallyEdited,
      versionNumber: 2,
      revisions: [
        ...manuallyEdited.revisions,
        {
          versionNumber: 2,
          summary: 'Custom edit',
          sections: manuallyEdited.sections,
          userStories: manuallyEdited.userStories,
          createdBy: 'user-1',
          createdAt: new Date().toISOString(),
        },
      ],
    };
    const diff = compareSpecificationRevisions(withRev2, 1, 2);
    expect(diff.modifiedSections.some((m) => m.title === sec0.title)).toBe(true);
  });

  it('exports valid Markdown, Plain Text, binary PDF with page numbering, and binary DOCX parseable roundtrip', async () => {
    const srs = generateSpecificationDocument({
      project: SAMPLE_PROJECT,
      docType: 'srs',
      requirements: CONFIRMED_REQS,
      missingDecisions: [],
      createdBy: 'user-1',
    });

    const md = formatSpecAsMarkdown(srs);
    expect(md).toContain('## Table of Contents');
    expect(md).toContain('REQ-001');

    const txt = formatSpecAsPlainText(srs);
    expect(txt).toContain('TABLE OF CONTENTS');

    const pdfBytes = exportSpecToPdfBytes(srs);
    const pdfText = new TextDecoder('latin1').decode(pdfBytes);
    expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfText).toContain('Page 1 of');

    const docxBytes = exportSpecToDocxBytes(srs);
    expect(docxBytes[0]).toBe(0x50); // P
    expect(docxBytes[1]).toBe(0x4b); // K

    const reparsedDocx = await parseUploadedDocument({
      fileName: 'ledgerpay-srs.docx',
      bytes: docxBytes,
    });
    expect(reparsedDocx.format).toBe('docx');
    expect(reparsedDocx.headingCount).toBeGreaterThan(2);
    expect(reparsedDocx.extractedText).toContain('Functional Requirements');
    expect(reparsedDocx.extractedText).toContain('REQ-001');
  });
});
