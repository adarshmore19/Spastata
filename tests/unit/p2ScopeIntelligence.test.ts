import { describe, expect, it } from 'vitest';
import {
  buildDependencyImpactSnapshot,
  getDownstreamImpacts,
  getUpstreamDependencies,
} from '../../rules/dependencyGraph';
import { buildScopeBaselineDraft, validateBaselineForApproval } from '../../rules/scopeBaseline';
import { detectScopeChanges } from '../../rules/scopeChangeDetector';
import { buildScopeDriftReport } from '../../rules/scopeDrift';
import { analyzeProposalImpact } from '../../rules/scopeImpact';
import { buildScopeIntelligenceReport, formatScopeReportAsMarkdown } from '../../rules/scopeReport';
import { buildBriefFromAnalysis } from '../../src/lib/briefBuilder';
import type { BriefVersion, ContradictionFinding, Project, Requirement } from '../../src/lib/types';

function makeReq(overrides: Partial<Requirement> & { id: string; label: string }): Requirement {
  return {
    category: 'functional',
    classification: 'Confirmed',
    sourceQuote: overrides.label,
    explanation: 'Confirmed from request',
    verificationStatus: 'verified',
    origin: 'Rules',
    priority: 'medium',
    approvalStatus: 'Approved',
    ...overrides,
  };
}

function makeVersion(reqs: Requirement[], conflicts: ContradictionFinding[] = []): BriefVersion {
  const missing = [
    {
      id: 'miss-payment-provider',
      category: 'integrations',
      classification: 'Missing' as const,
      label: 'Payment provider selection',
      sourceQuote: null,
      explanation: 'No gateway chosen yet.',
      priority: 'high' as const,
    },
  ];
  return {
    id: 'ver-1',
    projectId: 'proj-1',
    versionNumber: 1,
    authorId: 'user-1',
    authorName: 'Adarsh',
    description: 'Initial approved brief',
    changeSummary: 'Initial snapshot',
    approvalStatus: 'approved',
    briefSnapshot: buildBriefFromAnalysis('website', reqs, missing),
    requirementSnapshot: reqs,
    missingSnapshot: missing,
    conflictSnapshot: conflicts,
    createdAt: '2026-12-01T00:00:00.000Z',
  };
}

describe('P2 Scope Baseline, Change Detection, Impact, Drift & Dependency Graph', () => {
  it('excludes unapproved AI proposals, unclear requirements, and missing decisions from baseline approved scope', () => {
    const version = makeVersion([
      makeReq({ id: 'REQ-001', label: 'User registration' }),
      makeReq({
        id: 'REQ-002',
        label: 'Unapproved AI guess',
        origin: 'AI',
        approvalStatus: 'Pending',
      }),
      makeReq({
        id: 'REQ-003',
        classification: 'Unclear',
        label: 'Fast checkout experience',
        approvalStatus: 'Pending',
      }),
      makeReq({
        id: 'REQ-004',
        label: 'Rejected item',
        approvalStatus: 'Rejected',
      }),
    ]);

    const draft = buildScopeBaselineDraft({
      projectId: 'proj-1',
      sourceVersion: version,
      name: 'Signed Baseline v1',
      createdBy: 'user-1',
      createdByName: 'Adarsh',
      scopeInclusions: ['Desktop browser support'],
      scopeExclusions: ['Native mobile apps'],
    });

    expect(draft.approvedRequirements.map((r) => r.id)).toEqual(['REQ-001']);
    expect(draft.unclearRequirements.map((r) => r.id)).toEqual(['REQ-003']);
    expect(draft.unresolvedDecisions.map((m) => m.id)).toEqual(['miss-payment-provider']);
    expect(draft.scopeInclusions[0]?.origin).toBe('user');
    expect(draft.scopeExclusions[0]?.origin).toBe('user');
  });

  it('blocks baseline approval when unresolved critical or high contradictions exist', () => {
    const reqs = [makeReq({ id: 'REQ-001', label: 'Works completely offline' })];
    const conflict: ContradictionFinding = {
      id: 'CONF-001',
      category: 'direct_contradiction',
      severity: 'critical',
      firstStatement: 'Offline',
      secondStatement: 'Cloud real-time sync',
      firstQuote: 'Works completely offline',
      secondQuote: 'Cloud real-time sync',
      explanation: 'Offline vs sync',
      recommendedQuestion: 'Clarify offline model',
      origin: 'rules',
      verificationStatus: 'verified',
      resolutionStatus: 'unresolved',
      decisionHistory: [],
    };
    const version = makeVersion(reqs, [conflict]);
    const draft = buildScopeBaselineDraft({
      projectId: 'proj-1',
      sourceVersion: version,
      name: 'Conflicted baseline',
      createdBy: 'user-1',
      createdByName: 'Adarsh',
    });

    const validation = validateBaselineForApproval(draft, version);
    expect(validation.ok).toBe(false);
    if (!validation.ok) {
      expect(validation.reason).toContain('CONF-001');
    }
  });

  it('detects added, modified, explicitly removed, verbatim unchanged, conflicting, and uncertain changes accurately', () => {
    const version = makeVersion([
      makeReq({ id: 'REQ-001', label: 'User registration', sourceQuote: 'User registration' }),
      makeReq({
        id: 'REQ-002',
        label: 'Users can upload profile pictures',
        sourceQuote: 'Users can upload profile pictures',
      }),
      makeReq({ id: 'REQ-003', label: 'Email notifications', sourceQuote: 'Email notifications' }),
      makeReq({
        id: 'REQ-004',
        label: 'Works completely offline',
        sourceQuote: 'Works completely offline',
      }),
    ]);

    const baseline = {
      ...buildScopeBaselineDraft({
        projectId: 'proj-1',
        sourceVersion: version,
        name: 'Baseline v1',
        createdBy: 'user-1',
        createdByName: 'Adarsh',
        scopeExclusions: ['Native mobile application'],
      }),
      status: 'approved' as const,
    };

    const incoming = [
      'User registration.',
      'Add two-factor authentication.',
      'Users can upload images and videos up to 500 MB.',
      'Remove Email notifications.',
      'All application data must synchronize with the cloud in real time.',
      'Make the portal seamless.',
    ].join('\n');

    const detected = detectScopeChanges({
      projectId: 'proj-1',
      baseline,
      incomingText: incoming,
      projectType: 'app',
      sourceType: 'client_message',
      aiSemanticHints: [
        {
          quote: 'This quote does not exist anywhere',
          classificationHint: 'added',
          reason: 'Hallucinated item',
        },
      ],
    });

    expect(detected.rejectedAiHintCount).toBe(1);
    const byClass = (c: string) => detected.proposals.filter((p) => p.classification === c);

    expect(byClass('unchanged').some((p) => p.relatedRequirementIds.includes('REQ-001'))).toBe(
      true,
    );
    expect(byClass('added').some((p) => (p.evidenceQuote ?? '').includes('two-factor'))).toBe(true);
    expect(byClass('modified').some((p) => p.relatedRequirementIds.includes('REQ-002'))).toBe(true);
    expect(byClass('removed').some((p) => p.relatedRequirementIds.includes('REQ-003'))).toBe(true);
    expect(
      byClass('potential_conflict').some((p) => p.relatedRequirementIds.includes('REQ-004')),
    ).toBe(true);
    expect(byClass('uncertain').some((p) => (p.evidenceQuote ?? '').includes('seamless'))).toBe(
      true,
    );
    // Unmentioned baseline items must NOT be flagged removed
    expect(byClass('removed').every((p) => !p.relatedRequirementIds.includes('REQ-004'))).toBe(
      true,
    );
  });

  it('analyzes payment change impact across 11 dimensions without fabricating timeline hours or budget costs', () => {
    const version = makeVersion([makeReq({ id: 'REQ-001', label: 'User registration' })]);
    const baseline = buildScopeBaselineDraft({
      projectId: 'proj-1',
      sourceVersion: version,
      name: 'Baseline v1',
      createdBy: 'user-1',
      createdByName: 'Adarsh',
    });

    const impact = analyzeProposalImpact(
      {
        id: 'prop-pay',
        projectId: 'proj-1',
        baselineId: baseline.id,
        classification: 'added',
        relatedRequirementIds: [],
        proposedRequirement: makeReq({
          id: 'REQ-002',
          label: 'Add online payment processing',
          sourceQuote: 'Add online payment processing.',
        }),
        evidenceQuote: 'Add online payment processing.',
        explanation: 'New checkout request',
      },
      baseline,
      'website',
    );

    expect(impact.overallRating).toBe('high');
    const security = impact.dimensions.find((d) => d.dimension === 'security');
    const testing = impact.dimensions.find((d) => d.dimension === 'testing');
    const timeline = impact.dimensions.find((d) => d.dimension === 'timeline');
    const budget = impact.dimensions.find((d) => d.dimension === 'budget');

    expect(security?.rating).toBe('high');
    expect(testing?.rating).toBe('high');
    expect(timeline?.rating).toBe('unknown');
    expect(budget?.rating).toBe('unknown');
    expect(timeline?.explanation).toContain('does not fabricate');
    expect(budget?.explanation).toContain('never invents');
  });

  it('builds traversable dependency impact graph marking inferred relationships proposed and flagging broken removals', () => {
    const req1 = makeReq({ id: 'REQ-001', label: 'User registration' });
    const req2 = makeReq({
      id: 'REQ-002',
      label: 'Profile dashboard',
      dependencies: [
        {
          targetId: 'REQ-001',
          targetLabel: 'User registration',
          relationship: 'depends_on',
          note: 'Dashboard requires registered users',
          satisfied: true,
        },
      ],
    });
    const baseline = {
      ...buildScopeBaselineDraft({
        projectId: 'proj-1',
        sourceVersion: makeVersion([req1, req2]),
        name: 'Base',
        createdBy: 'user-1',
        createdByName: 'Adarsh',
      }),
      status: 'approved' as const,
    };

    const detected = detectScopeChanges({
      projectId: 'proj-1',
      baseline,
      incomingText: 'Remove User registration. Add online payment processing.',
      projectType: 'app',
      sourceType: 'client_message',
    });

    const snapshot = buildDependencyImpactSnapshot({
      projectId: 'proj-1',
      baseline,
      proposals: detected.proposals,
    });

    expect(snapshot.brokenDependencyIds).toContain('REQ-002');
    const downstreamOfReq1 = getDownstreamImpacts(snapshot, 'REQ-001');
    expect(
      downstreamOfReq1.some((d) => d.edge.fromId === 'REQ-002' && d.edge.status === 'broken'),
    ).toBe(true);

    const paymentNode = snapshot.nodes.find(
      (n) => n.state === 'new' && n.label.toLowerCase().includes('payment'),
    );
    expect(paymentNode).toBeDefined();
    const upstreamOfPay = getUpstreamDependencies(snapshot, paymentNode!.id);
    expect(upstreamOfPay.some((u) => u.edge.inferred && u.node?.inferred)).toBe(true);

    const drift = buildScopeDriftReport({
      projectId: 'proj-1',
      baseline,
      proposals: detected.proposals,
      dependencySnapshot: snapshot,
    });
    expect(drift.methodologyNote).toContain('rather than a single percentage');

    const project: Project = {
      id: 'proj-1',
      ownerId: 'user-1',
      name: 'Client Portal Project',
      description: 'Scope test',
      projectType: 'app',
      status: 'active',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const report = buildScopeIntelligenceReport({
      project,
      activeBaseline: baseline,
      drift,
      proposals: detected.proposals,
      dependencySnapshot: snapshot,
      approvalHistory: [],
    });
    const md = formatScopeReportAsMarkdown(report);
    expect(md).toContain('## 2. Active Baseline Details');
    expect(md).toContain('## 9. Multi-Dimensional Impact Analysis');
    expect(md).toContain('REQ-001');
  });
});
