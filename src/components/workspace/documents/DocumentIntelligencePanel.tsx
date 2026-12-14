import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  FileUp,
  GitCompare,
  Loader2,
  Lock,
  Mail,
  Trash2,
} from 'lucide-react';
import { analyzeRequest } from '@rules/analyzer';
import {
  DocumentSecurityError,
  parseUploadedDocument,
  type ParsedDocumentOutput,
} from '@rules/documentParser';
import {
  analyzeMultipleDocuments,
  compareDocumentVersions,
} from '@rules/multiDocumentIntelligence';
import { applyOcrConfidenceSafeguards, type PdfExtractionProgress } from '@rules/ocrProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type {
  AnalysisResult,
  CrossDocumentFinding,
  ProjectDocument,
  ProjectType,
} from '@/lib/types';
import type { WorkspaceClient } from '@/services/workspaceClient';

interface DocumentIntelligencePanelProps {
  mode: 'ephemeral' | 'persistent';
  projectId?: string;
  projectType: ProjectType;
  accessToken?: string;
  workspaceClient?: WorkspaceClient;
  onAdoptExtractedRequest?: (text: string, summary: AnalysisResult) => void;
  onNotify: (msg: string, tone?: 'default' | 'error') => void;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function DocumentIntelligencePanel({
  mode,
  projectId,
  projectType,
  accessToken,
  workspaceClient,
  onAdoptExtractedRequest,
  onNotify,
}: DocumentIntelligencePanelProps) {
  const [documents, setDocuments] = useState<ProjectDocument[]>([]);
  const [crossFindings, setCrossFindings] = useState<CrossDocumentFinding[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [revTargetDocId, setRevTargetDocId] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [extractionStatus, setExtractionStatus] = useState<PdfExtractionProgress | null>(null);

  const loadDocuments = useCallback(async () => {
    if (mode !== 'persistent' || !projectId || !accessToken || !workspaceClient) return;
    try {
      const outcome = await workspaceClient.listDocuments(accessToken, projectId);
      setDocuments(outcome.documents);
      setCrossFindings(outcome.crossDocumentFindings);
      if (outcome.documents[0]) {
        setSelectedDocId((prev) =>
          outcome.documents.some((d) => d.id === prev) ? prev : outcome.documents[0]!.id,
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load project documents', 'error');
    }
  }, [accessToken, mode, onNotify, projectId, workspaceClient]);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  async function handleFileSelection(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    setUploading(true);
    setExtractionStatus(null);

    try {
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      const isPdfFile = file.name.toLowerCase().endsWith('.pdf');

      if (mode === 'ephemeral' || !projectId || !accessToken || !workspaceClient) {
        let parsed: ParsedDocumentOutput | null = null;
        let precomputedAnalysis: AnalysisResult | null = null;

        try {
          parsed = await parseUploadedDocument({
            fileName: file.name,
            mimeType: file.type,
            bytes,
            onProgress: (progress) => setExtractionStatus(progress),
          });
        } catch (err) {
          if (
            isPdfFile &&
            err instanceof DocumentSecurityError &&
            err.code === 'OCR_FAILED' &&
            workspaceClient?.ingestEphemeralPdf
          ) {
            setExtractionStatus({
              stage: 'running_ocr',
              message:
                'Scanned pages detected with no native text layer. Running stateless OCR fallback...',
            });
            const ocrOutcome = await workspaceClient.ingestEphemeralPdf({
              projectType,
              fileName: file.name,
              mimeType: file.type,
              contentBase64: uint8ToBase64(bytes),
            });
            parsed = ocrOutcome.parsed;
            precomputedAnalysis = ocrOutcome.analysisSummary;
          } else {
            throw err;
          }
        }

        // For mixed PDFs (some native pages + some scanned pages), seamlessly upgrade
        // scanned pages via stateless server OCR without duplicating native text
        if (
          isPdfFile &&
          parsed.extractionMetadata &&
          parsed.extractionMetadata.pagesRequiringOcr.length > 0 &&
          !parsed.extractionMetadata.ocrProviderId &&
          workspaceClient?.ingestEphemeralPdf
        ) {
          const pendingOcrPages = parsed.extractionMetadata.pagesRequiringOcr;
          try {
            setExtractionStatus({
              stage: 'running_ocr',
              message: `Running OCR on scanned page(s) ${pendingOcrPages.join(', ')}...`,
              totalPages: parsed.pageCount,
              pagesRequiringOcr: pendingOcrPages,
            });
            const ocrOutcome = await workspaceClient.ingestEphemeralPdf({
              projectType,
              fileName: file.name,
              mimeType: file.type,
              contentBase64: uint8ToBase64(bytes),
            });
            parsed = ocrOutcome.parsed;
            precomputedAnalysis = ocrOutcome.analysisSummary;
          } catch {
            setExtractionStatus({
              stage: 'partial_extraction_warning',
              message: `OCR fallback unavailable; kept readable native pages (${parsed.segments.length}/${parsed.pageCount ?? parsed.segments.length}).`,
              totalPages: parsed.pageCount,
              pagesRequiringOcr: pendingOcrPages,
            });
          }
        }

        if (parsed.extractionMetadata) {
          const meta = parsed.extractionMetadata;
          if (!meta.sufficientForAnalysis) {
            setExtractionStatus({
              stage: 'extraction_failed',
              message: `Insufficient text recovered from ${parsed.sanitizedFileName}. Check failed page(s): ${meta.pagesRequiringOcr.join(', ')}.`,
              totalPages: parsed.pageCount,
              pagesRequiringOcr: meta.pagesRequiringOcr,
            });
          } else if (meta.warnings.length > 0 || meta.lowConfidencePages.length > 0) {
            setExtractionStatus({
              stage: 'partial_extraction_warning',
              message: meta.warnings[0] ?? 'Partial extraction completed with OCR warnings.',
              totalPages: parsed.pageCount,
              pagesRequiringOcr: meta.pagesRequiringOcr,
            });
          } else if (meta.method === 'ocr' || meta.method === 'hybrid') {
            setExtractionStatus({
              stage: 'ocr_completed',
              message: `OCR completed cleanly (${meta.method}, ${parsed.segments.length} page(s)).`,
              totalPages: parsed.pageCount,
              pagesRequiringOcr: meta.pagesRequiringOcr,
            });
          }
        }

        const rawSummary = precomputedAnalysis ?? analyzeRequest(parsed.extractedText, projectType);
        const summary = precomputedAnalysis
          ? rawSummary
          : applyOcrConfidenceSafeguards(rawSummary, parsed.segments, parsed.extractionMetadata);

        const now = new Date().toISOString();
        const ephDoc: ProjectDocument = {
          id: `eph-${Date.now()}`,
          projectId: 'ephemeral',
          storageMode: 'ephemeral',
          fileName: file.name,
          sanitizedFileName: parsed.sanitizedFileName,
          format: parsed.format,
          mimeType: parsed.mimeType,
          sizeBytes: parsed.sizeBytes,
          currentVersion: 1,
          versions: [
            {
              versionNumber: 1,
              fileName: parsed.sanitizedFileName,
              fileHash: parsed.fileHash,
              extractedText: parsed.extractedText,
              segments: parsed.segments,
              pageCount: parsed.pageCount,
              headingCount: parsed.headingCount,
              emailMeta: parsed.emailMeta,
              extractionMetadata: parsed.extractionMetadata,
              uploadedBy: 'Anonymous user',
              uploadedAt: now,
            },
          ],
          analysisSummary: summary,
          requirementIds: summary.requirements.map((r) => r.id),
          contradictionsCount: summary.conflicts?.length ?? 0,
          signedAccessNote: 'Ephemeral session only — never persisted',
          createdBy: 'anonymous',
          createdAt: now,
          updatedAt: now,
        };
        const nextDocs = [ephDoc, ...documents];
        setDocuments(nextDocs);
        setSelectedDocId(ephDoc.id);
        setCrossFindings(analyzeMultipleDocuments({ documents: nextDocs, projectType }).findings);
        onAdoptExtractedRequest?.(parsed.extractedText, summary);
        onNotify(
          `Parsed ${parsed.sanitizedFileName} ephemerally (${parsed.segments.length} segment(s))`,
        );
        return;
      }

      if (isPdfFile) {
        setExtractionStatus({
          stage: 'extracting_pdf_text',
          message: 'Extracting PDF text (and running OCR on any scanned pages server-side)...',
        });
      }

      const persisted = await workspaceClient.uploadDocument(accessToken, {
        projectId,
        documentId: revTargetDocId || undefined,
        fileName: file.name,
        mimeType: file.type,
        contentBase64: uint8ToBase64(bytes),
      });
      const latestSnap = persisted.versions[persisted.versions.length - 1];
      if (latestSnap?.extractionMetadata) {
        const meta = latestSnap.extractionMetadata;
        if (meta.warnings.length > 0 || meta.lowConfidencePages.length > 0) {
          setExtractionStatus({
            stage: 'partial_extraction_warning',
            message: meta.warnings[0] ?? 'Extracted with OCR warnings.',
            totalPages: latestSnap.pageCount,
            pagesRequiringOcr: meta.pagesRequiringOcr,
          });
        } else if (meta.method === 'ocr' || meta.method === 'hybrid') {
          setExtractionStatus({
            stage: 'ocr_completed',
            message: `OCR completed (${meta.method}, avg confidence ${meta.ocrConfidence ?? 'N/A'}%).`,
            totalPages: latestSnap.pageCount,
            pagesRequiringOcr: meta.pagesRequiringOcr,
          });
        } else {
          setExtractionStatus(null);
        }
      }
      setRevTargetDocId('');
      await loadDocuments();
      setSelectedDocId(persisted.id);
      onNotify(`Ingested ${persisted.sanitizedFileName} (v${persisted.currentVersion})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Document validation or parsing failed.';
      setExtractionStatus({
        stage: 'extraction_failed',
        message: msg,
      });
      onNotify(msg, 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(docId: string) {
    if (mode === 'ephemeral') {
      const next = documents.filter((d) => d.id !== docId);
      setDocuments(next);
      setCrossFindings(analyzeMultipleDocuments({ documents: next, projectType }).findings);
      return;
    }
    if (!accessToken || !workspaceClient) return;
    try {
      await workspaceClient.deleteDocument(accessToken, docId);
      await loadDocuments();
      onNotify('Deleted project document');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete document', 'error');
    }
  }

  const selectedDoc = documents.find((d) => d.id === selectedDocId) ?? documents[0] ?? null;
  const latestVersion = selectedDoc?.versions[selectedDoc.versions.length - 1] ?? null;
  const versionDiff =
    selectedDoc && selectedDoc.versions.length >= 2
      ? compareDocumentVersions(
          selectedDoc,
          selectedDoc.versions[selectedDoc.versions.length - 2]!.versionNumber,
          selectedDoc.versions[selectedDoc.versions.length - 1]!.versionNumber,
        )
      : null;

  return (
    <section aria-label="Document Intelligence" className="space-y-6">
      <div className="paper-sheet rounded-[4px] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <h2 className="font-display text-xl font-medium text-[var(--ink-primary)]">
              Document Intelligence
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Ingest client PDFs, DOCX files, TXT, Markdown, EML emails, or CSV requirement sheets.
              Executables and active scripts are rejected via signature verification.
            </p>
          </div>
          <Badge variant={mode === 'ephemeral' ? 'outline' : 'confirmed'}>
            <Lock className="mr-1 h-3 w-3" aria-hidden="true" />
            {mode === 'ephemeral' ? 'Ephemeral Mode (Not Stored)' : 'Private Project Storage'}
          </Badge>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          {mode === 'persistent' && documents.length > 0 ? (
            <select
              aria-label="Upload as revision for existing document"
              value={revTargetDocId}
              onChange={(e) => setRevTargetDocId(e.target.value)}
              className="h-9 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs"
            >
              <option value="">Upload as new document</option>
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  New revision for: {d.sanitizedFileName} (v{d.currentVersion})
                </option>
              ))}
            </select>
          ) : null}

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-[2px] border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-4 py-2 text-xs font-medium text-[var(--bg-surface)] transition-opacity hover:opacity-90">
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {uploading
                ? 'Parsing & validating...'
                : 'Upload document (.pdf, .docx, .eml, .md, .txt, .csv)'}
            </span>
            <input
              type="file"
              aria-label="Upload client document"
              accept=".pdf,.docx,.txt,.md,.markdown,.eml,.csv"
              disabled={uploading}
              onChange={(e) => void handleFileSelection(e)}
              className="sr-only"
            />
          </label>
        </div>

        {extractionStatus ? (
          <div
            role={extractionStatus.stage === 'extraction_failed' ? 'alert' : 'status'}
            aria-live="polite"
            data-testid="pdf-extraction-status"
            className={`mt-4 flex items-start gap-2.5 rounded-[2px] border p-3 text-xs ${
              extractionStatus.stage === 'extraction_failed'
                ? 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]'
                : extractionStatus.stage === 'partial_extraction_warning'
                  ? 'border-[var(--status-unclear-border)] bg-[var(--status-unclear-bg)] text-[var(--status-unclear-fg)]'
                  : 'border-[var(--status-confirmed-border)] bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-fg)]'
            }`}
          >
            {extractionStatus.stage === 'extraction_failed' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : extractionStatus.stage === 'partial_extraction_warning' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : extractionStatus.stage === 'ocr_completed' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            )}
            <div className="space-y-1">
              <p className="font-mono-meta text-[11px] font-semibold uppercase">
                {extractionStatus.stage.replace(/_/g, ' ')}
              </p>
              <p>{extractionStatus.message}</p>
            </div>
          </div>
        ) : null}
      </div>

      {crossFindings.length > 0 ? (
        <div className="paper-sheet space-y-2 rounded-[4px] border border-[var(--status-unclear-border)] p-5">
          <h3 className="font-display flex items-center gap-2 text-base font-medium text-[var(--ink-primary)]">
            <AlertTriangle className="h-4 w-4 text-[var(--status-unclear-fg)]" aria-hidden="true" />
            <span>Cross-document analysis findings ({crossFindings.length})</span>
          </h3>
          <ul className="space-y-2 text-xs">
            {crossFindings.map((f) => (
              <li
                key={f.id}
                className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      f.kind === 'conflict' || f.kind === 'outdated' ? 'destructive' : 'outline'
                    }
                  >
                    {f.kind}
                  </Badge>
                  <span className="font-mono-meta text-[11px] text-[var(--ink-tertiary)]">
                    Sources: {f.documentNames.join(', ')}
                  </span>
                </div>
                <p className="mt-1 text-[var(--ink-primary)]">{f.summary}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {documents.length === 0 ? (
        <div className="paper-sheet rounded-[4px] border border-dashed border-[var(--border-strong)] p-8 text-center">
          <p className="font-display text-lg text-[var(--ink-primary)]">
            No documents ingested yet
          </p>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Upload a proposal PDF, specification DOCX, email thread (.eml), or Markdown brief above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="paper-sheet space-y-2 rounded-[4px] p-4 lg:col-span-4">
            <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase">
              Ingested documents ({documents.length})
            </p>
            <ul className="space-y-2">
              {documents.map((doc) => (
                <li
                  key={doc.id}
                  className={`flex items-start justify-between gap-2 rounded-[2px] border p-2.5 text-xs ${
                    doc.id === selectedDoc?.id
                      ? 'border-[var(--accent-primary)] bg-[var(--bg-surface)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedDocId(doc.id)}
                    className="flex-1 cursor-pointer text-left"
                  >
                    <p className="font-medium text-[var(--ink-primary)]">{doc.sanitizedFileName}</p>
                    <p className="font-mono-meta mt-0.5 text-[10px] text-[var(--ink-tertiary)] uppercase">
                      {doc.format} • v{doc.currentVersion} • {doc.requirementIds.length} reqs
                    </p>
                  </button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label={`Delete ${doc.sanitizedFileName}`}
                    onClick={() => void handleDelete(doc.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>

          {selectedDoc && latestVersion ? (
            <div className="paper-sheet space-y-4 rounded-[4px] p-6 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
                <div>
                  <h3 className="font-display text-lg font-medium text-[var(--ink-primary)]">
                    {selectedDoc.sanitizedFileName}
                  </h3>
                  <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)]">
                    Version v{latestVersion.versionNumber} • SHA-256:{' '}
                    {latestVersion.fileHash.slice(0, 12)}
                    {latestVersion.pageCount ? ` • ${latestVersion.pageCount} page(s)` : ''}
                    {latestVersion.headingCount
                      ? ` • ${latestVersion.headingCount} heading(s)`
                      : ''}
                  </p>
                </div>
                <Badge variant="confirmed">
                  <FileCheck2 className="mr-1 h-3 w-3" aria-hidden="true" />
                  {selectedDoc.requirementIds.length} req(s), {selectedDoc.contradictionsCount}{' '}
                  conflict(s)
                </Badge>
              </div>

              {latestVersion.extractionMetadata ? (
                <div
                  data-testid="pdf-extraction-metadata"
                  className="space-y-2 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">
                      Method:{' '}
                      {latestVersion.extractionMetadata.method === 'hybrid'
                        ? 'Hybrid (Native + OCR)'
                        : latestVersion.extractionMetadata.method === 'ocr'
                          ? 'OCR extracted'
                          : 'Native PDF text'}
                    </Badge>
                    {latestVersion.extractionMetadata.ocrConfidence !== null ? (
                      <Badge
                        variant={
                          latestVersion.extractionMetadata.lowConfidencePages.length > 0
                            ? 'unclear'
                            : 'confirmed'
                        }
                      >
                        OCR Confidence: {latestVersion.extractionMetadata.ocrConfidence}%
                      </Badge>
                    ) : null}
                    {latestVersion.extractionMetadata.pagesRequiringOcr.length > 0 ? (
                      <span className="font-mono-meta text-[11px] text-[var(--ink-secondary)]">
                        OCR page(s): {latestVersion.extractionMetadata.pagesRequiringOcr.join(', ')}
                      </span>
                    ) : null}
                  </div>
                  {latestVersion.extractionMetadata.warnings.length > 0 ? (
                    <ul className="list-disc space-y-0.5 pl-4 text-[var(--status-unclear-fg)]">
                      {latestVersion.extractionMetadata.warnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}

              {latestVersion.emailMeta ? (
                <div className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs">
                  <p className="font-mono-meta flex items-center gap-1.5 text-[11px] text-[var(--ink-tertiary)] uppercase">
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    Email metadata preserved
                  </p>
                  <p className="mt-1">
                    <strong>From:</strong> {latestVersion.emailMeta.from ?? 'Unknown'} •{' '}
                    <strong>Subject:</strong> {latestVersion.emailMeta.subject ?? 'None'} •{' '}
                    <strong>Date:</strong> {latestVersion.emailMeta.date ?? 'Unknown'}
                  </p>
                </div>
              ) : null}

              {versionDiff ? (
                <div className="rounded-[2px] border border-[var(--status-confirmed-border)] bg-[var(--status-confirmed-bg)] p-3 text-xs text-[var(--status-confirmed-fg)]">
                  <p className="font-mono-meta flex items-center gap-1.5 font-medium uppercase">
                    <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
                    Version diff v{versionDiff.fromVersion} → v{versionDiff.toVersion}
                  </p>
                  <p className="mt-1">
                    Added: {versionDiff.addedSections.length} | Removed:{' '}
                    {versionDiff.removedSections.length} | Quantities changed:{' '}
                    {versionDiff.changedQuantities.join(', ') || 'None'} | Deadlines changed:{' '}
                    {versionDiff.changedDeadlines.join(', ') || 'None'}
                  </p>
                </div>
              ) : null}

              <div className="space-y-2">
                <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase">
                  Extracted evidence segments ({latestVersion.segments.length})
                </p>
                <ul className="max-h-80 space-y-2 overflow-y-auto pr-1">
                  {latestVersion.segments.map((seg) => (
                    <li
                      key={seg.id}
                      className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs"
                    >
                      <div className="font-mono-meta mb-1 flex flex-wrap gap-2 text-[10px] text-[var(--ink-tertiary)] uppercase">
                        {seg.pageNumber ? <span>Page {seg.pageNumber}</span> : null}
                        {seg.extractionSource ? (
                          <span>
                            {seg.extractionSource === 'ocr'
                              ? `OCR${seg.ocrConfidence !== null && seg.ocrConfidence !== undefined ? ` (${Math.round(seg.ocrConfidence)}%)` : ''}`
                              : 'Native'}
                          </span>
                        ) : null}
                        {seg.heading ? <span>Section: {seg.heading}</span> : null}
                      </div>
                      <p className="whitespace-pre-wrap text-[var(--ink-primary)]">{seg.text}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
