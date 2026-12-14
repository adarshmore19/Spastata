import type { ExtractedEntity, Requirement } from '../src/lib/types';

export interface ExtractorOptions {
  customTechnologies?: readonly string[];
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
};

const NUMBER_WORD_PATTERN = Object.keys(NUMBER_WORDS).join('|');

const MONTHS_PATTERN =
  '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)';

export const DEFAULT_TECHNOLOGIES: readonly string[] = [
  'Next.js',
  'Node.js',
  'Tailwind CSS',
  'PostgreSQL',
  'MongoDB',
  'TypeScript',
  'JavaScript',
  'WordPress',
  'Supabase',
  'Firebase',
  'GraphQL',
  'FastAPI',
  'Angular',
  'Django',
  'Shopify',
  'Webflow',
  'Python',
  'React',
  'Tailwind',
  'Docker',
  'Stripe',
  'Vercel',
  'MySQL',
  'Redis',
  'Figma',
  'Vue',
  'AWS',
];

function parseQuantityNumber(raw: string): number | null {
  const lower = raw.trim().toLowerCase();
  if (lower in NUMBER_WORDS) {
    return NUMBER_WORDS[lower] ?? null;
  }
  const numeric = Number(lower.replace(/,/g, ''));
  return Number.isFinite(numeric) ? numeric : null;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function overlapsExisting(
  spans: ReadonlyArray<{ start: number; end: number }>,
  start: number,
  end: number,
): boolean {
  return spans.some((span) => start < span.end && end > span.start);
}

function normalizeDurationUnit(rawUnit: string): string {
  const lower = rawUnit.toLowerCase();
  return lower.endsWith('s') ? lower : `${lower}s`;
}

function normalizeQuantitySubtype(rawUnit: string): string {
  const lower = rawUnit.toLowerCase();
  if (lower.startsWith('page')) return 'pages';
  if (lower.startsWith('role')) return 'roles';
  if (lower.startsWith('endpoint')) return 'endpoints';
  if (lower.startsWith('screen')) return 'screens';
  if (lower.startsWith('feature')) return 'features';
  if (lower.startsWith('user')) return 'users';
  return lower.endsWith('s') ? lower : `${lower}s`;
}

function hasExplicitDeadlineContext(text: string, start: number, end: number): boolean {
  const before = text.slice(Math.max(0, start - 45), start);
  const after = text.slice(end, Math.min(text.length, end + 28));
  const hasUncertainVerb = /\b(?:discussed|mentioned|around|maybe|tentatively)\b/i.test(before);
  const hasDeadlineCue =
    /\b(?:deadline|due|by|before|target|launch|deliver(?:y)?|complete(?:d)?|ship|until|milestone|kickoff|freeze)\b/i.test(
      `${before} ${after}`,
    );

  return hasDeadlineCue && !hasUncertainVerb;
}

/**
 * Extracts explicit numbers/quantities, dates, currencies, durations, and technologies
 * from originalText while preserving exact source quotes and character offsets.
 */
export function extractExplicitDetails(
  originalText: string,
  options: ExtractorOptions = {},
): ExtractedEntity[] {
  if (!originalText.trim()) {
    return [];
  }

  const entities: ExtractedEntity[] = [];
  const occupied: Array<{ start: number; end: number }> = [];
  let seq = 1;

  const pushEntity = (entity: Omit<ExtractedEntity, 'id'>) => {
    if (overlapsExisting(occupied, entity.startIndex, entity.endIndex)) {
      return;
    }
    occupied.push({ start: entity.startIndex, end: entity.endIndex });
    entities.push({ id: `ent-${seq++}`, ...entity });
  };

  // 1. Currency (run before generic quantities so numbers inside ₹50,000 aren't re-parsed)
  const currencyRegex =
    /(?:(?<symbol>₹|\$|€|£)\s*(?<symVal>\d[\d,]*(?:\.\d{1,2})?)|(?<code>INR|USD|EUR|GBP)\s*(?<codeVal>\d[\d,]*(?:\.\d{1,2})?))/gi;
  const symbolToCode: Record<string, string> = {
    '₹': 'INR',
    $: 'USD',
    '€': 'EUR',
    '£': 'GBP',
  };

  for (const match of originalText.matchAll(currencyRegex)) {
    const quote = match[0];
    const startIndex = match.index ?? 0;
    const endIndex = startIndex + quote.length;
    const rawSym = match.groups?.symbol;
    const rawCode = match.groups?.code;
    const rawVal = match.groups?.symVal ?? match.groups?.codeVal ?? '';
    const unit = rawSym ? (symbolToCode[rawSym] ?? rawSym) : (rawCode ?? '').toUpperCase();
    const numeric = Number(rawVal.replace(/,/g, ''));

    if (Number.isFinite(numeric)) {
      pushEntity({
        type: 'currency',
        value: numeric,
        unit,
        sourceQuote: quote,
        startIndex,
        endIndex,
        interpretationStatus: 'explicit',
        interpretationNote: `Explicit monetary amount in ${unit}.`,
      });
    }
  }

  // 2. Dates (ISO, slash/dash, Month+Day, Day+Month, and uncertain common date expressions)
  const datePatterns: Array<{ regex: RegExp; uncertainExpression?: boolean }> = [
    { regex: /\b\d{4}-\d{2}-\d{2}\b/g },
    { regex: /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g },
    {
      regex: new RegExp(
        `\\b${MONTHS_PATTERN}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b`,
        'gi',
      ),
    },
    {
      regex: new RegExp(
        `\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTHS_PATTERN}(?:,?\\s+\\d{4})?\\b`,
        'gi',
      ),
    },
    {
      regex:
        /\b(?:Q[1-4](?:\s+\d{4})?|end of (?:the )?(?:week|month|quarter|year)|next (?:week|month|quarter))\b/gi,
      uncertainExpression: true,
    },
  ];

  for (const { regex, uncertainExpression } of datePatterns) {
    for (const match of originalText.matchAll(regex)) {
      const quote = match[0];
      const startIndex = match.index ?? 0;
      const endIndex = startIndex + quote.length;
      const isExplicit =
        !uncertainExpression && hasExplicitDeadlineContext(originalText, startIndex, endIndex);

      pushEntity({
        type: 'date',
        value: quote,
        sourceQuote: quote,
        startIndex,
        endIndex,
        interpretationStatus: isExplicit ? 'explicit' : 'uncertain',
        interpretationNote: isExplicit
          ? 'Date appears in explicit deadline or milestone context.'
          : 'Date/time expression mentioned without confirmed deadline role.',
      });
    }
  }

  // 3. Durations (digits or number words + days/weeks/months/years/hours)
  const durationRegex = new RegExp(
    `(?<![\\p{L}\\p{N}])(?<num>\\d+(?:\\.\\d+)?|${NUMBER_WORD_PATTERN})(?:-|\\s+)(?<unit>days?|weeks?|months?|years?|hours?)\\b`,
    'giu',
  );
  for (const match of originalText.matchAll(durationRegex)) {
    const quote = match[0];
    const startIndex = match.index ?? 0;
    const endIndex = startIndex + quote.length;
    const num = parseQuantityNumber(match.groups?.num ?? '');
    const unit = normalizeDurationUnit(match.groups?.unit ?? '');

    if (num !== null) {
      pushEntity({
        type: 'duration',
        value: num,
        unit,
        sourceQuote: quote,
        startIndex,
        endIndex,
        interpretationStatus: 'explicit',
        interpretationNote: `Duration of ${num} ${unit}.`,
      });
    }
  }

  // 4. Explicit quantities (pages, features, users, roles, endpoints, screens, articles, deliverables, etc.)
  const quantityRegex = new RegExp(
    `(?<![\\p{L}\\p{N}])(?<num>\\d+|${NUMBER_WORD_PATTERN})(?:-|\\s+)(?:(?!(?:and|or|with|for|by|in|on|at|of|to|from|using|via|into|over|under|per|${NUMBER_WORD_PATTERN}|pages|features|users|roles|endpoints|screens|articles|posts|concepts|revisions|modules|languages|templates|items|staff|tutorials|studies|slides|workflows|deliverables|views|components|integrations)\\b)[a-z]+\\s+){0,2}?(?<noun>pages?|features?|roles?|users?(?!\\s+roles?)|endpoints?|screens?|articles?|posts?|concepts?|revisions?|modules?|languages?|templates?|items?|staff|tutorials?|studies?|slides?|workflows?|deliverables?|views?|components?|integrations?)\\b`,
    'giu',
  );
  for (const match of originalText.matchAll(quantityRegex)) {
    const quote = match[0];
    const startIndex = match.index ?? 0;
    const endIndex = startIndex + quote.length;
    const num = parseQuantityNumber(match.groups?.num ?? '');
    const rawNoun = match.groups?.noun ?? '';
    const subtype = normalizeQuantitySubtype(rawNoun);

    if (num !== null) {
      pushEntity({
        type: 'quantity',
        subtype,
        value: num,
        unit: subtype,
        sourceQuote: quote,
        startIndex,
        endIndex,
        interpretationStatus: 'explicit',
        interpretationNote: `Explicit quantity (${num} ${subtype}).`,
      });
    }
  }

  // 5. Technology mentions (default + configurable)
  const technologies = [...DEFAULT_TECHNOLOGIES, ...(options.customTechnologies ?? [])].sort(
    (a, b) => b.length - a.length,
  );
  if (technologies.length > 0) {
    const techPattern = technologies.map(escapeRegex).join('|');
    const techRegex = new RegExp(
      `(?<![\\p{L}\\p{N}_])(?:${techPattern})(?![\\p{L}\\p{N}_])`,
      'giu',
    );

    for (const match of originalText.matchAll(techRegex)) {
      const quote = match[0];
      const startIndex = match.index ?? 0;
      const endIndex = startIndex + quote.length;
      const canonical = technologies.find((t) => t.toLowerCase() === quote.toLowerCase()) ?? quote;

      pushEntity({
        type: 'technology',
        value: canonical,
        sourceQuote: quote,
        startIndex,
        endIndex,
        interpretationStatus: 'explicit',
        interpretationNote: `Technology stack mention: ${canonical}.`,
      });
    }
  }

  return entities.sort((a, b) => a.startIndex - b.startIndex);
}

/**
 * Converts extracted entities into candidate Requirements (preserving uncertain semantics as Unclear).
 */
export function extractDeterministicSignals(
  text: string,
  options: ExtractorOptions = {},
): Requirement[] {
  const entities = extractExplicitDetails(text, options);

  return entities.map((entity, idx) => {
    const span = { start: entity.startIndex, end: entity.endIndex };

    if (entity.type === 'date' && entity.interpretationStatus === 'uncertain') {
      return {
        id: `ext-${idx + 1}`,
        category: 'timeline',
        classification: 'Unclear',
        label: `Date/time mentioned without confirmed deadline role (${entity.sourceQuote})`,
        sourceQuote: entity.sourceQuote,
        explanation:
          entity.interpretationNote ??
          'A date or time window was mentioned, but its role (deadline vs discussion date) is unconfirmed.',
        suggestedClarification: `Confirm whether "${entity.sourceQuote}" is a hard delivery deadline or a tentative milestone.`,
        verificationStatus: 'verified',
        sourceSpan: span,
      };
    }

    if (entity.type === 'currency') {
      return {
        id: `ext-${idx + 1}`,
        category: 'constraint',
        classification: 'Confirmed',
        label: `Budget/amount stated: ${entity.sourceQuote}`,
        sourceQuote: entity.sourceQuote,
        explanation: 'Explicit monetary figure quoted verbatim from the request.',
        verificationStatus: 'verified',
        sourceSpan: span,
      };
    }

    if (entity.type === 'date') {
      return {
        id: `ext-${idx + 1}`,
        category: 'timeline',
        classification: 'Confirmed',
        label: `Target date stated: ${entity.sourceQuote}`,
        sourceQuote: entity.sourceQuote,
        explanation: 'Calendar date stated in an explicit deadline or milestone context.',
        verificationStatus: 'verified',
        sourceSpan: span,
      };
    }

    if (entity.type === 'duration') {
      return {
        id: `ext-${idx + 1}`,
        category: 'timeline',
        classification: 'Confirmed',
        label: `Timeframe stated: ${entity.sourceQuote}`,
        sourceQuote: entity.sourceQuote,
        explanation: 'Explicit duration extracted directly from the request.',
        verificationStatus: 'verified',
        sourceSpan: span,
      };
    }

    if (entity.type === 'technology') {
      return {
        id: `ext-${idx + 1}`,
        category: 'constraint',
        classification: 'Confirmed',
        label: `Technology specified: ${entity.value}`,
        sourceQuote: entity.sourceQuote,
        explanation: 'Explicit technology or platform named in the request.',
        verificationStatus: 'verified',
        sourceSpan: span,
      };
    }

    const subtypeLabel = entity.subtype ?? 'scope';
    return {
      id: `ext-${idx + 1}`,
      category: subtypeLabel === 'users' || subtypeLabel === 'roles' ? 'scope' : 'deliverable',
      classification: 'Confirmed',
      label: `Explicit ${subtypeLabel} count: ${entity.sourceQuote}`,
      sourceQuote: entity.sourceQuote,
      explanation: `Explicit numeric count for ${subtypeLabel} stated in the request.`,
      verificationStatus: 'verified',
      sourceSpan: span,
    };
  });
}
