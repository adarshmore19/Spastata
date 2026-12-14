import {
  AlertTriangle,
  Cpu,
  FileCheck2,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { AnalysisTrustSummary, ReviewLevel } from '@/lib/types';

interface TrustSummaryProps {
  summary: AnalysisTrustSummary;
  reviewLevel: ReviewLevel;
}

export function TrustSummary({ summary, reviewLevel }: TrustSummaryProps) {
  const totalExtracted =
    summary.totalRequirementsExtracted ?? summary.ruleGeneratedCount + summary.aiProposedCount;
  const aiVerified = summary.aiProposalsVerifiedCount ?? 0;
  const aiDemoted = summary.aiProposalsDemotedCount ?? 0;
  const proposalsRejected = summary.aiProposalsRejectedCount ?? summary.rejectedOrDowngradedCount;
  const verifNum = summary.evidenceVerificationNumerator ?? summary.verifiedEvidenceCount;
  const verifDen =
    summary.evidenceVerificationDenominator ??
    Math.max(summary.verifiedEvidenceCount + proposalsRejected, 0);
  const verifRate =
    summary.evidenceVerificationRate !== undefined
      ? summary.evidenceVerificationRate
      : verifDen > 0
        ? verifNum / verifDen
        : null;
  const verifLabel =
    verifRate !== null ? `${Math.round(verifRate * 100)}% (${verifNum}/${verifDen})` : 'N/A';
  const fallbackActive = summary.rulesOnlyFallback ?? reviewLevel === 'rules_only';

  const stats = [
    {
      label: 'Total findings',
      value: String(summary.totalFindings),
      detail: `${totalExtracted} requirements extracted`,
      Icon: Layers,
    },
    {
      label: 'Rules proposed',
      value: String(summary.ruleGeneratedCount),
      detail: 'Deterministic rules',
      Icon: Cpu,
    },
    {
      label: 'AI proposed',
      value: String(summary.aiProposedCount),
      detail: `${aiVerified} AI verified`,
      Icon: Sparkles,
    },
    {
      label: 'Verified evidence',
      value: verifLabel,
      detail: 'Quote & span verified',
      Icon: ShieldCheck,
    },
    {
      label: 'Demoted / rejected',
      value: `${aiDemoted} / ${proposalsRejected}`,
      detail: `${aiDemoted} demoted · ${proposalsRejected} rejected`,
      Icon: FileCheck2,
    },
    {
      label: 'Unresolved conflicts',
      value: String(summary.unresolvedConflictsCount),
      detail: 'Requires user choice',
      Icon: AlertTriangle,
    },
  ];

  return (
    <section
      aria-label="Analysis provenance and trust summary"
      data-testid="analysis-trust-summary"
      className="paper-sheet rounded-[4px] px-4 py-3.5 sm:px-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-meta text-[11px] tracking-widest text-[var(--ink-tertiary)] uppercase">
            Provenance &amp; Evidence Trust Summary
          </span>
          {summary.userEditedCount > 0 ? (
            <Badge variant="outline">
              <UserCheck className="h-3 w-3" aria-hidden="true" />
              <span>{summary.userEditedCount} user-reviewed</span>
            </Badge>
          ) : null}
        </div>

        <Badge variant={reviewLevel === 'full' && !fallbackActive ? 'confirmed' : 'outline'}>
          {fallbackActive ? (
            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
          ) : (
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          )}
          <span>
            {reviewLevel === 'full' && !fallbackActive
              ? 'Rules + AI quote-verified'
              : 'Rules-only fallback active'}
          </span>
        </Badge>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map(({ label, value, detail, Icon }) => (
          <div
            key={label}
            className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60 px-3 py-2"
          >
            <dt className="flex items-center gap-1.5 font-mono-meta text-[10px] tracking-wider text-[var(--ink-tertiary)] uppercase">
              <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </dt>
            <dd className="mt-1 font-mono-meta text-base font-semibold text-[var(--ink-primary)]">
              {value}
            </dd>
            <dd className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">{detail}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-3 border-t border-[var(--border-hairline)] pt-2.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
        <strong>How to read this summary:</strong> Rules-proposed and AI-proposed counts reflect raw
        candidate items. An item only counts as verified after deterministic quote checking confirms
        its exact wording in the client request; unverified AI claims are demoted to Unclear or
        rejected rather than assumed true.
      </p>
    </section>
  );
}
