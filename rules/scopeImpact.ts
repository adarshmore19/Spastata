function randomUUID(): string {
  return globalThis.crypto.randomUUID();
}
import type {
  DimensionImpact,
  ImpactDimension,
  ImpactRating,
  ProjectType,
  ScopeBaseline,
  ScopeChangeImpact,
  ScopeChangeProposal,
} from '../src/lib/types';

interface DomainRule {
  id: string;
  regex: RegExp;
  rating: Exclude<ImpactRating, 'unknown'>;
  affectedDimensions: Partial<
    Record<
      ImpactDimension,
      {
        rating: Exclude<ImpactRating, 'unknown'>;
        implications: string[];
        considerations: string[];
        missing: string[];
      }
    >
  >;
}

const DOMAIN_IMPACT_RULES: readonly DomainRule[] = [
  {
    id: 'payments',
    regex: /\b(?:payment|checkout|billing|stripe|razorpay|paypal|refund|subscription|invoice)\b/i,
    rating: 'high',
    affectedDimensions: {
      functional: {
        rating: 'high',
        implications: ['Payment checkout flow, payment confirmation, and refund/failure states.'],
        considerations: [
          'Define whether partial refunds, recurring billing, or receipts are needed.',
        ],
        missing: ['Accepted payment methods and currency rules.'],
      },
      technical: {
        rating: 'high',
        implications: [
          'Payment provider SDK/API integration, webhook listener, and transaction ledger.',
        ],
        considerations: ['Idempotent payment retries and reconciliation workflows.'],
        missing: ['Payment gateway selection (e.g., Stripe, Razorpay, PayPal).'],
      },
      integrations: {
        rating: 'high',
        implications: ['External third-party payment gateway and merchant webhook integration.'],
        considerations: ['Sandbox vs production API credentials and compliance onboarding.'],
        missing: ['Merchant account ownership and readiness.'],
      },
      security: {
        rating: 'high',
        implications: [
          'Webhook signature verification, authorization checks, and PCI scope minimization.',
        ],
        considerations: ['Avoid storing raw card data directly; use hosted checkout/tokenization.'],
        missing: ['Compliance and tax/invoice verification requirements.'],
      },
      data_storage: {
        rating: 'medium',
        implications: ['Persistent transaction records, payment statuses, and audit references.'],
        considerations: ['Retention policy for financial audit trails.'],
        missing: [],
      },
      testing: {
        rating: 'high',
        implications: [
          'End-to-end tests for succeeded, declined, duplicate webhook, and refund scenarios.',
        ],
        considerations: ['Provider test-mode webhook simulation in CI.'],
        missing: [],
      },
      dependencies: {
        rating: 'high',
        implications: [
          'Depends on payment provider selection, authentication/order state, and notification receipts.',
        ],
        considerations: [],
        missing: ['Payment provider selection and merchant account confirmation.'],
      },
    },
  },
  {
    id: 'auth_security',
    regex:
      /\b(?:two[-\s]?factor|2fa|mfa|oauth|sso|authentication|login|role[-\s]?based|rbac|permissions?)\b/i,
    rating: 'high',
    affectedDimensions: {
      functional: {
        rating: 'medium',
        implications: [
          'Enrollment, verification challenge, recovery fallback, or role gating flows.',
        ],
        considerations: ['Account lockout and backup recovery code UX.'],
        missing: ['Supported second-factor methods (TOTP, SMS, email) or role matrix.'],
      },
      security: {
        rating: 'high',
        implications: [
          'Session validation, token rotation, rate-limited verification, and access-control enforcement.',
        ],
        considerations: ['Enforce authorization server-side as well as UI route guards.'],
        missing: [],
      },
      data_storage: {
        rating: 'medium',
        implications: [
          'Verification factor metadata, role assignments, and session security state.',
        ],
        considerations: [],
        missing: [],
      },
      testing: {
        rating: 'medium',
        implications: [
          'Auth bypass, expired token, role boundary, and failed challenge test coverage.',
        ],
        considerations: [],
        missing: [],
      },
      dependencies: {
        rating: 'medium',
        implications: [
          'Couples closely with existing user registration and password recovery flows.',
        ],
        considerations: [],
        missing: ['Identity provider / MFA policy expectations.'],
      },
    },
  },
  {
    id: 'admin_crm_inventory',
    regex:
      /\b(?:admin\s+(?:dashboard|panel|portal)|crm|inventory|catalog|back[-\s]?office|analytics|reporting)\b/i,
    rating: 'high',
    affectedDimensions: {
      functional: {
        rating: 'high',
        implications: [
          'Dedicated management views, CRUD workflows, filtering, and operational state transitions.',
        ],
        considerations: ['Clarify exact operator roles and approval permissions.'],
        missing: ['Admin operator roles and core metrics/actions required.'],
      },
      technical: {
        rating: 'high',
        implications: [
          'Protected administrative API endpoints, pagination, and state synchronization.',
        ],
        considerations: [],
        missing: [],
      },
      data_storage: {
        rating: 'high',
        implications: [
          'Additional domain entities, stock/entity mutation history, and reporting indexes.',
        ],
        considerations: ['Concurrency handling on inventory stock updates if applicable.'],
        missing: ['Data retention and CSV/export expectations.'],
      },
      security: {
        rating: 'high',
        implications: ['Strict admin RBAC boundaries and privileged-action audit logging.'],
        considerations: [],
        missing: ['Role separation between standard users and admins.'],
      },
      deliverables: {
        rating: 'high',
        implications: [
          'Introduces new internal management UI module beyond public client-facing deliverables.',
        ],
        considerations: [],
        missing: [],
      },
    },
  },
  {
    id: 'mobile_platform',
    regex: /\b(?:mobile\s+app(?:lication)?|ios|android|react\s+native|flutter)\b/i,
    rating: 'high',
    affectedDimensions: {
      functional: {
        rating: 'high',
        implications: [
          'Mobile-specific navigation, device permissions, and platform lifecycle states.',
        ],
        considerations: ['Feature parity vs focused companion scope compared to web.'],
        missing: ['Target OS versions and offline/push-notification expectations.'],
      },
      technical: {
        rating: 'high',
        implications: [
          'Cross-platform or native mobile codebase plus shared versioned API contract.',
        ],
        considerations: ['Over-the-air updates or shared design tokens.'],
        missing: ['Native vs cross-platform framework preference.'],
      },
      infrastructure: {
        rating: 'high',
        implications: [
          'App Store / Google Play release pipelines, signing certificates, and store review cycles.',
        ],
        considerations: ['Apple/Google developer account provisioning timeline.'],
        missing: ['App store account ownership and release deployment responsibility.'],
      },
      testing: {
        rating: 'high',
        implications: ['Multi-device viewport testing and platform-specific regression suites.'],
        considerations: [],
        missing: [],
      },
      deliverables: {
        rating: 'high',
        implications: ['Adds packaged mobile application builds alongside web deliverables.'],
        considerations: [],
        missing: [],
      },
    },
  },
  {
    id: 'media_upload',
    regex: /\b(?:upload|video|media|images?|attachments?|storage|mb|gb)\b/i,
    rating: 'medium',
    affectedDimensions: {
      data_storage: {
        rating: 'high',
        implications: [
          'Object/blob storage capacity, MIME type validation, and size limits enforcement.',
        ],
        considerations: ['Video transcoding, CDN delivery, and orphaned file cleanup.'],
        missing: ['Allowed file formats, retention policy, and bandwidth/storage quotas.'],
      },
      security: {
        rating: 'medium',
        implications: [
          'File extension/content-type validation, signed upload URLs, and abuse throttling.',
        ],
        considerations: ['Malware scanning or private bucket ACLs where needed.'],
        missing: [],
      },
      infrastructure: {
        rating: 'medium',
        implications: ['Direct-to-storage presigned upload infrastructure and CDN egress routing.'],
        considerations: [],
        missing: [],
      },
    },
  },
  {
    id: 'offline_sync',
    regex: /\b(?:offline|sync|synchroni[sz]e|real[-\s]?time|websocket)\b/i,
    rating: 'high',
    affectedDimensions: {
      technical: {
        rating: 'high',
        implications: [
          'Local persistence cache, conflict resolution rules, or real-time transport channels.',
        ],
        considerations: [
          'Define conflict resolution precedence (last-write-wins vs manual merge).',
        ],
        missing: ['Which workflows must work offline vs require live sync.'],
      },
      data_storage: {
        rating: 'high',
        implications: ['Client-side indexed storage and server version vectors/timestamps.'],
        considerations: [],
        missing: [],
      },
      testing: {
        rating: 'high',
        implications: ['Network partition, reconnect replay, and race-condition tests.'],
        considerations: [],
        missing: [],
      },
    },
  },
];

const ALL_DIMENSIONS: readonly ImpactDimension[] = [
  'functional',
  'technical',
  'dependencies',
  'integrations',
  'security',
  'data_storage',
  'infrastructure',
  'testing',
  'deliverables',
  'timeline',
  'budget',
];

function maxRating(a: ImpactRating, b: ImpactRating): ImpactRating {
  const rank: Record<ImpactRating, number> = {
    unknown: 0,
    low: 1,
    medium: 2,
    high: 3,
  };
  return rank[b] > rank[a] ? b : a;
}

/**
 * Generates an explainable 11-dimension ScopeChangeImpact without fabricating timelines or costs.
 * Unknown effort/budget fields always stay 'unknown' with explicit reasons of missing context.
 */
export function analyzeProposalImpact(
  proposal: Pick<
    ScopeChangeProposal,
    | 'id'
    | 'projectId'
    | 'baselineId'
    | 'classification'
    | 'relatedRequirementIds'
    | 'originalRequirement'
    | 'proposedRequirement'
    | 'evidenceQuote'
    | 'explanation'
  >,
  baseline: ScopeBaseline,
  _projectType: ProjectType,
): ScopeChangeImpact {
  const haystack = [
    proposal.proposedRequirement?.label ?? '',
    proposal.originalRequirement?.label ?? '',
    proposal.evidenceQuote ?? '',
    proposal.explanation,
  ]
    .join(' ')
    .trim();

  const matchedRules = DOMAIN_IMPACT_RULES.filter((r) => r.regex.test(haystack));
  const explicitChangeText =
    proposal.evidenceQuote?.trim() ||
    proposal.proposedRequirement?.label ||
    proposal.originalRequirement?.label ||
    proposal.explanation;

  const affectedReqIds = new Set<string>(proposal.relatedRequirementIds);
  for (const baseReq of baseline.approvedRequirements) {
    const referencesRelated = (baseReq.dependencies ?? []).some(
      (dep) => dep.targetId && affectedReqIds.has(dep.targetId),
    );
    if (referencesRelated) {
      affectedReqIds.add(baseReq.id);
    }
  }

  const allDerivedImplications = new Set<string>();
  const allConsiderations = new Set<string>();
  const allUnresolved = new Set<string>();

  const hasExplicitDeadlineChange =
    /\b(?:\d+\s*(?:days?|weeks?|months?)|\d{4}-\d{2}-\d{2}|june|july|august|deadline|urgent|asap)\b/i.test(
      haystack,
    );
  const hasExplicitBudgetMention = /(?:₹|\$|€|£|\b(?:usd|inr|eur|gbp|budget)\b)/i.test(haystack);

  const dimensions: DimensionImpact[] = ALL_DIMENSIONS.map((dimension) => {
    const dimImplications: string[] = [];
    const dimConsiderations: string[] = [];
    const dimMissing: string[] = [];
    let rating: ImpactRating = proposal.classification === 'unchanged' ? 'low' : 'low';

    if (dimension === 'timeline') {
      if (hasExplicitDeadlineChange) {
        rating = proposal.classification === 'potential_conflict' ? 'high' : 'medium';
        dimImplications.push(
          'Incoming text modifies or introduces schedule timing relative to the approved baseline.',
        );
        dimMissing.push('Confirmed milestone sizing and delivery sequence with engineering team.');
        dimImplications.forEach((i) => allDerivedImplications.add(i));
        dimMissing.forEach((m) => allUnresolved.add(m));
        return {
          dimension,
          rating,
          explanation:
            'Schedule impact is flagged from explicit timing wording, though exact implementation hours are not calculated.',
          explicitChanges: [explicitChangeText],
          derivedImplications: dimImplications,
          suggestedConsiderations: [
            'Re-estimate milestone schedule after confirming scope acceptance.',
          ],
          unresolvedDecisions: dimMissing,
        };
      }

      const missingTimelineInfo =
        matchedRules.length > 0
          ? 'Team effort estimate and revised target launch date have not been supplied.'
          : 'No schedule impact data or target date delta was provided in the baseline or request.';
      allUnresolved.add(missingTimelineInfo);
      return {
        dimension,
        rating: 'unknown',
        explanation: `Unknown — Spastata does not fabricate engineering hours or deadlines. ${missingTimelineInfo}`,
        explicitChanges: [explicitChangeText],
        derivedImplications: [],
        suggestedConsiderations: ['Confirm whether target launch dates shift if accepted.'],
        unresolvedDecisions: [missingTimelineInfo],
      };
    }

    if (dimension === 'budget') {
      if (hasExplicitBudgetMention) {
        rating = 'medium';
        dimImplications.push(
          'Explicit budget or currency figure mentioned; review fee alignment against baseline deliverables.',
        );
        dimConsiderations.push('Confirm whether stated budget covers ongoing third-party fees.');
        dimImplications.forEach((i) => allDerivedImplications.add(i));
        return {
          dimension,
          rating,
          explanation:
            'Budget figure mentioned explicitly in source text; commercial reassessment needed.',
          explicitChanges: [explicitChangeText],
          derivedImplications: dimImplications,
          suggestedConsiderations: dimConsiderations,
          unresolvedDecisions: ['Written cost sign-off after commercial review.'],
        };
      }

      const thirdPartyNote = matchedRules.some(
        (r) => r.id === 'payments' || r.id === 'mobile_platform' || r.id === 'media_upload',
      )
        ? 'Third-party service/gateway/storage fees and commercial pricing approval are unavailable.'
        : 'Commercial budget terms and rate impact are not specified in the baseline or incoming request.';
      allUnresolved.add(thirdPartyNote);
      return {
        dimension,
        rating: 'unknown',
        explanation: `Unknown — Spastata never invents pricing or project budgets. ${thirdPartyNote}`,
        explicitChanges: [explicitChangeText],
        derivedImplications: [],
        suggestedConsiderations: [
          'Review potential vendor/infrastructure costs and agree a written change order if applicable.',
        ],
        unresolvedDecisions: [thirdPartyNote],
      };
    }

    for (const rule of matchedRules) {
      const ruleDim = rule.affectedDimensions[dimension];
      if (!ruleDim) continue;
      rating = maxRating(rating, ruleDim.rating);
      dimImplications.push(...ruleDim.implications);
      dimConsiderations.push(...ruleDim.considerations);
      dimMissing.push(...ruleDim.missing);
    }

    if (proposal.classification === 'removed') {
      if (dimension === 'deliverables' || dimension === 'dependencies') {
        rating = maxRating(rating, affectedReqIds.size > 1 ? 'high' : 'medium');
        dimImplications.push(
          'Removing a baselined requirement alters agreed deliverables and may break dependent workflows.',
        );
      }
      if (dimension === 'testing') {
        rating = maxRating(rating, 'low');
        dimConsiderations.push('Retire obsolete test cases and re-verify adjacent flows.');
      }
    } else if (proposal.classification === 'modified') {
      if (dimension === 'functional' || dimension === 'testing' || dimension === 'deliverables') {
        rating = maxRating(rating, 'medium');
        dimImplications.push(
          'Existing baseline capability and acceptance criteria require revision.',
        );
      }
    } else if (proposal.classification === 'potential_conflict') {
      if (dimension === 'functional' || dimension === 'technical') {
        rating = 'high';
        dimImplications.push(
          'Conflicts directly with approved baseline constraint; cannot proceed until resolved.',
        );
      }
    } else if (proposal.classification === 'uncertain') {
      if (dimension === 'functional') {
        rating = 'unknown';
        dimMissing.push(
          'Client clarification required to determine whether this is new or a revision.',
        );
      }
    }

    if (dimImplications.length === 0 && dimConsiderations.length === 0 && dimMissing.length === 0) {
      if (
        matchedRules.length === 0 &&
        proposal.classification === 'added' &&
        dimension === 'functional'
      ) {
        rating = 'medium';
        dimImplications.push('Introduces new functional scope outside the approved baseline.');
      } else if (
        matchedRules.length === 0 &&
        proposal.classification === 'added' &&
        dimension === 'deliverables'
      ) {
        rating = 'medium';
        dimImplications.push('Adds an extra deliverable item requiring baseline sign-off.');
      } else if (
        matchedRules.length === 0 &&
        proposal.classification === 'added' &&
        dimension === 'testing'
      ) {
        rating = 'low';
        dimConsiderations.push(
          'Add verification test cases once acceptance criteria are confirmed.',
        );
      } else if (rating === 'low') {
        dimConsiderations.push(
          `No direct ${dimension.replace('_', ' ')} disruption detected deterministically.`,
        );
      }
    }

    dimImplications.forEach((i) => allDerivedImplications.add(i));
    dimConsiderations.forEach((c) => allConsiderations.add(c));
    dimMissing.forEach((m) => allUnresolved.add(m));

    const summaryExplanation =
      dimImplications[0] ??
      dimMissing[0] ??
      dimConsiderations[0] ??
      'Minimal impact expected under current scope.';

    return {
      dimension,
      rating,
      explanation: summaryExplanation,
      explicitChanges: [explicitChangeText],
      derivedImplications: [...new Set(dimImplications)],
      suggestedConsiderations: [...new Set(dimConsiderations)],
      unresolvedDecisions: [...new Set(dimMissing)],
    };
  });

  let overallRating: ImpactRating = 'low';
  for (const dim of dimensions) {
    if (dim.dimension === 'timeline' || dim.dimension === 'budget') continue;
    overallRating = maxRating(overallRating, dim.rating);
  }
  if (proposal.classification === 'uncertain' && matchedRules.length === 0) {
    overallRating = 'unknown';
  }

  return {
    id: `imp-${randomUUID()}`,
    proposalId: proposal.id,
    projectId: proposal.projectId,
    baselineId: proposal.baselineId,
    overallRating,
    dimensions,
    affectedRequirementIds: [...affectedReqIds],
    derivedTechnicalImplications: [...allDerivedImplications],
    suggestedConsiderations: [...allConsiderations],
    unresolvedDecisions: [...allUnresolved],
    createdAt: new Date().toISOString(),
  };
}
