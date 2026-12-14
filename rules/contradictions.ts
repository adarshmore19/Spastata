import type {
  ConflictCategory,
  ConflictSeverity,
  ContradictionFinding,
  ExtractedEntity,
} from '../src/lib/types';
import { verifyQuote } from './quoteVerifier';

export interface ClauseSpan {
  text: string;
  start: number;
  end: number;
}

export interface AIConflictProposal {
  category: ConflictCategory;
  severity: ConflictSeverity;
  firstStatement: string;
  secondStatement: string;
  firstQuote: string;
  secondQuote: string;
  explanation: string;
  recommendedQuestion: string;
}

export interface AIConflictVerificationResult {
  verified: ContradictionFinding[];
  rejectedCount: number;
}

const COMPLEX_SCOPE_MODULES: ReadonlyArray<{ key: string; label: string; regex: RegExp }> = [
  { key: 'crm', label: 'custom CRM', regex: /\b(?:custom\s+)?crm\b/i },
  {
    key: 'payments',
    label: 'payment integration',
    regex: /\b(?:payment(?:s)?\s+integration|stripe|paypal|razorpay|checkout\s+billing)\b/i,
  },
  {
    key: 'analytics',
    label: 'analytics/reporting',
    regex: /\b(?:analytics|reporting\s+dashboard|bi\s+reports)\b/i,
  },
  {
    key: 'admin',
    label: 'admin dashboard',
    regex: /\b(?:admin\s+(?:dashboard|panel|portal)|back[-\s]?office)\b/i,
  },
  {
    key: 'auth',
    label: 'authentication & roles',
    regex: /\b(?:user\s+accounts?|role[-\s]?based\s+access|multi[-\s]?role|oauth|sso)\b/i,
  },
  {
    key: 'ecommerce',
    label: 'e-commerce platform',
    regex: /\b(?:e[-\s]?commerce|online\s+store|inventory\s+management)\b/i,
  },
  {
    key: 'mobile',
    label: 'native mobile apps',
    regex:
      /\b(?:native\s+(?:ios|android)(?:\s+and\s+(?:ios|android))?\s+apps?|ios\s+and\s+android\s+(?:mobile\s+)?apps?)\b/i,
  },
  {
    key: 'realtime',
    label: 'real-time sync',
    regex: /\b(?:real[-\s]?time\s+(?:sync|synchronization|chat|collaboration))\b/i,
  },
  {
    key: 'multilang',
    label: 'multi-language support',
    regex: /\b(?:multi[-\s]?language|multilingual)\b/i,
  },
];

/**
 * Splits text into sentence/clause spans with exact character offsets in originalText.
 * Preserves decimals (e.g. 3.5) and dotted tech names (e.g. Next.js, Node.js).
 */
export function splitClausesWithOffsets(originalText: string): ClauseSpan[] {
  if (!originalText.trim()) return [];

  const clauses: ClauseSpan[] = [];
  let start = 0;

  const pushSlice = (rawStart: number, rawEnd: number) => {
    let s = rawStart;
    let e = rawEnd;
    while (s < e && /\s/.test(originalText[s] ?? '')) s++;
    while (e > s && /\s/.test(originalText[e - 1] ?? '')) e--;
    if (e > s) {
      clauses.push({
        text: originalText.slice(s, e),
        start: s,
        end: e,
      });
    }
  };

  for (let i = 0; i < originalText.length; i++) {
    const ch = originalText[i]!;
    if (ch === '\n' || ch === ';') {
      pushSlice(start, i);
      start = i + 1;
      continue;
    }
    if (ch === '.' || ch === '!' || ch === '?') {
      const next = originalText[i + 1] ?? '';
      const prev = i > 0 ? (originalText[i - 1] ?? '') : '';
      const isDecimal = ch === '.' && /\d/.test(prev) && /\d/.test(next);
      const isDottedName = ch === '.' && /[a-z0-9]/i.test(prev) && /[a-z0-9]/i.test(next);
      const endsBoundary = next === '' || /\s/.test(next);
      if (!isDecimal && !isDottedName && endsBoundary) {
        pushSlice(start, i + 1);
        start = i + 1;
      }
    }
  }

  pushSlice(start, originalText.length);
  return clauses;
}

function makeVerifiedFinding(
  originalText: string,
  params: {
    id: string;
    category: ConflictCategory;
    isPotentialRisk?: boolean;
    severity: ConflictSeverity;
    firstStatement: string;
    secondStatement: string;
    firstQuote: string;
    secondQuote: string;
    explanation: string;
    recommendedQuestion: string;
    origin: 'rules' | 'ai';
  },
): ContradictionFinding | null {
  const firstCheck = verifyQuote(originalText, params.firstQuote);
  const secondCheck = verifyQuote(originalText, params.secondQuote);

  if (
    !firstCheck.valid ||
    !firstCheck.matchedQuote ||
    firstCheck.startIndex === null ||
    firstCheck.endIndex === null ||
    !secondCheck.valid ||
    !secondCheck.matchedQuote ||
    secondCheck.startIndex === null ||
    secondCheck.endIndex === null
  ) {
    return null;
  }

  return {
    id: params.id,
    category: params.category,
    isPotentialRisk: params.category === 'budget_scope_tension' ? true : params.isPotentialRisk,
    severity: params.severity,
    firstStatement: params.firstStatement,
    secondStatement: params.secondStatement,
    firstQuote: firstCheck.matchedQuote,
    secondQuote: secondCheck.matchedQuote,
    firstSpan: { start: firstCheck.startIndex, end: firstCheck.endIndex },
    secondSpan: { start: secondCheck.startIndex, end: secondCheck.endIndex },
    explanation: params.explanation,
    recommendedQuestion: params.recommendedQuestion,
    origin: params.origin,
    verificationStatus: 'verified',
    resolutionStatus: 'unresolved',
    decisionHistory: [],
  };
}

function findMatchingClause(clauses: readonly ClauseSpan[], regex: RegExp): ClauseSpan | undefined {
  return clauses.find((c) => regex.test(c.text));
}

function resolveConflictQuotes(
  clauses: readonly ClauseSpan[],
  regexA: RegExp,
  regexB: RegExp,
): { quoteA: string; quoteB: string; clauseA: ClauseSpan; clauseB: ClauseSpan } | null {
  const clauseA = findMatchingClause(clauses, regexA);
  const clauseB = findMatchingClause(clauses, regexB);
  if (!clauseA || !clauseB) return null;

  if (clauseA.start !== clauseB.start) {
    return { quoteA: clauseA.text, quoteB: clauseB.text, clauseA, clauseB };
  }

  const mA = new RegExp(regexA.source, regexA.flags.replace('g', '')).exec(clauseA.text);
  const mB = new RegExp(regexB.source, regexB.flags.replace('g', '')).exec(clauseB.text);
  if (!mA?.[0] || !mB?.[0]) return null;

  const startA = clauseA.start + mA.index;
  const endA = startA + mA[0].length;
  const startB = clauseB.start + mB.index;
  const endB = startB + mB[0].length;
  if (startA < endB && startB < endA) return null;

  return {
    quoteA: mA[0].trim(),
    quoteB: mB[0].trim(),
    clauseA,
    clauseB,
  };
}

function detectComplexModules(
  clauses: readonly ClauseSpan[],
): Array<{ label: string; clause: ClauseSpan }> {
  const found = new Map<string, { label: string; clause: ClauseSpan }>();
  for (const clause of clauses) {
    for (const mod of COMPLEX_SCOPE_MODULES) {
      if (!found.has(mod.key) && mod.regex.test(clause.text)) {
        found.set(mod.key, { label: mod.label, clause });
      }
    }
  }
  return Array.from(found.values());
}

function isLowBudgetEntity(entity: ExtractedEntity): boolean {
  if (entity.type !== 'currency' || typeof entity.value !== 'number') return false;
  if (entity.unit === 'INR') return entity.value <= 25000;
  return entity.value <= 1500;
}

function durationInDays(entity: ExtractedEntity): number | null {
  if (entity.type !== 'duration' || typeof entity.value !== 'number') return null;
  const unit = (entity.unit ?? '').toLowerCase();
  if (unit.startsWith('hour')) return entity.value / 24;
  if (unit.startsWith('day')) return entity.value;
  if (unit.startsWith('week')) return entity.value * 7;
  if (unit.startsWith('month')) return entity.value * 30;
  if (unit.startsWith('year')) return entity.value * 365;
  return null;
}

function parseEnumeratedPageList(
  clauses: readonly ClauseSpan[],
): { count: number; clause: ClauseSpan; items: string[] } | null {
  for (const clause of clauses) {
    const match =
      /\b(?:separate\s+pages?\s+for|pages?\s+(?:for|include|including)|pages?:)\s+([^.!?\n]+)/i.exec(
        clause.text,
      );
    if (!match?.[1]) continue;

    const rawItems = match[1]
      .split(/,|\band\b/gi)
      .map((s) => s.trim())
      .filter((s) => s.length > 1 && !/^(?:etc\.?|more)$/i.test(s));

    const uniqueItems = Array.from(new Set(rawItems.map((s) => s.toLowerCase())));
    if (uniqueItems.length >= 2) {
      return { count: uniqueItems.length, clause, items: rawItems };
    }
  }
  return null;
}

function isAssetOrMilestoneClause(clauseText: string): boolean {
  return /\b(?:client|team|we(?:'ll|’ll)?)\s+(?:will\s+)?(?:provide|provides|supply|supplies)\b|\b(?:copy|assets?|wireframes?|feedback)\s+by\b/i.test(
    clauseText,
  );
}

/**
 * Deterministically detects internal contradictions across clauses and extracted entities
 * within a single client request. Every finding carries two verified verbatim quotes.
 */
export function detectIntraRequestContradictions(
  originalText: string,
  entities: readonly ExtractedEntity[],
): ContradictionFinding[] {
  if (!originalText.trim()) return [];

  const clauses = splitClausesWithOffsets(originalText);
  if (clauses.length === 0) return [];

  const findings: ContradictionFinding[] = [];
  let seq = 1;
  const nextId = () => `CONF-${String(seq++).padStart(3, '0')}`;

  // 1. Direct / Technical: Completely offline vs Real-time cloud sync (Example A)
  const offlineVsSync = resolveConflictQuotes(
    clauses,
    /\b(?:work(?:s|ing)?\s+(?:completely\s+|fully\s+|strictly\s+|100%\s+)?offline|offline[-\s]only|no\s+internet(?:\s+(?:connection|access))?\s+(?:required|needed)|without\s+(?:any\s+)?internet(?:\s+connection)?)\b/i,
    /\b(?:synchronize\s+with\s+the\s+cloud\s+in\s+real[-\s]?time|real[-\s]?time\s+(?:cloud\s+)?sync(?:hronization)?|sync(?:hronize)?\s+(?:in\s+)?real[-\s]?time|always[-\s]online|live\s+cloud\s+sync)\b/i,
  );
  if (offlineVsSync) {
    const f = makeVerifiedFinding(originalText, {
      id: nextId(),
      category: 'direct_contradiction',
      severity: 'critical',
      firstStatement: 'Application must operate offline without network dependency.',
      secondStatement: 'Data must synchronize continuously with the cloud in real time.',
      firstQuote: offlineVsSync.quoteA,
      secondQuote: offlineVsSync.quoteB,
      explanation:
        'Operating completely offline prevents continuous real-time cloud synchronization without an explicit offline-queue and conflict-resolution model.',
      recommendedQuestion:
        'Should the application work offline with deferred sync when reconnected, or is an active connection required for real-time updates?',
      origin: 'rules',
    });
    if (f) findings.push(f);
  }

  // 2. Mutually exclusive: No user registration / anonymous vs Mandatory individual accounts (Example B)
  const regPair = resolveConflictQuotes(
    clauses,
    /\b(?:must\s+not\s+require\s+(?:user\s+)?(?:registration|login|sign[-\s]?up|accounts?)|no\s+(?:user\s+)?(?:registration|login|accounts?|authentication)\s+(?:allowed|required|needed)|without\s+(?:user\s+)?(?:registration|login)|completely\s+anonymous)\b/i,
    /\b(?:every\s+user\s+must\s+have\s+an?\s+(?:individual\s+)?(?:authenticated\s+)?account|mandatory\s+(?:user\s+)?(?:login|authentication|registration)|all\s+users?\s+must\s+(?:log\s*in|register|authenticate))\b/i,
  );
  if (regPair) {
    // Do not flag benign optional guest flows if the no-reg clause explicitly scopes to guest preview
    const isGuestScoped = /\b(?:guest|preview|browsing)\b/i.test(regPair.clauseA.text);
    if (!isGuestScoped) {
      const f = makeVerifiedFinding(originalText, {
        id: nextId(),
        category: 'mutually_exclusive',
        severity: 'critical',
        firstStatement: 'Users must not be required to register or log in.',
        secondStatement: 'Every user must have an individual authenticated account.',
        firstQuote: regPair.quoteA,
        secondQuote: regPair.quoteB,
        explanation:
          'Mandatory individual authenticated accounts are mutually exclusive with a blanket rule disallowing user registration.',
        recommendedQuestion:
          'Are accounts mandatory for all users, or should anonymous/guest access be supported alongside optional user accounts?',
        origin: 'rules',
      });
      if (f) findings.push(f);
    }
  }

  // 3. Technical constraint conflicts (Static/no-backend vs DB/custom backend; platform exclusivity; strict on-prem vs cloud)
  const backendPair = resolveConflictQuotes(
    clauses,
    /\b(?:static\s+(?:html\s+)?(?:site|website)\s+only|zero\s+backend|no\s+backend|no\s+database|no\s+server)\b/i,
    /\b(?:postgresql|mysql|mongodb|firebase|supabase|django|fastapi|node\.js\s+(?:api|backend)|custom\s+crm|real[-\s]?time\s+database)\b/i,
  );
  if (backendPair) {
    const f = makeVerifiedFinding(originalText, {
      id: nextId(),
      category: 'technical_conflict',
      severity: 'high',
      firstStatement: 'Static or backend-free architecture requested.',
      secondStatement: 'Server-side or database technology requested.',
      firstQuote: backendPair.quoteA,
      secondQuote: backendPair.quoteB,
      explanation:
        'A static or backend-free constraint conflicts with stateful database or backend service requirements.',
      recommendedQuestion:
        'Should backend/database functionality be hosted via serverless/BaaS endpoints, or should dynamic features be removed?',
      origin: 'rules',
    });
    if (f) findings.push(f);
  }

  const platformPair = resolveConflictQuotes(
    clauses,
    /\b(?:web[-\s]?only|browser[-\s]?only|no\s+mobile\s+app|exclusively\s+(?:a\s+)?web)\b/i,
    /\b(?:native\s+(?:ios|android)(?:\s+and\s+(?:ios|android))?\s+apps?|ios\s+and\s+android\s+(?:mobile\s+)?apps?)\b/i,
  );
  if (platformPair) {
    const f = makeVerifiedFinding(originalText, {
      id: nextId(),
      category: 'technical_conflict',
      severity: 'high',
      firstStatement: 'Target delivery restricted to web-only.',
      secondStatement: 'Native mobile applications requested.',
      firstQuote: platformPair.quoteA,
      secondQuote: platformPair.quoteB,
      explanation:
        'A web-only delivery constraint conflicts with building dedicated native iOS or Android applications.',
      recommendedQuestion:
        'Is initial delivery strictly a responsive web app, or are native mobile apps required in scope?',
      origin: 'rules',
    });
    if (f) findings.push(f);
  }

  // 4. Conditional / context-dependent conflict (no data storage vs store customer data under action)
  const conditionalPair = resolveConflictQuotes(
    clauses,
    /\b(?:never\s+store\s+(?:any\s+)?(?:user|customer|personal)\s+data|no\s+(?:user|customer|personal)\s+data\s+(?:may\s+be\s+)?(?:stored|collected|retained)|store\s+zero\s+(?:user|customer)\s+data)\b/i,
    /\b(?:if|when|whenever|after)\b[^.!\n]*\b(?:save|store|retain|record)\s+(?:every\s+|all\s+)?(?:customer|user|order|payment)\b/i,
  );
  if (conditionalPair) {
    const f = makeVerifiedFinding(originalText, {
      id: nextId(),
      category: 'conditional_conflict',
      severity: 'high',
      firstStatement: 'Blanket prohibition on storing customer/user data.',
      secondStatement: 'Conditional rule requires storing customer/user records.',
      firstQuote: conditionalPair.quoteA,
      secondQuote: conditionalPair.quoteB,
      explanation:
        'A blanket zero-storage policy conflicts with conditional workflows that save user or customer records.',
      recommendedQuestion:
        'Which data elements are exempt from the no-storage rule (e.g., transactional order records vs personal profiles)?',
      origin: 'rules',
    });
    if (f) findings.push(f);
  }

  // 5. Numeric / quantitative conflicts:
  // 5a. Explicit page count vs enumerated page list exceeding that count (Example C)
  const pageEntities = entities.filter(
    (e) => e.type === 'quantity' && e.subtype === 'pages' && typeof e.value === 'number',
  );
  const totalPageEntities = pageEntities.filter(
    (e) => !/\bproduct\s+pages?\b/i.test(e.sourceQuote),
  );
  const enumPages = parseEnumeratedPageList(clauses);
  if (enumPages && totalPageEntities.length > 0) {
    const statedMax = Math.max(...totalPageEntities.map((e) => Number(e.value)));
    const matchingPageEntity = totalPageEntities.find((e) => Number(e.value) === statedMax);
    const pageClause =
      clauses.find(
        (c) =>
          matchingPageEntity &&
          c.start <= matchingPageEntity.startIndex &&
          c.end >= matchingPageEntity.endIndex,
      ) ?? matchingPageEntity;

    if (
      enumPages.count > statedMax &&
      matchingPageEntity &&
      pageClause &&
      enumPages.clause.start !==
        clauses.find(
          (c) => c.start <= matchingPageEntity.startIndex && c.end >= matchingPageEntity.endIndex,
        )?.start
    ) {
      const f = makeVerifiedFinding(originalText, {
        id: nextId(),
        category: 'numeric_conflict',
        severity: 'high',
        firstStatement: `Total page count capped at ${statedMax} pages.`,
        secondStatement: `Named page list enumerates ${enumPages.count} distinct pages (${enumPages.items.join(', ')}).`,
        firstQuote: matchingPageEntity.sourceQuote,
        secondQuote: enumPages.clause.text,
        explanation: `The request specifies ${statedMax} pages while separately listing ${enumPages.count} distinct pages.`,
        recommendedQuestion: `Should total scope expand to ${enumPages.count} pages, or should some named sections be combined to fit ${statedMax} pages?`,
        origin: 'rules',
      });
      if (f) findings.push(f);
    }
  }

  // 5b. Two conflicting total page counts (e.g., ts-29: "5-page" ... "Actually, make it 8 pages")
  if (totalPageEntities.length >= 2) {
    const first = totalPageEntities[0]!;
    const differing = totalPageEntities.find((e) => Number(e.value) !== Number(first.value));
    if (differing) {
      const f = makeVerifiedFinding(originalText, {
        id: nextId(),
        category: 'numeric_conflict',
        severity: 'high',
        firstStatement: `States total page count as ${first.value}.`,
        secondStatement: `States conflicting page count as ${differing.value}.`,
        firstQuote: first.sourceQuote,
        secondQuote: differing.sourceQuote,
        explanation: `Two different page counts (${first.value} vs ${differing.value}) appear in the same request without clarifying which supersedes the other.`,
        recommendedQuestion: `Please confirm the final target page count (${first.value} or ${differing.value}).`,
        origin: 'rules',
      });
      if (f) findings.push(f);
    }
  }

  // 5c. Two conflicting budgets in the same request (e.g., ts-29: "$4,000" ... "$7,000")
  const explicitCurrencies = entities.filter((e) => e.type === 'currency');
  if (explicitCurrencies.length >= 2) {
    const first = explicitCurrencies[0]!;
    const differing = explicitCurrencies.find(
      (e) => e.unit === first.unit && Number(e.value) !== Number(first.value),
    );
    if (differing) {
      const f = makeVerifiedFinding(originalText, {
        id: nextId(),
        category: 'numeric_conflict',
        severity: 'high',
        firstStatement: `States budget figure ${first.sourceQuote}.`,
        secondStatement: `States different budget figure ${differing.sourceQuote}.`,
        firstQuote: first.sourceQuote,
        secondQuote: differing.sourceQuote,
        explanation: `Multiple conflicting budget figures (${first.sourceQuote} vs ${differing.sourceQuote}) appear in the request.`,
        recommendedQuestion: `Which figure (${first.sourceQuote} or ${differing.sourceQuote}) is the authoritative approved budget?`,
        origin: 'rules',
      });
      if (f) findings.push(f);
    }
  }

  // 6. Timeline inconsistencies:
  // 6a. Very short timeline (<= 5 days) vs complex multi-module scope (Example D)
  const complexModules = detectComplexModules(clauses);
  const shortDuration = entities.find((e) => {
    const days = durationInDays(e);
    return days !== null && days > 0 && days <= 5;
  });
  if (shortDuration && complexModules.length >= 3) {
    const shortClause = clauses.find(
      (c) => c.start <= shortDuration.startIndex && c.end >= shortDuration.endIndex,
    );
    const scopeClause =
      complexModules.find((m) => m.clause.start !== shortClause?.start)?.clause ??
      complexModules[0]?.clause;

    if (scopeClause) {
      const days = durationInDays(shortDuration) ?? 5;
      const moduleNames = complexModules.map((m) => m.label).join(', ');
      const f = makeVerifiedFinding(originalText, {
        id: nextId(),
        category: 'timeline_inconsistency',
        severity: days <= 3 ? 'critical' : 'high',
        firstStatement: `Entire delivery constrained to ${shortDuration.sourceQuote}.`,
        secondStatement: `Complex multi-system scope requested (${moduleNames}).`,
        firstQuote: shortClause?.text ?? shortDuration.sourceQuote,
        secondQuote: scopeClause.text,
        explanation: `Delivering ${complexModules.length} major capabilities (${moduleNames}) within ${shortDuration.sourceQuote} creates an unrealistic delivery schedule without phased milestones.`,
        recommendedQuestion:
          'Is the stated timeframe only for an initial prototype/MVP, or can the release be phased across multiple milestones?',
        origin: 'rules',
      });
      if (f) findings.push(f);
    }
  }

  // 6b. Conflicting explicit launch dates (excluding asset handoff dates)
  const launchDates = entities.filter((e) => {
    if (e.type !== 'date' || e.interpretationStatus !== 'explicit') return false;
    const owningClause = clauses.find((c) => c.start <= e.startIndex && c.end >= e.endIndex);
    return owningClause ? !isAssetOrMilestoneClause(owningClause.text) : true;
  });
  if (launchDates.length >= 2) {
    const first = launchDates[0]!;
    const differing = launchDates.find(
      (d) => d.sourceQuote.toLowerCase() !== first.sourceQuote.toLowerCase(),
    );
    if (differing) {
      const f = makeVerifiedFinding(originalText, {
        id: nextId(),
        category: 'timeline_inconsistency',
        severity: 'high',
        firstStatement: `Target deadline stated as ${first.sourceQuote}.`,
        secondStatement: `Conflicting target date stated as ${differing.sourceQuote}.`,
        firstQuote: first.sourceQuote,
        secondQuote: differing.sourceQuote,
        explanation: `Two distinct launch or delivery dates (${first.sourceQuote} and ${differing.sourceQuote}) are stated without clarifying phased milestones.`,
        recommendedQuestion: `Which date (${first.sourceQuote} or ${differing.sourceQuote}) is the primary launch deadline vs an interim milestone?`,
        origin: 'rules',
      });
      if (f) findings.push(f);
    }
  }

  // 7. Budget and scope tension -> ALWAYS classified as Potential Risk, not logical contradiction
  const lowBudgetEntity = explicitCurrencies.find(isLowBudgetEntity);
  const lowBudgetClause = findMatchingClause(
    clauses,
    /\b(?:minimal\s+budget|very\s+tight\s+budget|shoestring\s+budget|micro\s+budget)\b/i,
  );
  const budgetQuote = lowBudgetEntity?.sourceQuote ?? lowBudgetClause?.text;
  if (budgetQuote && complexModules.length >= 3) {
    const budgetClause =
      lowBudgetEntity !== undefined
        ? clauses.find(
            (c) => c.start <= lowBudgetEntity.startIndex && c.end >= lowBudgetEntity.endIndex,
          )
        : lowBudgetClause;
    const scopeClause =
      complexModules.find((m) => m.clause.start !== budgetClause?.start)?.clause ??
      complexModules[0]?.clause;

    if (scopeClause) {
      const moduleNames = complexModules.map((m) => m.label).join(', ');
      const f = makeVerifiedFinding(originalText, {
        id: nextId(),
        category: 'budget_scope_tension',
        isPotentialRisk: true,
        severity: 'medium',
        firstStatement: `Constrained budget indicator: ${budgetQuote}.`,
        secondStatement: `Broad feature set requested (${moduleNames}).`,
        firstQuote: budgetClause?.text ?? budgetQuote,
        secondQuote: scopeClause.text,
        explanation: `Potential scope-vs-budget risk (not a logical contradiction): delivering ${complexModules.length} complex modules (${moduleNames}) under "${budgetQuote}" may require phasing or scope prioritization.`,
        recommendedQuestion:
          'Which features are mandatory for Phase 1 within the stated budget, and which can wait for Phase 2?',
        origin: 'rules',
      });
      if (f) findings.push(f);
    }
  }

  return deduplicateConflicts(findings);
}

/**
 * Verifies AI-proposed semantic conflicts against originalText.
 * Both conflicting quotes must verify deterministically; unverified proposals are rejected.
 */
export function verifyAIContradictionProposals(
  originalText: string,
  proposals: readonly AIConflictProposal[],
  startingIndex = 1,
): AIConflictVerificationResult {
  const verified: ContradictionFinding[] = [];
  let rejectedCount = 0;
  let seq = startingIndex;

  for (const prop of proposals) {
    const firstCheck = verifyQuote(originalText, prop.firstQuote);
    const secondCheck = verifyQuote(originalText, prop.secondQuote);

    if (
      !firstCheck.valid ||
      !firstCheck.matchedQuote ||
      firstCheck.startIndex === null ||
      firstCheck.endIndex === null ||
      !secondCheck.valid ||
      !secondCheck.matchedQuote ||
      secondCheck.startIndex === null ||
      secondCheck.endIndex === null
    ) {
      rejectedCount++;
      continue;
    }

    // Do not accept degenerate self-contradictions with identical quote spans unless spans differ
    if (
      firstCheck.startIndex === secondCheck.startIndex &&
      firstCheck.endIndex === secondCheck.endIndex
    ) {
      rejectedCount++;
      continue;
    }

    verified.push({
      id: `CONF-${String(seq++).padStart(3, '0')}`,
      category: prop.category,
      isPotentialRisk: prop.category === 'budget_scope_tension' ? true : undefined,
      severity: prop.category === 'budget_scope_tension' ? 'medium' : prop.severity,
      firstStatement: prop.firstStatement,
      secondStatement: prop.secondStatement,
      firstQuote: firstCheck.matchedQuote,
      secondQuote: secondCheck.matchedQuote,
      firstSpan: { start: firstCheck.startIndex, end: firstCheck.endIndex },
      secondSpan: { start: secondCheck.startIndex, end: secondCheck.endIndex },
      explanation: prop.explanation,
      recommendedQuestion: prop.recommendedQuestion,
      origin: 'ai',
      verificationStatus: 'verified',
      resolutionStatus: 'unresolved',
      decisionHistory: [],
    });
  }

  return { verified, rejectedCount };
}

function conflictSignature(c: ContradictionFinding): string {
  const pair = [c.firstQuote.trim().toLowerCase(), c.secondQuote.trim().toLowerCase()].sort();
  return `${c.category}::${pair[0]}::${pair[1]}`;
}

/**
 * Merges deterministic and verified AI conflicts without duplicating identical quote pairs,
 * assigning deterministic sequential CONF-XXX IDs.
 */
export function deduplicateConflicts(
  conflicts: readonly ContradictionFinding[],
): ContradictionFinding[] {
  const unique = new Map<string, ContradictionFinding>();

  for (const conflict of conflicts) {
    const key = conflictSignature(conflict);
    if (!unique.has(key)) {
      unique.set(key, conflict);
    }
  }

  return Array.from(unique.values()).map((entry, idx) => ({
    ...entry,
    id: `CONF-${String(idx + 1).padStart(3, '0')}`,
  }));
}
