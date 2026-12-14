import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  compareSpecificationRevisions,
  getSpecTemplate,
  regenerateSpecificationSection,
  SPECIFICATION_TEMPLATES,
} from '@rules/specGenerator';
import {
  exportSpecToDocxBytes,
  exportSpecToPdfBytes,
  formatSpecAsMarkdown,
  formatSpecAsPlainText,
} from '@rules/specExporter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { downloadMarkdownFile } from '@/lib/exportBrief';
import type {
  BriefVersion,
  Project,
  SavedAnalysis,
  SpecificationDocType,
  SpecificationDocument,
} from '@/lib/types';
import type { WorkspaceClient } from '@/services/workspaceClient';

interface SpecificationStudioPanelProps {
  project: Project;
  accessToken: string;
  workspaceClient: WorkspaceClient;
  versions: readonly BriefVersion[];
  activeAnalysis: SavedAnalysis | null;
  onNotify: (msg: string, tone?: 'default' | 'error') => void;
}

function downloadBinaryFile(bytes: Uint8Array, filename: string, mimeType: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function SpecificationStudioPanel({
  project,
  accessToken,
  workspaceClient,
  versions,
  activeAnalysis,
  onNotify,
}: SpecificationStudioPanelProps) {
  const [specs, setSpecs] = useState<SpecificationDocument[]>([]);
  const [selectedSpecId, setSelectedSpecId] = useState<string>('');
  const [docType, setDocType] = useState<SpecificationDocType>('prd');
  const [customTitle, setCustomTitle] = useState('');
  const [sourceVersionId, setSourceVersionId] = useState<string>(versions[0]?.id ?? '');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [draftSpec, setDraftSpec] = useState<SpecificationDocument | null>(null);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [compareFromVer, setCompareFromVer] = useState<number>(1);
  const [compareToVer, setCompareToVer] = useState<number>(1);

  const loadSpecs = useCallback(async () => {
    setLoading(true);
    try {
      const list = await workspaceClient.listSpecifications(accessToken, project.id);
      setSpecs(list);
      if (list[0]) {
        setSelectedSpecId((prev) => (list.some((s) => s.id === prev) ? prev : list[0]!.id));
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load specifications', 'error');
    } finally {
      setLoading(false);
    }
  }, [accessToken, onNotify, project.id, workspaceClient]);

  useEffect(() => {
    void loadSpecs();
  }, [loadSpecs]);

  const activeSpec = specs.find((s) => s.id === selectedSpecId) ?? null;

  useEffect(() => {
    setDraftSpec(activeSpec ? structuredClone(activeSpec) : null);
    if (activeSpec) {
      const revs = activeSpec.revisions;
      setCompareFromVer(revs[Math.max(0, revs.length - 2)]?.versionNumber ?? 1);
      setCompareToVer(revs[revs.length - 1]?.versionNumber ?? activeSpec.versionNumber);
    }
  }, [activeSpec]);

  async function handleGenerateSpec(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const created = await workspaceClient.createSpecification(accessToken, {
        projectId: project.id,
        docType,
        title: customTitle.trim() || undefined,
        sourceVersionId: sourceVersionId || versions[0]?.id,
      });
      setSpecs((prev) => [created, ...prev]);
      setSelectedSpecId(created.id);
      setCustomTitle('');
      onNotify(`Generated ${getSpecTemplate(docType).label}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Specification generation failed', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveRevision(status?: 'draft' | 'approved') {
    if (!draftSpec) return;
    setBusy(true);
    try {
      const updated = await workspaceClient.updateSpecification(accessToken, draftSpec.id, {
        title: draftSpec.title,
        status: status ?? draftSpec.status,
        sections: draftSpec.sections,
        userStories: draftSpec.userStories,
        revisionSummary:
          status === 'approved'
            ? `Approved specification v${draftSpec.versionNumber + 1}`
            : `Edited specification sections (v${draftSpec.versionNumber + 1})`,
      });
      setSpecs((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      onNotify(`Saved ${updated.title} v${updated.versionNumber}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setBusy(false);
    }
  }

  function handleMoveSection(index: number, direction: -1 | 1) {
    if (!draftSpec) return;
    const ordered = [...draftSpec.sections].sort((a, b) => a.order - b.order);
    const swapIdx = index + direction;
    if (swapIdx < 0 || swapIdx >= ordered.length) return;
    const copy = [...ordered];
    const tmp = copy[index]!;
    copy[index] = copy[swapIdx]!;
    copy[swapIdx] = tmp;
    const renumbered = copy.map((sec, i) => ({
      ...sec,
      order: i,
      number: String(i + 1),
    }));
    setDraftSpec({ ...draftSpec, sections: renumbered });
  }

  function handleRegenerateSection(sectionId: string) {
    if (!draftSpec) return;
    const latestVer =
      versions.find((v) => v.versionNumber === draftSpec.sourceVersionNumber) ?? versions[0];
    const reqs = latestVer?.requirementSnapshot ?? activeAnalysis?.result.requirements ?? [];
    const missing = latestVer?.missingSnapshot ?? activeAnalysis?.result.missingDecisions ?? [];
    const regenerated = regenerateSpecificationSection(draftSpec, sectionId, {
      project,
      confirmed: reqs.filter(
        (r) => r.classification === 'Confirmed' && r.approvalStatus !== 'Rejected',
      ),
      unclear: reqs.filter(
        (r) => r.classification === 'Unclear' && r.approvalStatus !== 'Rejected',
      ),
      missing,
      brief: latestVer?.briefSnapshot ?? activeAnalysis?.editableBrief,
    });
    setDraftSpec(regenerated);
    onNotify('Regenerated section from verified project evidence');
  }

  function handleAddSection() {
    if (!draftSpec || !newSectionTitle.trim()) return;
    const nextIdx = draftSpec.sections.length;
    setDraftSpec({
      ...draftSpec,
      sections: [
        ...draftSpec.sections,
        {
          id: `sec-custom-${Date.now()}`,
          order: nextIdx,
          number: String(nextIdx + 1),
          title: newSectionTitle.trim(),
          body: 'Not specified.',
          factTag: 'not_specified',
          requirementRefs: [],
          evidenceQuotes: [],
          isOptional: true,
        },
      ],
    });
    setNewSectionTitle('');
  }

  const orderedSections = draftSpec
    ? [...draftSpec.sections].sort((a, b) => a.order - b.order)
    : [];

  const revDiff =
    draftSpec && compareFromVer !== compareToVer
      ? compareSpecificationRevisions(draftSpec, compareFromVer, compareToVer)
      : null;

  return (
    <section aria-label="Specification Studio" className="space-y-6">
      {/* Generate New Specification Card */}
      <div className="paper-sheet rounded-[4px] p-6">
        <h2 className="font-display text-xl font-medium text-[var(--ink-primary)]">
          Specification Studio
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Generate editable, evidence-backed specifications across 12 dedicated templates anchored
          strictly to verified REQ-XXX items and baselines. Missing details stay marked &ldquo;Not
          specified.&rdquo;
        </p>

        <form
          onSubmit={(e) => void handleGenerateSpec(e)}
          className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4"
        >
          <div className="space-y-1">
            <label htmlFor="spec-doctype-select" className="text-xs font-medium">
              Document template
            </label>
            <select
              id="spec-doctype-select"
              value={docType}
              onChange={(e) => setDocType(e.target.value as SpecificationDocType)}
              className="h-9 w-full rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs"
            >
              {SPECIFICATION_TEMPLATES.map((t) => (
                <option key={t.docType} value={t.docType}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="spec-title-input" className="text-xs font-medium">
              Custom title (optional)
            </label>
            <Input
              id="spec-title-input"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="Defaults to template name"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="spec-source-version" className="text-xs font-medium">
              Source brief version
            </label>
            <select
              id="spec-source-version"
              value={sourceVersionId}
              onChange={(e) => setSourceVersionId(e.target.value)}
              className="h-9 w-full rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs"
            >
              {versions.length === 0 ? (
                <option value="">Latest workspace analysis</option>
              ) : (
                versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.versionNumber} — {v.description}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex items-end">
            <Button type="submit" disabled={busy} className="w-full">
              <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{busy ? 'Generating...' : 'Generate document'}</span>
            </Button>
          </div>
        </form>
      </div>

      {loading ? (
        <div className="paper-sheet rounded-[4px] p-8 text-center text-sm text-[var(--ink-secondary)]">
          Loading project specifications...
        </div>
      ) : specs.length === 0 || !draftSpec ? (
        <div className="paper-sheet rounded-[4px] border border-dashed border-[var(--border-strong)] p-8 text-center">
          <p className="font-display text-lg text-[var(--ink-primary)]">
            No generated specifications yet
          </p>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Choose a template above (e.g., PRD, SRS, User Stories, SOW, QA Plan) to generate an
            evidence-backed document.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Sidebar List of Generated Docs */}
          <aside className="paper-sheet space-y-2 rounded-[4px] p-4 lg:col-span-3">
            <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase">
              Documents ({specs.length})
            </p>
            <ul className="space-y-1.5">
              {specs.map((spec) => (
                <li key={spec.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedSpecId(spec.id)}
                    className={`w-full cursor-pointer rounded-[2px] border p-2.5 text-left text-xs transition-colors ${
                      spec.id === draftSpec.id
                        ? 'border-[var(--accent-primary)] bg-[var(--bg-surface)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <p className="font-medium text-[var(--ink-primary)]">{spec.title}</p>
                    <p className="font-mono-meta mt-1 text-[10px] text-[var(--ink-tertiary)] uppercase">
                      {spec.docType} • v{spec.versionNumber} • {spec.status}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          </aside>

          {/* Main Specification Editor & Export Workspace */}
          <div className="space-y-5 lg:col-span-9">
            <div className="paper-sheet space-y-4 rounded-[4px] p-6">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={draftSpec.status === 'approved' ? 'confirmed' : 'outline'}>
                      {draftSpec.status} (v{draftSpec.versionNumber})
                    </Badge>
                    <Badge variant="outline">{draftSpec.docType.toUpperCase()}</Badge>
                  </div>
                  <Input
                    aria-label="Specification document title"
                    value={draftSpec.title}
                    onChange={(e) => setDraftSpec({ ...draftSpec, title: e.target.value })}
                    className="font-display text-lg font-medium"
                  />
                </div>

                <div className="no-print flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void handleSaveRevision()}
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Save revision</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleSaveRevision('approved')}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Approve spec</span>
                  </Button>
                </div>
              </div>

              {/* Export Toolbar */}
              <div
                role="toolbar"
                aria-label="Specification export options"
                className="no-print flex flex-wrap items-center gap-2 border-b border-[var(--border-hairline)] pb-3"
              >
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(formatSpecAsMarkdown(draftSpec));
                      onNotify('Copied specification Markdown');
                    } catch {
                      onNotify('Clipboard unavailable', 'error');
                    }
                  }}
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy MD</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    downloadMarkdownFile(
                      formatSpecAsMarkdown(draftSpec),
                      `${draftSpec.docType}-v${draftSpec.versionNumber}.md`,
                    );
                    onNotify('Exported Markdown (.md)');
                  }}
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Export .md</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    downloadBinaryFile(
                      new TextEncoder().encode(formatSpecAsPlainText(draftSpec)),
                      `${draftSpec.docType}-v${draftSpec.versionNumber}.txt`,
                      'text/plain;charset=utf-8',
                    );
                    onNotify('Exported Plain Text (.txt)');
                  }}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Export .txt</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    downloadBinaryFile(
                      exportSpecToPdfBytes(draftSpec),
                      `${draftSpec.docType}-v${draftSpec.versionNumber}.pdf`,
                      'application/pdf',
                    );
                    onNotify('Exported PDF specification (.pdf)');
                  }}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Export .pdf</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    downloadBinaryFile(
                      exportSpecToDocxBytes(draftSpec),
                      `${draftSpec.docType}-v${draftSpec.versionNumber}.docx`,
                      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                    );
                    onNotify('Exported Word DOCX (.docx)');
                  }}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Export .docx</span>
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => window.print()}>
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Print</span>
                </Button>
              </div>

              {draftSpec.missingInfoWarnings.length > 0 ? (
                <div className="rounded-[2px] border border-[var(--status-unclear-border)] bg-[var(--status-unclear-bg)] p-3 text-xs text-[var(--status-unclear-fg)]">
                  <p className="font-mono-meta font-medium uppercase">Missing info warnings</p>
                  <ul className="mt-1 space-y-0.5">
                    {draftSpec.missingInfoWarnings.map((w, idx) => (
                      <li key={idx}>• {w}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {/* Editable Sections */}
              <div className="space-y-4">
                {orderedSections.map((sec, idx) => (
                  <div
                    key={sec.id}
                    className="space-y-2 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-meta text-xs font-medium text-[var(--ink-tertiary)]">
                          {idx + 1}.
                        </span>
                        <h3 className="font-display text-base font-medium text-[var(--ink-primary)]">
                          {sec.title}
                        </h3>
                        <Badge
                          variant={
                            sec.factTag === 'client_confirmed' ||
                            sec.factTag === 'approved_requirement'
                              ? 'confirmed'
                              : sec.factTag === 'unresolved_decision'
                                ? 'unclear'
                                : 'outline'
                          }
                        >
                          {sec.factTag.replace(/_/g, ' ')}
                        </Badge>
                        {sec.requirementRefs.length > 0 ? (
                          <span className="font-mono-meta text-[10px] text-[var(--ink-tertiary)]">
                            {sec.requirementRefs.join(', ')}
                          </span>
                        ) : null}
                      </div>

                      <div className="no-print flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`Move ${sec.title} up`}
                          disabled={idx === 0}
                          onClick={() => handleMoveSection(idx, -1)}
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`Move ${sec.title} down`}
                          disabled={idx === orderedSections.length - 1}
                          onClick={() => handleMoveSection(idx, 1)}
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`Regenerate ${sec.title}`}
                          onClick={() => handleRegenerateSection(sec.id)}
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        {sec.isOptional ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={`Remove ${sec.title}`}
                            onClick={() =>
                              setDraftSpec({
                                ...draftSpec,
                                sections: draftSpec.sections.filter((s) => s.id !== sec.id),
                              })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    <textarea
                      aria-label={`Content for ${sec.title}`}
                      rows={4}
                      value={sec.body}
                      onChange={(e) =>
                        setDraftSpec({
                          ...draftSpec,
                          sections: draftSpec.sections.map((s) =>
                            s.id === sec.id ? { ...s, body: e.target.value } : s,
                          ),
                        })
                      }
                      className="w-full rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-xs leading-relaxed text-[var(--ink-primary)]"
                    />

                    {sec.aiSuggestionNote && !sec.suggestionStatus ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 text-xs">
                        <span>AI suggestion: {sec.aiSuggestionNote}</span>
                        <div className="flex gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setDraftSpec({
                                ...draftSpec,
                                sections: draftSpec.sections.map((s) =>
                                  s.id === sec.id ? { ...s, suggestionStatus: 'accepted' } : s,
                                ),
                              })
                            }
                          >
                            <Check className="h-3 w-3" aria-hidden="true" /> Accept
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setDraftSpec({
                                ...draftSpec,
                                sections: draftSpec.sections.map((s) =>
                                  s.id === sec.id ? { ...s, suggestionStatus: 'rejected' } : s,
                                ),
                              })
                            }
                          >
                            <X className="h-3 w-3" aria-hidden="true" /> Reject
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>

              <div className="no-print flex flex-wrap items-center gap-2 pt-2">
                <Input
                  value={newSectionTitle}
                  onChange={(e) => setNewSectionTitle(e.target.value)}
                  placeholder="Add custom section title..."
                  className="max-w-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!newSectionTitle.trim()}
                  onClick={handleAddSection}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add section</span>
                </Button>
              </div>
            </div>

            {/* Revision History & Comparison */}
            {draftSpec.revisions.length > 0 ? (
              <div className="paper-sheet space-y-3 rounded-[4px] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h4 className="font-display flex items-center gap-2 text-base font-medium">
                    <GitCompare className="h-4 w-4" aria-hidden="true" />
                    <span>Document revisions ({draftSpec.revisions.length})</span>
                  </h4>
                  {draftSpec.revisions.length >= 2 ? (
                    <div className="flex items-center gap-2 text-xs">
                      <select
                        aria-label="Compare specification from version"
                        value={compareFromVer}
                        onChange={(e) => setCompareFromVer(Number(e.target.value))}
                        className="h-8 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2"
                      >
                        {draftSpec.revisions.map((r) => (
                          <option key={r.versionNumber} value={r.versionNumber}>
                            v{r.versionNumber}
                          </option>
                        ))}
                      </select>
                      <span>→</span>
                      <select
                        aria-label="Compare specification to version"
                        value={compareToVer}
                        onChange={(e) => setCompareToVer(Number(e.target.value))}
                        className="h-8 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2"
                      >
                        {draftSpec.revisions.map((r) => (
                          <option key={r.versionNumber} value={r.versionNumber}>
                            v{r.versionNumber}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                </div>

                {revDiff ? (
                  <div className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs">
                    <p className="font-medium">
                      Diff v{revDiff.fromVersion} → v{revDiff.toVersion}:{' '}
                      {revDiff.addedSections.length} added, {revDiff.removedSections.length}{' '}
                      removed, {revDiff.modifiedSections.length} modified section(s)
                    </p>
                  </div>
                ) : null}

                <ul className="divide-y divide-[var(--border-hairline)]">
                  {draftSpec.revisions.map((rev) => (
                    <li
                      key={rev.versionNumber}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                    >
                      <span>
                        <strong>v{rev.versionNumber}</strong> — {rev.summary}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setDraftSpec({
                            ...draftSpec,
                            sections: structuredClone(rev.sections),
                            userStories: structuredClone(rev.userStories),
                          });
                          onNotify(`Loaded revision v${rev.versionNumber} into editor`);
                        }}
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>Restore</span>
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
