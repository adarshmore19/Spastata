import { buildBriefFromAnalysis } from '@/lib/briefBuilder';
import { verifyQuoteInText } from '@/lib/quoteUtils';
import { AnalysisResultSchema } from '@/lib/schemas';
import type {
  AnalysisResult,
  ClientQuestion,
  MissingDecision,
  ProjectType,
  QuestionPriority,
  Requirement,
} from '@/lib/types';

export interface MockScenario {
  id: string;
  title: string;
  projectType: ProjectType;
  text: string;
}

export const SAMPLE_SCENARIOS: readonly MockScenario[] = [
  {
    id: 'vague-website',
    title: 'Vague website',
    projectType: 'website',
    text: 'We need a modern, simple website for our bakery quickly. Nothing too fancy, just clean and user-friendly so customers can find us.',
  },
  {
    id: 'app-development',
    title: 'App development',
    projectType: 'app',
    text: 'Build an internal booking app for 12 clinic staff. Needs login and calendar sync, ideally fast and intuitive. Target launch is Q3.',
  },
  {
    id: 'design-project',
    title: 'Design project',
    projectType: 'design',
    text: 'Looking for a fresh brand identity and Figma UI kit for our fintech product. Should feel trustworthy and premium. Need 3 homepage concepts.',
  },
  {
    id: 'content-creation',
    title: 'Content creation',
    projectType: 'content',
    text: 'We want engaging blog posts and landing page copy for our SaaS launch next month. Tone should be crisp and friendly. 6 articles total.',
  },
  {
    id: 'explicit-deliverables',
    title: 'Explicit dates & scope',
    projectType: 'website',
    text: 'Rebuild our 8-page marketing site in Webflow by June 30, 2026. Deliverables: homepage, 5 product pages, pricing page, and contact form. Budget cap is $6,500. Client provides all copy and brand assets by May 15, 2026.',
  },
];

interface VaguePattern {
  regex: RegExp;
  label: string;
  explanation: string;
  clarification: string;
  priority: QuestionPriority;
}

const VAGUE_PATTERNS: readonly VaguePattern[] = [
  {
    regex: /\bmodern\b/i,
    label: 'Visual style described as "modern"',
    explanation: '"Modern" is subjective and can mean minimal, bold, interactive, or editorial.',
    clarification: 'Share 2–3 reference sites you like and what specific elements work well.',
    priority: 'medium',
  },
  {
    regex: /\b(simple|clean|nothing too fancy)\b/i,
    label: 'Complexity described as simple/minimal',
    explanation:
      'Does not define which pages, states, or interactive features are included or excluded.',
    clarification: 'Confirm the exact list of required pages or core user flows.',
    priority: 'high',
  },
  {
    regex: /\b(quickly|asap|next month|q[1-4])\b/i,
    label: 'Unbounded or relative timeline',
    explanation: 'Relative timing does not establish a firm launch date or review milestones.',
    clarification: 'Confirm the target launch date and when feedback will be turned around.',
    priority: 'high',
  },
  {
    regex: /\b(user-friendly|intuitive|fast|engaging|trustworthy|premium|fresh|crisp|friendly)\b/i,
    label: 'Subjective quality or tone expectation',
    explanation:
      'Quality adjectives lack measurable acceptance criteria or brand reference points.',
    clarification: 'Provide examples, brand guidelines, or measurable performance targets.',
    priority: 'medium',
  },
];

interface ConfirmedPattern {
  regex: RegExp;
  category: string;
  buildLabel: (match: string) => string;
  explanation: string;
}

const CONFIRMED_PATTERNS: readonly ConfirmedPattern[] = [
  {
    regex:
      /\b\d+(?:-page|\s+pages?|\s+articles?|\s+homepage concepts?|\s+product pages?|\s+clinic staff)\b/i,
    category: 'deliverable',
    buildLabel: (match) => `Explicit quantity specified: ${match}`,
    explanation: 'Concrete numerical scope stated directly in the request.',
  },
  {
    regex:
      /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}\b/i,
    category: 'timeline',
    buildLabel: (match) => `Explicit target date: ${match}`,
    explanation: 'Specific calendar date provided by the client.',
  },
  {
    regex: /\$[\d,]+(?:\.\d{2})?/,
    category: 'constraint',
    buildLabel: (match) => `Budget limit stated: ${match}`,
    explanation: 'Explicit financial constraint stated in the request.',
  },
  {
    regex:
      /\b(Webflow|Figma UI kit|contact form|pricing page|homepage|calendar sync|login|landing page copy|blog posts|brand identity)\b/i,
    category: 'deliverable',
    buildLabel: (match) => `Requested deliverable/feature: ${match}`,
    explanation: 'Concrete deliverable or capability named explicitly.',
  },
  {
    regex: /\bClient provides[^.!?]+/i,
    category: 'responsibility',
    buildLabel: (match) => match.trim(),
    explanation: 'Explicitly assigns asset/copy supply responsibility to the client.',
  },
];

interface ChecklistTemplate {
  id: string;
  category: string;
  label: string;
  explanation: string;
  priority: QuestionPriority;
  question: string;
  satisfiedBy: RegExp;
}

const CHECKLIST_BY_TYPE: Record<ProjectType, readonly ChecklistTemplate[]> = {
  website: [
    {
      id: 'web-pages',
      category: 'deliverable',
      label: 'Exact page list and sitemap',
      explanation: 'Page count and individual templates drive design and build effort.',
      priority: 'high',
      question: 'Which specific pages need to be included in the initial launch?',
      satisfiedBy: /\b(\d+(?:-page|\s+pages?)|homepage|pricing page|product pages)\b/i,
    },
    {
      id: 'web-content',
      category: 'responsibility',
      label: 'Copy and media asset ownership',
      explanation: 'Unclear whether the client supplies final copy/photos or needs copywriting.',
      priority: 'high',
      question: 'Who will provide the final written copy, photography, and brand assets?',
      satisfiedBy: /\b(client provides|we will provide|copy provided|brand assets)\b/i,
    },
    {
      id: 'web-deadline',
      category: 'timeline',
      label: 'Confirmed launch date',
      explanation:
        'Without a target date, sprint scheduling and milestone dates cannot be committed.',
      priority: 'high',
      question: 'What is your target launch date, and are there external events tied to it?',
      satisfiedBy:
        /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}\b/i,
    },
    {
      id: 'web-done',
      category: 'deliverable',
      label: 'Hosting, domain, and definition of done',
      explanation:
        'Deployment target, analytics, and post-launch handoff expectations are not settled.',
      priority: 'medium',
      question: 'Where will the site be hosted, and what checks must pass before launch?',
      satisfiedBy: /\b(Webflow|Vercel|Netlify|WordPress|Shopify|hosted on)\b/i,
    },
  ],
  app: [
    {
      id: 'app-roles',
      category: 'scope',
      label: 'User roles and permissions',
      explanation: 'Access levels (admin vs. staff) directly shape authentication and UI flows.',
      priority: 'high',
      question: 'What distinct user roles exist, and what permissions should each role have?',
      satisfiedBy: /\b(admin|roles?|permissions?)\b/i,
    },
    {
      id: 'app-integrations',
      category: 'constraint',
      label: 'Specific integration providers',
      explanation: 'Calendar or auth integrations depend on which third-party provider is used.',
      priority: 'high',
      question: 'Which specific calendar and identity providers must the app integrate with?',
      satisfiedBy: /\b(Google Calendar|Outlook|Auth0|Okta|OAuth)\b/i,
    },
    {
      id: 'app-deadline',
      category: 'timeline',
      label: 'Exact target release date',
      explanation: 'Quarter-level estimates leave up to a 12-week scheduling ambiguity.',
      priority: 'medium',
      question: 'Is there a specific target release date within the quarter for pilot testing?',
      satisfiedBy:
        /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}\b/i,
    },
  ],
  design: [
    {
      id: 'design-guidelines',
      category: 'constraint',
      label: 'Existing brand assets and constraints',
      explanation:
        'Starting from scratch vs. refreshing an existing brand changes scope significantly.',
      priority: 'high',
      question: 'Do you have an existing logo, color palette, or typography that must be retained?',
      satisfiedBy: /\b(brand guidelines|style guide|existing logo)\b/i,
    },
    {
      id: 'design-handoff',
      category: 'deliverable',
      label: 'Final handoff format and responsive breakpoints',
      explanation:
        'Confirming desktop/mobile states and component documentation avoids handoff friction.',
      priority: 'medium',
      question: 'Which screen breakpoints and Figma handoff artifacts do your engineers expect?',
      satisfiedBy: /\b(mobile and desktop|breakpoints|design tokens)\b/i,
    },
  ],
  content: [
    {
      id: 'content-length',
      category: 'deliverable',
      label: 'Target word count and SEO keywords',
      explanation: 'Effort differs greatly between 500-word posts and 2,500-word pillar guides.',
      priority: 'high',
      question: 'What target word count, SEO keywords, and target audience apply to each piece?',
      satisfiedBy: /\b\d+\s+words?\b/i,
    },
    {
      id: 'content-revisions',
      category: 'constraint',
      label: 'Reviewers and revision rounds',
      explanation: 'Undefined approval cycles frequently delay content publishing.',
      priority: 'medium',
      question: 'Who is the final approver, and how many revision rounds should be included?',
      satisfiedBy: /\b\d+\s+revisions?\b/i,
    },
  ],
  other: [
    {
      id: 'other-deliverables',
      category: 'deliverable',
      label: 'Concrete deliverables and acceptance criteria',
      explanation: 'No specific output format or sign-off condition is established.',
      priority: 'high',
      question: 'What exact deliverables and sign-off criteria define completion for this project?',
      satisfiedBy: /\bdeliverables?:/i,
    },
    {
      id: 'other-timeline',
      category: 'timeline',
      label: 'Target deadline and budget range',
      explanation: 'Schedule and budget constraints shape feasible approaches.',
      priority: 'high',
      question: 'What is your target completion date and working budget range?',
      satisfiedBy: /\$[\d,]+/,
    },
  ],
};

function makeQuoteRequirement(
  id: string,
  originalText: string,
  params: Omit<Requirement, 'id' | 'verificationStatus'>,
): Requirement {
  const verified = verifyQuoteInText(originalText, params.sourceQuote);
  return {
    id,
    ...params,
    verificationStatus: verified ? 'verified' : 'unverified',
  };
}

function extractRegexMatches(text: string, regex: RegExp): string[] {
  const globalFlags = regex.flags.includes('g') ? regex.flags : `${regex.flags}g`;
  const matcher = new RegExp(regex.source, globalFlags);
  const found: string[] = [];
  let result = matcher.exec(text);
  while (result !== null) {
    if (result[0]) {
      found.push(result[0]);
    }
    result = matcher.exec(text);
  }
  return found;
}

/**
 * Deterministic client-side mock analyzer for Phase 1.
 * Strictly obeys the shared Zod schema and never fabricates source quotes or verification flags.
 */
export async function analyzeRequestMock(
  text: string,
  projectType: ProjectType,
): Promise<AnalysisResult> {
  // Brief simulated latency so loading skeletons and accessibility status announcements can be observed.
  await new Promise((resolve) => setTimeout(resolve, 350));

  const trimmed = text.trim();
  const requirements: Requirement[] = [];
  const seenQuotes = new Set<string>();
  let seq = 1;

  for (const pattern of CONFIRMED_PATTERNS) {
    const matches = extractRegexMatches(trimmed, pattern.regex);
    for (const match of matches) {
      const quoteKey = `confirmed:${match}`;
      if (seenQuotes.has(quoteKey)) continue;
      seenQuotes.add(quoteKey);

      requirements.push(
        makeQuoteRequirement(`req-${seq++}`, trimmed, {
          category: pattern.category,
          classification: 'Confirmed',
          label: pattern.buildLabel(match),
          sourceQuote: match,
          explanation: pattern.explanation,
        }),
      );
    }
  }

  for (const pattern of VAGUE_PATTERNS) {
    const matches = extractRegexMatches(trimmed, pattern.regex);
    for (const match of matches) {
      const quoteKey = `unclear:${match.toLowerCase()}`;
      if (seenQuotes.has(quoteKey)) continue;
      seenQuotes.add(quoteKey);

      requirements.push(
        makeQuoteRequirement(`req-${seq++}`, trimmed, {
          category: 'clarity',
          classification: 'Unclear',
          label: pattern.label,
          sourceQuote: match,
          explanation: pattern.explanation,
          suggestedClarification: pattern.clarification,
        }),
      );
    }
  }

  const missingDecisions: MissingDecision[] = [];
  const questions: ClientQuestion[] = [];
  const checklist = CHECKLIST_BY_TYPE[projectType];
  let qSeq = 1;

  for (const item of checklist) {
    if (item.satisfiedBy.test(trimmed)) continue;

    const missingId = `miss-${item.id}`;
    missingDecisions.push({
      id: missingId,
      category: item.category,
      classification: 'Missing',
      label: item.label,
      sourceQuote: null,
      explanation: item.explanation,
      priority: item.priority,
    });

    questions.push({
      id: `q-${qSeq++}`,
      question: item.question,
      priority: item.priority,
      explanation: item.explanation,
      relatedItemId: missingId,
    });
  }

  for (const req of requirements) {
    if (req.classification === 'Unclear' && req.suggestedClarification) {
      questions.push({
        id: `q-${qSeq++}`,
        question: `${req.suggestedClarification} (Regarding "${req.sourceQuote ?? req.label}")`,
        priority: 'medium',
        explanation: req.explanation,
        relatedItemId: req.id,
      });
    }
  }

  const brief = buildBriefFromAnalysis(projectType, requirements, missingDecisions);

  const verifiedCount = requirements.filter((req) => req.verificationStatus === 'verified').length;
  const confirmedItems = requirements.filter((req) => req.classification === 'Confirmed');

  const result: AnalysisResult = {
    originalText: trimmed,
    projectType,
    mode: 'rules-only',
    reviewLevel: 'rules_only',
    requirements,
    missingDecisions,
    extractedEntities: [],
    questions,
    brief,
    verification: {
      totalChecked: requirements.length,
      verifiedCount,
      demotedCount: 0,
      discardedCount: 0,
      allConfirmedVerified: confirmedItems.every((req) => req.verificationStatus === 'verified'),
    },
    warnings: [
      'Mock analysis mode (Phase 1): simulated extraction using verbatim substring verification.',
    ],
    analyzedAt: new Date().toISOString(),
  };

  return AnalysisResultSchema.parse(result);
}
