import type {
  BriefVersion,
  ClientQuestion,
  MissingDecision,
  Project,
  ProjectBrief,
  Requirement,
  ScopeBaseline,
  SpecificationDocType,
  SpecificationDocument,
  SpecificationRevisionDiff,
  SpecificationSection,
  UserStoryItem,
} from '../src/lib/types';

function uuid(): string {
  return globalThis.crypto.randomUUID();
}

export const SPEC_NOT_SPECIFIED = 'Not specified.';

export interface SpecTemplateDescriptor {
  docType: SpecificationDocType;
  label: string;
  description: string;
  sectionTitles: ReadonlyArray<{ title: string; isOptional: boolean }>;
}

export const SPECIFICATION_TEMPLATES: ReadonlyArray<SpecTemplateDescriptor> = [
  {
    docType: 'prd',
    label: 'Product Requirements Document (PRD)',
    description:
      'Executive product context, goals, user journeys, functional/NFR requirements & open questions.',
    sectionTitles: [
      { title: 'Executive Summary', isOptional: false },
      { title: 'Problem Statement', isOptional: false },
      { title: 'Product Vision', isOptional: true },
      { title: 'Target Users', isOptional: false },
      { title: 'Goals and Objectives', isOptional: false },
      { title: 'Non-Goals & Exclusions', isOptional: true },
      { title: 'Functional Requirements', isOptional: false },
      { title: 'Non-Functional Requirements', isOptional: false },
      { title: 'User Journeys', isOptional: true },
      { title: 'Constraints', isOptional: false },
      { title: 'Dependencies', isOptional: false },
      { title: 'Risks', isOptional: true },
      { title: 'Success Metrics', isOptional: true },
      { title: 'Open Questions', isOptional: false },
      { title: 'Approval Status', isOptional: false },
    ],
  },
  {
    docType: 'srs',
    label: 'Software Requirements Specification (SRS)',
    description:
      'IEEE-structured system specification, interfaces, security, performance, NFRs & traceability matrix.',
    sectionTitles: [
      { title: 'Introduction & Purpose', isOptional: false },
      { title: 'Scope', isOptional: false },
      { title: 'Definitions & Terminology', isOptional: true },
      { title: 'Overall System Description', isOptional: false },
      { title: 'Functional Requirements', isOptional: false },
      { title: 'Non-Functional Requirements', isOptional: false },
      { title: 'External Interface Requirements', isOptional: false },
      { title: 'System Constraints', isOptional: false },
      { title: 'Data Requirements', isOptional: false },
      { title: 'Security Requirements', isOptional: false },
      { title: 'Performance Requirements', isOptional: false },
      { title: 'Error Handling & Resilience', isOptional: true },
      { title: 'Dependencies', isOptional: false },
      { title: 'Acceptance Criteria', isOptional: false },
      { title: 'Traceability Matrix', isOptional: false },
    ],
  },
  {
    docType: 'technical_spec',
    label: 'Technical Specification',
    description:
      'Architecture boundaries, data contracts, integration points, security controls & open technical decisions.',
    sectionTitles: [
      { title: 'Technical Overview', isOptional: false },
      { title: 'Explicit Stack & Environment Constraints', isOptional: false },
      { title: 'Component & Service Boundaries', isOptional: false },
      { title: 'Data & Persistence Model', isOptional: false },
      { title: 'Integration & API Contracts', isOptional: true },
      { title: 'Security & Authorization Controls', isOptional: false },
      { title: 'Open Technical Decisions', isOptional: false },
    ],
  },
  {
    docType: 'frd',
    label: 'Functional Requirements Document (FRD)',
    description:
      'Granular capability breakdown keyed strictly to verified REQ-XXX items and workflows.',
    sectionTitles: [
      { title: 'Functional Scope Summary', isOptional: false },
      { title: 'Core Workflows & Capabilities', isOptional: false },
      { title: 'User Roles & Access Rules', isOptional: false },
      { title: 'Validation & Business Rules', isOptional: true },
      { title: 'Unresolved Functional Decisions', isOptional: false },
    ],
  },
  {
    docType: 'user_stories',
    label: 'User Stories Specification',
    description:
      'Agile role-goal-benefit stories with Given/When/Then criteria tied to verified REQ-XXX evidence.',
    sectionTitles: [
      { title: 'Story Mapping Overview', isOptional: false },
      { title: 'Approved Story Backlog', isOptional: false },
      { title: 'Proposed Criteria & Unresolved Decisions', isOptional: false },
    ],
  },
  {
    docType: 'acceptance_criteria',
    label: 'Acceptance Criteria Specification',
    description:
      'Testable Given/When/Then verification gates distinguishing confirmed scope from proposed criteria.',
    sectionTitles: [
      { title: 'Verification Policy', isOptional: false },
      { title: 'Confirmed Acceptance Gates', isOptional: false },
      { title: 'Pending Verification Decisions', isOptional: false },
    ],
  },
  {
    docType: 'use_cases',
    label: 'Use Case Specifications',
    description:
      'Actors, preconditions, primary flows, and missing exception details per confirmed requirement.',
    sectionTitles: [
      { title: 'Actors & Roles', isOptional: false },
      { title: 'Primary Use Cases', isOptional: false },
      { title: 'Preconditions & Constraints', isOptional: true },
      { title: 'Missing Edge-Case Decisions', isOptional: false },
    ],
  },
  {
    docType: 'fnfr',
    label: 'Functional & Non-Functional Requirements',
    description:
      'Explicit partition between confirmed functional behavior and security/performance/compliance gaps.',
    sectionTitles: [
      { title: 'Functional Requirements Catalog', isOptional: false },
      { title: 'Security & Privacy NFRs', isOptional: false },
      { title: 'Performance & Reliability NFRs', isOptional: false },
      { title: 'Compliance & Accessibility Constraints', isOptional: true },
    ],
  },
  {
    docType: 'scope_statement',
    label: 'Project Scope Statement',
    description:
      'Baseline inclusions, explicit exclusions, deliverables, boundaries & assumptions.',
    sectionTitles: [
      { title: 'Project Purpose & Scope Summary', isOptional: false },
      { title: 'Approved Deliverables', isOptional: false },
      { title: 'In-Scope Requirements', isOptional: false },
      { title: 'Explicit Exclusions', isOptional: false },
      { title: 'Unresolved Boundary Decisions', isOptional: false },
    ],
  },
  {
    docType: 'sow',
    label: 'Statement of Work (SOW)',
    description:
      'Contract-grade deliverables, responsibilities, schedule, commercial boundaries & acceptance rules.',
    sectionTitles: [
      { title: 'Engagement Overview', isOptional: false },
      { title: 'In-Scope Work & Deliverables', isOptional: false },
      { title: 'Client vs Vendor Responsibilities', isOptional: false },
      { title: 'Schedule & Milestones', isOptional: false },
      { title: 'Commercial Terms & Exclusions', isOptional: false },
      { title: 'Acceptance Criteria & Sign-off', isOptional: false },
    ],
  },
  {
    docType: 'roadmap',
    label: 'Implementation Roadmap',
    description:
      'Dependency-ordered phases distinguishing explicit milestones from unscheduled backlog items.',
    sectionTitles: [
      { title: 'Delivery Sequencing Overview', isOptional: false },
      { title: 'Phase 1: Core Confirmed Capabilities', isOptional: false },
      { title: 'Dependency Blockers & Prerequisites', isOptional: false },
      { title: 'Timeline Commitments & Unscheduled Items', isOptional: false },
    ],
  },
  {
    docType: 'qa_plan',
    label: 'QA and Testing Plan',
    description:
      'Test matrix derived strictly from verified requirements, security boundaries, and unresolved QA gaps.',
    sectionTitles: [
      { title: 'QA Scope & Test Strategy', isOptional: false },
      { title: 'Functional Verification Matrix', isOptional: false },
      { title: 'Non-Functional & Security Testing', isOptional: false },
      { title: 'Environment & Sign-off Prerequisites', isOptional: false },
    ],
  },
];

export function getSpecTemplate(docType: SpecificationDocType): SpecTemplateDescriptor {
  return SPECIFICATION_TEMPLATES.find((t) => t.docType === docType) ?? SPECIFICATION_TEMPLATES[0]!;
}

function formatRequirementLine(r: Requirement, baselineName?: string): string {
  const quote = r.sourceQuote ? ` | Evidence: "${r.sourceQuote}"` : ' | Evidence: none';
  const deps =
    r.dependencies && r.dependencies.length > 0
      ? ` | Deps: ${r.dependencies.map((d) => d.targetLabel).join(', ')}`
      : '';
  const baseTag = baselineName ? ` | Baseline: ${baselineName}` : '';
  return `- **${r.id}** [${r.approvalStatus ?? 'Pending'} | Priority: ${r.priority ?? 'medium'}] ${r.label}${quote}${deps}${baseTag}`;
}

function deriveRoleFromLabel(label: string): string {
  const lower = label.toLowerCase();
  if (/\b(?:admin(?:istrator)?|staff|operator|moderator|manager)\b/.test(lower)) {
    return 'administrator';
  }
  if (/\b(?:client|customer|buyer|shopper|visitor)\b/.test(lower)) return 'customer';
  if (/\b(?:team|owner|author|freelancer|developer)\b/.test(lower)) return 'project owner';
  return 'end user';
}

export function generateUserStoriesFromRequirements(
  confirmedRequirements: readonly Requirement[],
): UserStoryItem[] {
  return confirmedRequirements.map((req, idx) => {
    const storyId = `US-${String(idx + 1).padStart(3, '0')}`;
    const role = deriveRoleFromLabel(req.label);
    const cleanedGoal = req.label
      .replace(/^Explicit\s+[a-z]+\s+count:\s*/i, 'support ')
      .replace(/^Technology\s+constraint:\s*/i, 'run on ')
      .replace(/[.!?]+$/, '')
      .trim();
    const goalLower = cleanedGoal.charAt(0).toLowerCase() + cleanedGoal.slice(1);
    const benefit =
      req.category === 'security' || /auth|login|2fa/i.test(req.label)
        ? 'account access remains protected as requested'
        : 'agreed project scope is fulfilled reliably';

    const statement = `As a ${role}, I want to ${goalLower}, so that ${benefit}.`;

    return {
      id: `story-${req.id}`,
      storyId,
      role,
      goal: goalLower,
      benefit,
      statement,
      acceptanceCriteria: [
        {
          id: `${storyId}-ac-1`,
          given: 'a validated user session matching the approved requirement',
          when: `the system executes ${goalLower}`,
          then: `behavior conforms strictly to "${req.sourceQuote ?? req.label}" (proposed GWT — confirm edge thresholds)`,
          isProposed: true,
        },
      ],
      dependencies: (req.dependencies ?? []).map((d) => d.targetLabel),
      priority: req.priority ?? 'medium',
      sourceRequirementIds: [req.id],
      evidenceQuotes: req.sourceQuote ? [req.sourceQuote] : [],
      approvalStatus: req.approvalStatus ?? 'Approved',
    };
  });
}

function buildSectionBody(
  title: string,
  context: {
    project: Project;
    confirmed: readonly Requirement[];
    unclear: readonly Requirement[];
    missing: readonly MissingDecision[];
    brief?: ProjectBrief;
    baseline?: ScopeBaseline | null;
    stories: readonly UserStoryItem[];
  },
): {
  body: string;
  factTag: SpecificationSection['factTag'];
  requirementRefs: string[];
  evidenceQuotes: string[];
} {
  const t = title.toLowerCase();
  const { project, confirmed, unclear, missing, brief, baseline, stories } = context;
  const baselineName = baseline?.name;

  const techReqs = confirmed.filter(
    (r) =>
      r.category === 'technical' ||
      /\b(?:react|next|vue|angular|node|python|django|fastapi|postgres|mongodb|supabase)\b/i.test(
        r.label,
      ),
  );
  const securityReqs = confirmed.filter(
    (r) =>
      r.category === 'security' ||
      /\b(?:auth|login|2fa|security|rbac|role|encrypt|oauth|permission)\b/i.test(r.label),
  );
  const perfReqs = confirmed.filter(
    (r) =>
      r.category === 'performance' || /\b(?:fast|speed|latency|load|performance)\b/i.test(r.label),
  );
  const timelineReqs = confirmed.filter(
    (r) => r.category === 'timeline' || r.category === 'deadline',
  );
  const constraintReqs = confirmed.filter(
    (r) => r.category === 'constraint' || r.category === 'budget',
  );
  const goalReqs = confirmed.filter((r) => r.category === 'objective' || r.category === 'goals');

  const refsFrom = (reqs: readonly Requirement[]) => reqs.map((r) => r.id);
  const quotesFrom = (reqs: readonly Requirement[]) =>
    reqs.map((r) => r.sourceQuote).filter((q): q is string => Boolean(q));

  if (
    t.includes('executive') ||
    t.includes('introduction') ||
    t.includes('overview') ||
    t.includes('engagement')
  ) {
    const summaryText =
      brief?.summary && brief.summary !== 'To be confirmed'
        ? brief.summary
        : project.description || SPEC_NOT_SPECIFIED;
    return {
      body: [
        `Project: ${project.name} (${project.projectType})`,
        `Client: ${project.clientName ?? SPEC_NOT_SPECIFIED}`,
        baseline
          ? `Active Scope Baseline: ${baseline.name} (Brief v${baseline.sourceVersionNumber})`
          : 'Active Scope Baseline: Not specified.',
        '',
        `Verified Overview: ${summaryText}`,
      ].join('\n'),
      factTag: confirmed.length > 0 ? 'client_confirmed' : 'not_specified',
      requirementRefs: refsFrom(confirmed.slice(0, 5)),
      evidenceQuotes: quotesFrom(confirmed.slice(0, 5)),
    };
  }

  if (
    (t.includes('functional') && !t.includes('non-functional')) ||
    t.includes('workflows') ||
    t.includes('use case') ||
    t.includes('scope &') ||
    t === 'scope' ||
    t.includes('in-scope')
  ) {
    const funcReqs = confirmed.filter((r) => r.category !== 'timeline' && r.category !== 'budget');
    if (funcReqs.length === 0) {
      return {
        body: `${SPEC_NOT_SPECIFIED} No confirmed functional requirements exist in the active baseline or version.`,
        factTag: 'not_specified',
        requirementRefs: [],
        evidenceQuotes: [],
      };
    }
    return {
      body: funcReqs.map((r) => formatRequirementLine(r, baselineName)).join('\n'),
      factTag: baseline ? 'approved_requirement' : 'client_confirmed',
      requirementRefs: refsFrom(funcReqs),
      evidenceQuotes: quotesFrom(funcReqs),
    };
  }

  if (t.includes('story') || t.includes('backlog') || t.includes('acceptance')) {
    if (stories.length === 0) {
      return {
        body: `${SPEC_NOT_SPECIFIED} Approve confirmed requirements first before generating stories and acceptance criteria.`,
        factTag: 'not_specified',
        requirementRefs: [],
        evidenceQuotes: [],
      };
    }
    return {
      body: stories
        .map(
          (s) =>
            `### ${s.storyId} (${s.sourceRequirementIds.join(', ')}) [${s.approvalStatus}]\n${s.statement}\n${s.acceptanceCriteria
              .map((ac) => `- **Given** ${ac.given}, **When** ${ac.when}, **Then** ${ac.then}`)
              .join('\n')}`,
        )
        .join('\n\n'),
      factTag: 'derived_recommendation',
      requirementRefs: refsFrom(confirmed),
      evidenceQuotes: quotesFrom(confirmed),
    };
  }

  if (t.includes('security')) {
    if (securityReqs.length === 0) {
      return {
        body: `${SPEC_NOT_SPECIFIED} Security commitments, auth providers, and compliance guarantees are NOT fabricated by Spastata — confirm explicit authentication and data-protection rules with the client.`,
        factTag: 'not_specified',
        requirementRefs: [],
        evidenceQuotes: [],
      };
    }
    return {
      body: securityReqs.map((r) => formatRequirementLine(r, baselineName)).join('\n'),
      factTag: 'client_confirmed',
      requirementRefs: refsFrom(securityReqs),
      evidenceQuotes: quotesFrom(securityReqs),
    };
  }

  if (t.includes('performance') || t.includes('non-functional')) {
    const nfrPool = [
      ...perfReqs,
      ...unclear.filter((u) => u.category === 'performance' || u.category === 'quality'),
    ];
    if (nfrPool.length === 0) {
      return {
        body: `${SPEC_NOT_SPECIFIED} Concrete SLA targets (latency p95, uptime, concurrency) are missing; Spastata never invents performance guarantees.`,
        factTag: 'not_specified',
        requirementRefs: [],
        evidenceQuotes: [],
      };
    }
    return {
      body: nfrPool
        .map(
          (r) =>
            `${formatRequirementLine(r, baselineName)}${r.classification === 'Unclear' ? ' [Unresolved threshold — client SLA needed]' : ''}`,
        )
        .join('\n'),
      factTag: perfReqs.length > 0 ? 'client_confirmed' : 'unresolved_decision',
      requirementRefs: refsFrom(nfrPool),
      evidenceQuotes: quotesFrom(nfrPool),
    };
  }

  if (
    t.includes('constraint') ||
    t.includes('technical') ||
    t.includes('stack') ||
    t.includes('interface') ||
    t.includes('data')
  ) {
    const pool = [...techReqs, ...constraintReqs];
    if (pool.length === 0) {
      return {
        body: `${SPEC_NOT_SPECIFIED} No explicit stack, API interface, or storage constraints were stated by the client.`,
        factTag: 'not_specified',
        requirementRefs: [],
        evidenceQuotes: [],
      };
    }
    return {
      body: pool.map((r) => formatRequirementLine(r, baselineName)).join('\n'),
      factTag: 'client_confirmed',
      requirementRefs: refsFrom(pool),
      evidenceQuotes: quotesFrom(pool),
    };
  }

  if (
    t.includes('timeline') ||
    t.includes('schedule') ||
    t.includes('milestone') ||
    t.includes('phase') ||
    t.includes('commercial')
  ) {
    const commercialAndSchedule = [...timelineReqs, ...constraintReqs];
    if (commercialAndSchedule.length === 0) {
      return {
        body: `${SPEC_NOT_SPECIFIED} Deadlines, budgets, and milestone dates must be explicitly confirmed by stakeholders and are never fabricated.`,
        factTag: 'not_specified',
        requirementRefs: [],
        evidenceQuotes: [],
      };
    }
    return {
      body: commercialAndSchedule.map((r) => formatRequirementLine(r, baselineName)).join('\n'),
      factTag: 'client_confirmed',
      requirementRefs: refsFrom(commercialAndSchedule),
      evidenceQuotes: quotesFrom(commercialAndSchedule),
    };
  }

  if (t.includes('dependencies') || t.includes('blocker') || t.includes('matrix')) {
    const withDeps = confirmed.filter((r) => (r.dependencies?.length ?? 0) > 0);
    const lines = [
      ...withDeps.map((r) => formatRequirementLine(r, baselineName)),
      ...confirmed
        .filter((r) => (r.dependencies?.length ?? 0) === 0)
        .map(
          (r) =>
            `- **${r.id}**: ${r.label} → No recorded dependencies | Evidence: "${r.sourceQuote ?? 'none'}"`,
        ),
    ];
    return {
      body: lines.length > 0 ? lines.join('\n') : SPEC_NOT_SPECIFIED,
      factTag: lines.length > 0 ? 'approved_requirement' : 'not_specified',
      requirementRefs: refsFrom(confirmed),
      evidenceQuotes: quotesFrom(confirmed),
    };
  }

  if (t.includes('exclusion') || t.includes('non-goal')) {
    const exclusions = baseline?.scopeExclusions ?? [];
    return {
      body:
        exclusions.length > 0
          ? exclusions.map((e) => `- [User-defined Exclusion] ${e.text}`).join('\n')
          : `${SPEC_NOT_SPECIFIED} No explicit exclusions recorded.`,
      factTag: exclusions.length > 0 ? 'approved_requirement' : 'not_specified',
      requirementRefs: [],
      evidenceQuotes: [],
    };
  }

  if (t.includes('deliverable')) {
    const delivs = brief?.deliverables ?? [];
    return {
      body:
        delivs.length > 0
          ? delivs.map((d) => `- ${d}`).join('\n')
          : confirmed.length > 0
            ? confirmed.map((r) => formatRequirementLine(r, baselineName)).join('\n')
            : SPEC_NOT_SPECIFIED,
      factTag: delivs.length > 0 || confirmed.length > 0 ? 'approved_requirement' : 'not_specified',
      requirementRefs: refsFrom(confirmed),
      evidenceQuotes: quotesFrom(confirmed),
    };
  }

  if (t.includes('responsibilit')) {
    const resp = brief?.responsibilities ?? [];
    return {
      body:
        resp.length > 0
          ? resp.map((item) => `- ${item}`).join('\n')
          : `${SPEC_NOT_SPECIFIED} Content, hosting, and deployment responsibilities require client confirmation.`,
      factTag: resp.length > 0 ? 'client_confirmed' : 'not_specified',
      requirementRefs: refsFrom(confirmed.filter((r) => r.category === 'responsibility')),
      evidenceQuotes: quotesFrom(confirmed.filter((r) => r.category === 'responsibility')),
    };
  }

  if (t.includes('goal') || t.includes('objective')) {
    const objTexts = brief?.objectives ?? [];
    const lines = [
      ...objTexts.map((o) => `- ${o}`),
      ...goalReqs.map((r) => formatRequirementLine(r, baselineName)),
    ];
    return {
      body: lines.length > 0 ? lines.join('\n') : `${SPEC_NOT_SPECIFIED}`,
      factTag: lines.length > 0 ? 'client_confirmed' : 'not_specified',
      requirementRefs: refsFrom(goalReqs),
      evidenceQuotes: quotesFrom(goalReqs),
    };
  }

  if (
    t.includes('open') ||
    t.includes('unresolved') ||
    t.includes('missing') ||
    t.includes('question') ||
    t.includes('sign-off') ||
    t.includes('approval')
  ) {
    const lines = [
      ...unclear.map((u) => `- **${u.id} [Unclear]**: ${u.label} — "${u.sourceQuote ?? ''}"`),
      ...missing.map((m) => `- **${m.id} [Missing]**: ${m.label} — ${m.explanation}`),
    ];
    return {
      body:
        lines.length > 0
          ? lines.join('\n')
          : 'No open missing decisions recorded; stakeholder sign-off remains pending explicit review.',
      factTag: lines.length > 0 ? 'unresolved_decision' : 'not_specified',
      requirementRefs: refsFrom(unclear),
      evidenceQuotes: quotesFrom(unclear),
    };
  }

  return {
    body: `${SPEC_NOT_SPECIFIED} Provide verified input or edit this section manually before client sign-off.`,
    factTag: 'not_specified',
    requirementRefs: [],
    evidenceQuotes: [],
  };
}

export function generateSpecificationDocument(input: {
  id?: string;
  project: Project;
  docType: SpecificationDocType;
  title?: string;
  version?: BriefVersion | null;
  baseline?: ScopeBaseline | null;
  requirements?: readonly Requirement[];
  missingDecisions?: readonly MissingDecision[];
  questions?: readonly ClientQuestion[];
  createdBy: string;
}): SpecificationDocument {
  const template = getSpecTemplate(input.docType);
  const confirmed = (
    input.baseline?.approvedRequirements ??
    input.version?.requirementSnapshot ??
    input.requirements ??
    []
  ).filter((r) => r.classification === 'Confirmed' && r.approvalStatus !== 'Rejected');

  const unclear = (
    input.baseline?.unclearRequirements ??
    input.version?.requirementSnapshot ??
    input.requirements ??
    []
  ).filter((r) => r.classification === 'Unclear' && r.approvalStatus !== 'Rejected');

  const missing = [
    ...(input.baseline?.unresolvedDecisions ??
      input.version?.missingSnapshot ??
      input.missingDecisions ??
      []),
  ];

  const stories = generateUserStoriesFromRequirements(confirmed);
  const brief = input.version?.briefSnapshot;

  const sections: SpecificationSection[] = template.sectionTitles.map((tmpl, idx) => {
    const built = buildSectionBody(tmpl.title, {
      project: input.project,
      confirmed,
      unclear,
      missing,
      brief,
      baseline: input.baseline,
      stories,
    });
    return {
      id: `sec-${idx + 1}-${uuid().slice(0, 6)}`,
      order: idx,
      number: `${idx + 1}`,
      title: tmpl.title,
      body: built.body,
      factTag: built.factTag,
      requirementRefs: built.requirementRefs,
      evidenceQuotes: built.evidenceQuotes,
      isOptional: tmpl.isOptional,
    };
  });

  const missingInfoWarnings: string[] = [];
  if (confirmed.length === 0) {
    missingInfoWarnings.push(
      'No approved confirmed requirements are present; sections are marked "Not specified." until requirements are confirmed.',
    );
  }
  if (missing.length > 0) {
    missingInfoWarnings.push(
      `${missing.length} unresolved decision(s) prevent full completion: ${missing
        .slice(0, 4)
        .map((m) => m.label)
        .join(', ')}.`,
    );
  }

  const clarificationQuestions: ClientQuestion[] =
    input.questions && input.questions.length > 0
      ? [...input.questions]
      : missing.map((m, idx) => ({
          id: `spec-q-${idx + 1}`,
          question: `Please clarify: ${m.label} (${m.explanation})`,
          priority: m.priority,
          explanation: m.explanation,
          relatedItemId: m.id,
        }));

  const now = new Date().toISOString();
  const docTitle = input.title?.trim() || `${input.project.name} — ${template.label}`;

  return {
    id: input.id ?? `spec-${uuid()}`,
    projectId: input.project.id,
    baselineId: input.baseline?.id,
    sourceVersionNumber: input.baseline?.sourceVersionNumber ?? input.version?.versionNumber,
    docType: input.docType,
    title: docTitle,
    versionNumber: 1,
    status: 'draft',
    sections,
    userStories: stories,
    missingInfoWarnings,
    clarificationQuestions,
    revisions: [
      {
        versionNumber: 1,
        summary: `Initial generated ${template.label}`,
        sections,
        userStories: stories,
        createdBy: input.createdBy,
        createdAt: now,
      },
    ],
    createdBy: input.createdBy,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Regenerates a single targeted section without overwriting any other edited section.
 */
export function regenerateSpecificationSection(
  doc: SpecificationDocument,
  sectionId: string,
  context: {
    project: Project;
    confirmed: readonly Requirement[];
    unclear: readonly Requirement[];
    missing: readonly MissingDecision[];
    brief?: ProjectBrief;
    baseline?: ScopeBaseline | null;
  },
): SpecificationDocument {
  const stories = generateUserStoriesFromRequirements(context.confirmed);
  const nextSections = doc.sections.map((sec) => {
    if (sec.id !== sectionId) return sec;
    const rebuilt = buildSectionBody(sec.title, {
      ...context,
      stories,
    });
    return {
      ...sec,
      body: rebuilt.body,
      factTag: rebuilt.factTag,
      requirementRefs: rebuilt.requirementRefs,
      evidenceQuotes: rebuilt.evidenceQuotes,
    };
  });

  return {
    ...doc,
    sections: nextSections,
    updatedAt: new Date().toISOString(),
  };
}

export function compareSpecificationRevisions(
  doc: SpecificationDocument,
  fromVersion: number,
  toVersion: number,
): SpecificationRevisionDiff {
  const fromRev = doc.revisions.find((r) => r.versionNumber === fromVersion);
  const toRev = doc.revisions.find((r) => r.versionNumber === toVersion);
  if (!fromRev || !toRev) {
    return {
      fromVersion,
      toVersion,
      addedSections: [],
      removedSections: [],
      modifiedSections: [],
      addedStories: [],
      removedStories: [],
    };
  }

  const fromByTitle = new Map(fromRev.sections.map((s) => [s.title, s]));
  const toByTitle = new Map(toRev.sections.map((s) => [s.title, s]));

  const addedSections = toRev.sections.filter((s) => !fromByTitle.has(s.title)).map((s) => s.title);
  const removedSections = fromRev.sections
    .filter((s) => !toByTitle.has(s.title))
    .map((s) => s.title);
  const modifiedSections = toRev.sections
    .filter((s) => {
      const prev = fromByTitle.get(s.title);
      return prev !== undefined && prev.body !== s.body;
    })
    .map((s) => ({
      title: s.title,
      beforeBody: fromByTitle.get(s.title)!.body,
      afterBody: s.body,
    }));

  const fromStoryIds = new Set(fromRev.userStories.map((u) => u.storyId));
  const toStoryIds = new Set(toRev.userStories.map((u) => u.storyId));

  return {
    fromVersion,
    toVersion,
    addedSections,
    removedSections,
    modifiedSections,
    addedStories: toRev.userStories
      .filter((u) => !fromStoryIds.has(u.storyId))
      .map((u) => u.storyId),
    removedStories: fromRev.userStories
      .filter((u) => !toStoryIds.has(u.storyId))
      .map((u) => u.storyId),
  };
}
