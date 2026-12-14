import { describe, expect, it } from 'vitest';
import { DocumentSecurityError, parseUploadedDocument } from '../../rules/documentParser';
import {
  analyzeMultipleDocuments,
  compareDocumentVersions,
} from '../../rules/multiDocumentIntelligence';
import { buildScopeBaselineDraft } from '../../rules/scopeBaseline';
import { exportSpecToPdfBytes } from '../../rules/specExporter';
import { generateSpecificationDocument } from '../../rules/specGenerator';
import type { Project, ProjectDocument } from '../../src/lib/types';

const TEST_PROJECT: Project = {
  id: 'proj-doc-1',
  ownerId: 'user-1',
  name: 'Portal Doc Suite',
  description: 'Multi-doc verification',
  projectType: 'website',
  status: 'active',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('P4 Document Ingestion, Security Validation & Multi-Document Intelligence', () => {
  it('parses PDFs (with page numbers), EML emails (with headers), CSV, and Markdown cleanly', async () => {
    const sampleSpec = generateSpecificationDocument({
      project: TEST_PROJECT,
      docType: 'prd',
      requirements: [
        {
          id: 'REQ-001',
          category: 'scope',
          classification: 'Confirmed',
          label: 'Build 5 pages in React',
          sourceQuote: 'Build 5 pages in React',
          explanation: 'Confirmed',
          verificationStatus: 'verified',
          approvalStatus: 'Approved',
        },
      ],
      missingDecisions: [],
      createdBy: 'user-1',
    });
    const pdfBytes = exportSpecToPdfBytes(sampleSpec);
    const parsedPdf = await parseUploadedDocument({
      fileName: 'client-brief.pdf',
      bytes: pdfBytes,
    });
    expect(parsedPdf.format).toBe('pdf');
    expect(parsedPdf.pageCount).toBeGreaterThanOrEqual(1);
    expect(parsedPdf.segments[0]?.pageNumber).toBe(1);
    expect(parsedPdf.extractedText).toContain('Build 5 pages in React');

    const emlRaw = [
      'From: client@example.com',
      'To: team@studio.dev',
      'Subject: Website Scope Clarification',
      'Date: Mon, 7 Dec 2026 10:00:00 +0530',
      'Message-ID: <msg-1@example.com>',
      '',
      'We need 8 pages built with React and PostgreSQL.',
    ].join('\r\n');
    const parsedEml = await parseUploadedDocument({
      fileName: '../evil/../client-thread.eml',
      bytes: new TextEncoder().encode(emlRaw),
    });
    expect(parsedEml.sanitizedFileName).toBe('client-thread.eml');
    expect(parsedEml.emailMeta?.from).toBe('client@example.com');
    expect(parsedEml.emailMeta?.subject).toBe('Website Scope Clarification');
    expect(parsedEml.extractedText).toContain('8 pages');

    const csvRaw =
      'Requirement,Priority\n"User authentication via email",High\n"Admin reporting export",Medium';
    const parsedCsv = await parseUploadedDocument({
      fileName: 'reqs.csv',
      bytes: new TextEncoder().encode(csvRaw),
    });
    expect(parsedCsv.segments).toHaveLength(2);
    expect(parsedCsv.extractedText).toContain('User authentication via email');
  });

  it('rejects executables, forged file signatures, empty payloads, and strips embedded scripts', async () => {
    await expect(
      parseUploadedDocument({
        fileName: 'payload.exe',
        bytes: new Uint8Array([0x4d, 0x5a, 0x90, 0x00]),
      }),
    ).rejects.toThrow(DocumentSecurityError);

    // MZ PE header disguised as .txt
    await expect(
      parseUploadedDocument({
        fileName: 'harmless.txt',
        bytes: new Uint8Array([0x4d, 0x5a, 0x90, 0x00]),
      }),
    ).rejects.toThrow(/PE binary header/i);

    // Forged .pdf without %PDF-
    await expect(
      parseUploadedDocument({
        fileName: 'fake.pdf',
        bytes: new TextEncoder().encode('Not really a PDF'),
      }),
    ).rejects.toThrow(/%PDF-/i);

    const dirtyMd = await parseUploadedDocument({
      fileName: 'notes.md',
      bytes: new TextEncoder().encode('# Scope\nBuild 5 pages.<script>alert(1)</script>'),
    });
    expect(dirtyMd.extractedText).not.toContain('<script>');
    expect(dirtyMd.extractedText).toContain('Build 5 pages.');
  });

  it('detects cross-document conflicts, preserves approved baselines, and diffs document versions', () => {
    const baseline = {
      ...buildScopeBaselineDraft({
        projectId: 'proj-doc-1',
        sourceVersion: {
          id: 'ver-1',
          projectId: 'proj-doc-1',
          versionNumber: 1,
          authorId: 'u1',
          authorName: 'Lead',
          description: 'Signed v1',
          changeSummary: '',
          approvalStatus: 'approved',
          briefSnapshot: {
            projectType: 'website',
            summary: 'Offline website',
            objectives: [],
            deliverables: [],
            constraints: [],
            timeline: 'To be confirmed',
            responsibilities: [],
            confirmedItems: [],
            unclearItems: [],
            missingDecisions: [],
          },
          requirementSnapshot: [
            {
              id: 'REQ-001',
              category: 'technical',
              classification: 'Confirmed',
              label: 'Works completely offline',
              sourceQuote: 'The website must work completely offline.',
              explanation: 'Confirmed',
              verificationStatus: 'verified',
              approvalStatus: 'Approved',
            },
          ],
          missingSnapshot: [],
          conflictSnapshot: [],
          createdAt: '2026-12-01T00:00:00.000Z',
        },
        name: 'Signed Baseline',
        createdBy: 'u1',
        createdByName: 'Lead',
      }),
      status: 'approved' as const,
    };

    const docA: ProjectDocument = {
      id: 'd1',
      projectId: 'proj-doc-1',
      storageMode: 'persistent',
      fileName: 'v1.txt',
      sanitizedFileName: 'v1.txt',
      format: 'txt',
      mimeType: 'text/plain',
      sizeBytes: 60,
      currentVersion: 2,
      versions: [
        {
          versionNumber: 1,
          fileName: 'v1.txt',
          fileHash: 'h1',
          extractedText: 'Build 5 pages in React.',
          segments: [{ id: 's1', index: 0, text: 'Build 5 pages in React.' }],
          uploadedBy: 'u1',
          uploadedAt: '2026-12-01T00:00:00.000Z',
        },
        {
          versionNumber: 2,
          fileName: 'v2.txt',
          fileHash: 'h2',
          extractedText: 'Build 8 pages in Next.js by 30 June 2027.\nMust support offline queue.',
          segments: [{ id: 's2', index: 0, text: 'Build 8 pages in Next.js by 30 June 2027.' }],
          uploadedBy: 'u1',
          uploadedAt: '2026-12-02T00:00:00.000Z',
        },
      ],
      requirementIds: ['REQ-001'],
      contradictionsCount: 0,
      createdBy: 'u1',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    };

    const docB: ProjectDocument = {
      ...docA,
      id: 'd2',
      sanitizedFileName: 'email-update.eml',
      versions: [
        {
          versionNumber: 1,
          fileName: 'email-update.eml',
          fileHash: 'h3',
          extractedText: 'All application data must synchronize with the cloud in real time.',
          segments: [
            {
              id: 's3',
              index: 0,
              text: 'All application data must synchronize with the cloud in real time.',
            },
          ],
          uploadedBy: 'u1',
          uploadedAt: '2026-12-03T00:00:00.000Z',
        },
      ],
    };

    const multi = analyzeMultipleDocuments({
      documents: [docA, docB],
      projectType: 'website',
      activeBaseline: baseline,
    });
    expect(multi.findings.some((f) => f.kind === 'outdated' && f.preservesApprovedBaseline)).toBe(
      true,
    );

    const diff = compareDocumentVersions(docA, 1, 2, baseline.approvedRequirements);
    expect(diff.changedQuantities.some((q) => q.includes('8'))).toBe(true);
    expect(diff.changedTechnical.some((t) => t.toLowerCase().includes('next.js'))).toBe(true);
    expect(diff.changedDeadlines.some((d) => d.includes('30 June'))).toBe(true);
  });
});
