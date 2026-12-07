import type { SourceOccurrence } from '../src/lib/types';

export type VagueTermCategory =
  'design' | 'performance' | 'timeline' | 'functionality' | 'quality' | 'scope';

export type MatchStrategy = 'word' | 'phrase';

export interface VagueTermEntry {
  term: string;
  category: VagueTermCategory;
  explanation: string;
  suggestedClarification: string;
  matchStrategy: MatchStrategy;
  variants?: readonly string[];
  /** Return false when the local context indicates a concrete/non-vague usage (e.g., "clean up"). */
  contextGuard?: (fullText: string, start: number, end: number) => boolean;
}

export interface VagueTermMatch {
  term: string;
  category: VagueTermCategory;
  explanation: string;
  suggestedClarification: string;
  occurrences: SourceOccurrence[];
}

function afterWordMatches(fullText: string, end: number, pattern: RegExp): boolean {
  const after = fullText.slice(end, end + 24);
  return pattern.test(after);
}

function beforeWordMatches(fullText: string, start: number, pattern: RegExp): boolean {
  const before = fullText.slice(Math.max(0, start - 24), start);
  return pattern.test(before);
}

export const DEFAULT_VAGUE_TERMS: readonly VagueTermEntry[] = [
  // A. Design
  {
    term: 'modern',
    category: 'design',
    explanation: '"Modern" is subjective and can mean minimal, bold, interactive, or editorial.',
    suggestedClarification:
      'Share 2–3 visual reference links and explain what style fits your brand.',
    matchStrategy: 'word',
  },
  {
    term: 'clean',
    category: 'design',
    explanation:
      '"Clean" does not specify layout density, typography hierarchy, or component scope.',
    suggestedClarification:
      'Share examples of layouts you consider clean and list required sections.',
    matchStrategy: 'word',
    contextGuard: (fullText, start, end) =>
      !afterWordMatches(fullText, end, /^\s+(?:up|out|data|code|slate)\b/i) &&
      !beforeWordMatches(fullText, start, /\b(?:dry|house|spring)\s+$/i),
  },
  {
    term: 'attractive',
    category: 'design',
    explanation: '"Attractive" is subjective and gives no concrete aesthetic direction.',
    suggestedClarification:
      'Which visual styles, brand references, or color directions appeal to you?',
    matchStrategy: 'word',
  },
  {
    term: 'beautiful',
    category: 'design',
    explanation: '"Beautiful" is an aesthetic opinion without measurable design criteria.',
    suggestedClarification:
      'Provide 2–3 reference products or brand guidelines to anchor design taste.',
    matchStrategy: 'word',
  },
  {
    term: 'professional',
    category: 'design',
    explanation: '"Professional" varies widely by industry and audience expectations.',
    suggestedClarification:
      'Who is the target audience and what tone should the visual identity convey?',
    matchStrategy: 'word',
  },
  {
    term: 'minimalist',
    category: 'design',
    explanation:
      '"Minimalist" does not define which content, navigation, or features may be omitted.',
    suggestedClarification: 'Which elements are essential on screen versus intentionally left out?',
    matchStrategy: 'word',
    variants: ['minimalistic'],
  },
  {
    term: 'premium',
    category: 'design',
    explanation:
      '"Premium" does not define typography, motion, custom assets, or budget expectations.',
    suggestedClarification:
      'What makes a product feel premium to your customers, and are custom assets supplied?',
    matchStrategy: 'word',
  },
  {
    term: 'elegant',
    category: 'design',
    explanation: '"Elegant" is subjective and leaves visual and interaction standards open.',
    suggestedClarification:
      'Share visual benchmarks or existing brand materials that define this look.',
    matchStrategy: 'word',
  },

  // B. Performance
  {
    term: 'fast',
    category: 'performance',
    explanation:
      '"Fast" does not specify response-time targets, page-load budgets, or concurrency.',
    suggestedClarification:
      'What target load time, latency, or Core Web Vitals threshold is required?',
    matchStrategy: 'word',
    contextGuard: (fullText, start, end) =>
      !afterWordMatches(fullText, end, /^\s*(?:-| )?(?:food|forward|track|paced)\b/i) &&
      !beforeWordMatches(fullText, start, /\b(?:break)\s*$/i),
  },
  {
    term: 'lightweight',
    category: 'performance',
    explanation: '"Lightweight" lacks a concrete bundle-size, memory, or dependency constraint.',
    suggestedClarification:
      'Are there specific bundle-size limits, device constraints, or runtime targets?',
    matchStrategy: 'word',
  },
  {
    term: 'optimized',
    category: 'performance',
    explanation:
      '"Optimized" does not state what is being optimized (SEO, speed, cost, or conversion).',
    suggestedClarification:
      'Which metrics or bottlenecks need optimization and how will they be measured?',
    matchStrategy: 'word',
    variants: ['optimised'],
  },
  {
    term: 'scalable',
    category: 'performance',
    explanation: '"Scalable" does not specify expected users, request volume, or growth horizon.',
    suggestedClarification:
      'What peak concurrent users, data volume, or traffic growth should we size for?',
    matchStrategy: 'word',
  },
  {
    term: 'high-performance',
    category: 'performance',
    explanation: '"High-performance" lacks measurable throughput, latency, or benchmark targets.',
    suggestedClarification:
      'What response-time SLA or load benchmark defines acceptable performance?',
    matchStrategy: 'phrase',
    variants: ['high performance'],
  },

  // C. Timeline
  {
    term: 'ASAP',
    category: 'timeline',
    explanation: '"ASAP" does not establish a calendar deadline or review turnaround expectations.',
    suggestedClarification:
      'What is the earliest acceptable launch date and when can feedback be provided?',
    matchStrategy: 'word',
  },
  {
    term: 'quickly',
    category: 'timeline',
    explanation: '"Quickly" is relative and could mean days, weeks, or a phased launch.',
    suggestedClarification: 'What concrete target date or week count are you aiming for?',
    matchStrategy: 'word',
  },
  {
    term: 'soon',
    category: 'timeline',
    explanation: '"Soon" does not define a firm delivery date or milestone schedule.',
    suggestedClarification: 'Could you confirm a specific target launch date or milestone window?',
    matchStrategy: 'word',
  },
  {
    term: 'urgently',
    category: 'timeline',
    explanation:
      '"Urgently" signals priority without specifying a hard cutoff date or reduced scope.',
    suggestedClarification:
      'What hard deadline drives this urgency and what scope can ship in phase 1?',
    matchStrategy: 'word',
    variants: ['urgent'],
  },
  {
    term: 'as soon as possible',
    category: 'timeline',
    explanation: '"As soon as possible" leaves delivery dates and review turnaround undefined.',
    suggestedClarification:
      'What specific target date works best, and is phased delivery acceptable?',
    matchStrategy: 'phrase',
  },

  // D. Functionality
  {
    term: 'simple',
    category: 'functionality',
    explanation:
      '"Simple" does not define which workflows, states, or edge cases are out of scope.',
    suggestedClarification:
      'Which exact user actions must be supported in v1, and what can be excluded?',
    matchStrategy: 'word',
  },
  {
    term: 'user-friendly',
    category: 'functionality',
    explanation:
      '"User-friendly" does not specify user personas, accessibility level, or UX flows.',
    suggestedClarification:
      'Who are the primary users and are there specific usability or WCAG targets?',
    matchStrategy: 'phrase',
    variants: ['user friendly'],
  },
  {
    term: 'intuitive',
    category: 'functionality',
    explanation:
      '"Intuitive" depends on user familiarity and does not define concrete interaction flows.',
    suggestedClarification:
      'What tools do your users already use and what key task should take minimal steps?',
    matchStrategy: 'word',
  },
  {
    term: 'seamless',
    category: 'functionality',
    explanation: '"Seamless" hides integration, latency, error-handling, and sync requirements.',
    suggestedClarification:
      'Which systems must integrate and how should failures or offline states behave?',
    matchStrategy: 'word',
  },
  {
    term: 'easy to use',
    category: 'functionality',
    explanation:
      '"Easy to use" lacks concrete user roles, onboarding expectations, or workflow steps.',
    suggestedClarification:
      'Which user tasks are most frequent and what friction exists in your current process?',
    matchStrategy: 'phrase',
  },
  {
    term: 'feature-rich',
    category: 'functionality',
    explanation:
      '"Feature-rich" expands scope indefinitely without naming prioritized capabilities.',
    suggestedClarification:
      'Please list and prioritize the exact features required for initial release.',
    matchStrategy: 'phrase',
    variants: ['feature rich'],
  },

  // E. Quality
  {
    term: 'secure',
    category: 'quality',
    explanation:
      '"Secure" does not specify auth standards, compliance rules, or data protection controls.',
    suggestedClarification:
      'Which security or compliance standards apply (e.g. SSO, RBAC, SOC 2, GDPR)?',
    matchStrategy: 'word',
  },
  {
    term: 'robust',
    category: 'quality',
    explanation: '"Robust" lacks concrete reliability, test-coverage, or fault-tolerance criteria.',
    suggestedClarification: 'What uptime, error-recovery, or automated testing expectations apply?',
    matchStrategy: 'word',
  },
  {
    term: 'reliable',
    category: 'quality',
    explanation: '"Reliable" does not define uptime SLAs, monitoring, or backup requirements.',
    suggestedClarification: 'What availability target, alerting, and backup policy do you require?',
    matchStrategy: 'word',
  },
  {
    term: 'high quality',
    category: 'quality',
    explanation: '"High quality" does not specify review gates, browser support, or QA criteria.',
    suggestedClarification:
      'What QA, browser/device support, and sign-off checks define completion?',
    matchStrategy: 'phrase',
    variants: ['high-quality'],
  },
  {
    term: 'enterprise-grade',
    category: 'quality',
    explanation:
      '"Enterprise-grade" implies undefined compliance, SSO, audit-log, and SLA requirements.',
    suggestedClarification:
      'Which enterprise controls (SSO, audit logs, SLA, multi-tenancy) are actually needed?',
    matchStrategy: 'phrase',
    variants: ['enterprise grade'],
  },

  // F. Scope
  {
    term: 'complete solution',
    category: 'scope',
    explanation:
      '"Complete solution" does not bound deliverables, integrations, or ongoing maintenance.',
    suggestedClarification:
      'Which deliverables mark the boundary of this phase versus future work?',
    matchStrategy: 'phrase',
  },
  {
    term: 'full-featured',
    category: 'scope',
    explanation: '"Full-featured" leaves the feature list open-ended and risks scope creep.',
    suggestedClarification: 'Which features are must-haves for launch versus nice-to-haves?',
    matchStrategy: 'phrase',
    variants: ['full featured'],
  },
  {
    term: 'everything required',
    category: 'scope',
    explanation:
      '"Everything required" is open-ended and creates conflicting assumptions on handoff.',
    suggestedClarification:
      'Can we itemize every expected deliverable and asset responsibility explicitly?',
    matchStrategy: 'phrase',
  },
  {
    term: 'end-to-end',
    category: 'scope',
    explanation:
      '"End-to-end" does not specify where your team hands off versus what the builder owns.',
    suggestedClarification:
      'Which stages (strategy, design, copy, build, hosting, QA) are in scope?',
    matchStrategy: 'phrase',
    variants: ['end to end'],
  },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildEntryRegex(entry: VagueTermEntry): RegExp {
  const candidates = [entry.term, ...(entry.variants ?? [])]
    .map((phrase) => escapeRegex(phrase.trim()).replace(/\s+/g, '\\s+'))
    // Longer phrases first when building alternation
    .sort((a, b) => b.length - a.length);

  // Strict Unicode-aware word/token boundaries prevent "fast" from matching "FastAPI" or "fastly".
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${candidates.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
}

/**
 * Detects vague terms across the client request using phrase-aware, word-boundary matching
 * and contextual guards. Preserves all exact source occurrences while grouping by canonical term.
 */
export function detectVagueTerms(
  text: string,
  customTerms: readonly VagueTermEntry[] = [],
): VagueTermMatch[] {
  if (!text.trim()) {
    return [];
  }

  // Sort longer phrases first so multi-word matches ("as soon as possible") subsume sub-tokens ("soon").
  const dictionary = [...DEFAULT_VAGUE_TERMS, ...customTerms].sort(
    (a, b) => b.term.length - a.term.length,
  );
  const occupiedSpans: Array<{ start: number; end: number }> = [];
  const results: VagueTermMatch[] = [];

  for (const entry of dictionary) {
    const regex = buildEntryRegex(entry);
    const occurrences: SourceOccurrence[] = [];

    let match = regex.exec(text);
    while (match !== null) {
      const matchedText = match[0];
      const start = match.index;
      const end = start + matchedText.length;

      const isSubsumed = occupiedSpans.some((span) => start >= span.start && end <= span.end);
      const passesGuard = entry.contextGuard ? entry.contextGuard(text, start, end) : true;
      if (!isSubsumed && passesGuard) {
        occurrences.push({
          quote: matchedText,
          start,
          end,
        });
        occupiedSpans.push({ start, end });
      }
      match = regex.exec(text);
    }

    if (occurrences.length > 0) {
      results.push({
        term: entry.term,
        category: entry.category,
        explanation: entry.explanation,
        suggestedClarification: entry.suggestedClarification,
        occurrences,
      });
    }
  }

  return results.sort((a, b) => (a.occurrences[0]?.start ?? 0) - (b.occurrences[0]?.start ?? 0));
}

/** Compatibility alias export for Phase 0 references. */
export const VAGUE_TERMS = DEFAULT_VAGUE_TERMS;
