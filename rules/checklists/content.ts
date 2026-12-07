import type { ChecklistItem } from './types';

export const CONTENT_CHECKLIST: readonly ChecklistItem[] = [
  {
    id: 'content-type',
    projectType: 'content',
    category: 'deliverable',
    label: 'Content type',
    explanation:
      'Blog posts, landing page copy, documentation, and scripts require different workflows.',
    suggestedQuestion:
      'Which exact content formats are needed (blog posts, landing page copy, emails, docs)?',
    priority: 'high',
    answeredPatterns: [
      /\b(?:blog posts?|articles?|landing page copy|whitepaper|case stud(?:y|ies)|email sequence|documentation|newsletter|video script)\b/i,
    ],
  },
  {
    id: 'content-count',
    projectType: 'content',
    category: 'deliverable',
    label: 'Number of pieces',
    explanation: 'Total deliverable count directly determines timeline and pricing.',
    suggestedQuestion: 'How many individual pieces of content are included in this scope?',
    priority: 'high',
    answeredPatterns: [/\b\d+\s+(?:pieces?|pages?|emails?|case studies)\b/i],
    answeredByEntity: (entities) =>
      entities.some(
        (e) =>
          e.type === 'quantity' &&
          (e.subtype === 'articles' || e.subtype === 'posts' || e.subtype === 'pages'),
      ),
  },
  {
    id: 'content-audience',
    projectType: 'content',
    category: 'scope',
    label: 'Target audience',
    explanation: 'Technical depth and vocabulary depend on the reader persona.',
    suggestedQuestion: 'Who is the intended reader (role, industry, and familiarity level)?',
    priority: 'medium',
    answeredPatterns: [
      /\b(?:target audience|readers?|written for|aimed at|SaaS founders|developers|buyers|patients)\b/i,
    ],
  },
  {
    id: 'content-tone',
    projectType: 'content',
    category: 'design',
    label: 'Tone and style',
    explanation: 'Voice guidelines prevent rewrites caused by mismatched brand personality.',
    suggestedQuestion:
      'Do you have a brand voice guide or sample pieces that reflect your desired tone?',
    priority: 'medium',
    answeredPatterns: [
      /\b(?:tone\s+(?:is|should be)|style guide|editorial guide|formal|conversational|authoritative)\b/i,
    ],
  },
  {
    id: 'content-language',
    projectType: 'content',
    category: 'constraint',
    label: 'Language and locale',
    explanation: 'Specifies language and regional spelling (e.g. US English vs. UK English).',
    suggestedQuestion:
      'Which language and regional spelling variant (e.g. US vs. UK English) should be used?',
    priority: 'low',
    answeredPatterns: [
      /\b(?:US English|UK English|British English|American English|English|Hindi|Spanish|French|German|bilingual)\b/i,
    ],
  },
  {
    id: 'content-length',
    projectType: 'content',
    category: 'deliverable',
    label: 'Content length',
    explanation: 'Word-count ranges distinguish short announcements from long-form pillar guides.',
    suggestedQuestion: 'What target word count or length range applies to each piece?',
    priority: 'high',
    answeredPatterns: [/\b\d[\d,]*\s*(?:-|\s*to\s*)?\d*\s*words?\b/i],
  },
  {
    id: 'content-research',
    projectType: 'content',
    category: 'responsibility',
    label: 'Research and SME input responsibility',
    explanation: 'Clarifies whether subject-matter interviews, briefs, or keywords are provided.',
    suggestedQuestion:
      'Will you supply outlines, SEO keywords, and subject-matter experts for interviews?',
    priority: 'medium',
    answeredPatterns: [
      /\b(?:SME|subject-matter|keywords?\s+(?:provided|supplied)|briefs?\s+provided|we will provide outlines)\b/i,
    ],
  },
  {
    id: 'content-revisions',
    projectType: 'content',
    category: 'constraint',
    label: 'Revision limits',
    explanation: 'Clear revision caps avoid unbounded editorial loops.',
    suggestedQuestion: 'How many editing and revision rounds are included per deliverable?',
    priority: 'medium',
    answeredPatterns: [/\b\d+\s+(?:revision|editing)\s+rounds?\b/i],
    answeredByEntity: (entities) =>
      entities.some((e) => e.type === 'quantity' && e.subtype === 'revisions'),
  },
  {
    id: 'content-deadline',
    projectType: 'content',
    category: 'timeline',
    label: 'Target deadline',
    explanation: 'Draft and final publication dates govern writing cadence.',
    suggestedQuestion: 'What are the target dates for first drafts and final publication?',
    priority: 'high',
    answeredPatterns: [/\b(?:deadline|due|publish)\s+(?:by|on)\s+\S+/i],
    answeredByEntity: (entities) =>
      entities.some(
        (e) =>
          (e.type === 'date' && e.interpretationStatus === 'explicit') || e.type === 'duration',
      ),
  },
  {
    id: 'content-publishing',
    projectType: 'content',
    category: 'responsibility',
    label: 'Publishing responsibility',
    explanation:
      'Clarifies handoff format (Google Docs/Markdown vs. direct CMS upload and formatting).',
    suggestedQuestion:
      'Should deliverables be handed off as docs/Markdown or published directly to your CMS?',
    priority: 'low',
    answeredPatterns: [
      /\b(?:Google Docs?|Markdown|Notion|publish(?:ed|ing)?\s+(?:directly\s+)?(?:to|in)\s+(?:WordPress|Webflow|CMS|Ghost)|we will publish)\b/i,
    ],
  },
];
