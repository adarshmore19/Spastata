import type { ChecklistItem } from './types';

export const DESIGN_CHECKLIST: readonly ChecklistItem[] = [
  {
    id: 'design-deliverables',
    projectType: 'design',
    category: 'deliverable',
    label: 'Design deliverables',
    explanation: 'Exact screens, components, or brand assets must be enumerated upfront.',
    suggestedQuestion: 'Which exact screens, concepts, or brand artifacts need to be delivered?',
    priority: 'high',
    answeredPatterns: [
      /\b(?:deliverables?|wireframes?|mockups?|UI kit|design system|design tokens|Figma components?|component library|logo|brand identity|style guide|prototype)\b/i,
    ],
    answeredByEntity: (entities) =>
      entities.some(
        (e) =>
          e.type === 'quantity' &&
          (e.subtype === 'screens' || e.subtype === 'concepts' || e.subtype === 'pages'),
      ),
  },
  {
    id: 'design-guidelines',
    projectType: 'design',
    category: 'constraint',
    label: 'Brand guidelines',
    explanation:
      'Designing within an existing brand system differs greatly from creating a new identity.',
    suggestedQuestion:
      'Do you have existing brand guidelines, colors, or fonts that must be followed?',
    priority: 'high',
    answeredPatterns: [
      /\b(?:brand guidelines|style guide|existing (?:logo|palette|fonts|brand)|following our brand)\b/i,
    ],
  },
  {
    id: 'design-audience',
    projectType: 'design',
    category: 'scope',
    label: 'Target audience',
    explanation:
      'Tone, visual density, and accessibility contrast depend on the intended audience.',
    suggestedQuestion: 'Who is the primary audience or user persona for this design?',
    priority: 'medium',
    answeredPatterns: [
      /\b(?:target audience|designed for|aimed at|enterprise buyers|consumers|developers|fintech users)\b/i,
    ],
  },
  {
    id: 'design-references',
    projectType: 'design',
    category: 'design',
    label: 'Design references',
    explanation: 'Visual benchmarks align expectations before exploration begins.',
    suggestedQuestion:
      'Can you share 2–3 visual references you admire and note what works in them?',
    priority: 'medium',
    answeredPatterns: [/\b(?:reference|moodboard|inspired by)\b|\bexamples?:\s*https?:\/\//i],
  },
  {
    id: 'design-formats',
    projectType: 'design',
    category: 'deliverable',
    label: 'Required file formats',
    explanation: 'Figma component libraries, SVGs, print PDFs, or tokens require different prep.',
    suggestedQuestion:
      'Which source and export formats are expected (Figma, SVG, PNG, PDF, design tokens)?',
    priority: 'medium',
    answeredPatterns: [/\b(?:Figma|Sketch|Adobe XD|Illustrator|SVG|PDF|PNG|design tokens)\b/i],
  },
  {
    id: 'design-revisions',
    projectType: 'design',
    category: 'constraint',
    label: 'Number of revisions',
    explanation: 'Bounded revision rounds protect schedule and budget on creative work.',
    suggestedQuestion: 'How many feedback and revision rounds should be included in the scope?',
    priority: 'medium',
    answeredPatterns: [/\b\d+\s+(?:revision|feedback)\s+rounds?\b/i],
    answeredByEntity: (entities) =>
      entities.some((e) => e.type === 'quantity' && e.subtype === 'revisions'),
  },
  {
    id: 'design-assets',
    projectType: 'design',
    category: 'responsibility',
    label: 'Asset responsibility',
    explanation:
      'Clarifies whether custom illustration, photography, or copy is supplied or created.',
    suggestedQuestion:
      'Who is responsible for supplying product copy, photography, and custom illustrations?',
    priority: 'high',
    answeredPatterns: [
      /\b(?:client|we|our team)\s+(?:will\s+)?(?:provide|supply)\s+(?:copy|photos|images|illustrations|assets)\b/i,
    ],
  },
  {
    id: 'design-deadline',
    projectType: 'design',
    category: 'timeline',
    label: 'Target deadline',
    explanation: 'Milestone dates are needed for concept reviews and final developer handoff.',
    suggestedQuestion: 'When do you need initial concepts and final design handoff?',
    priority: 'high',
    answeredPatterns: [/\b(?:deadline|due|handoff)\s+(?:by|on)\s+\S+/i],
    answeredByEntity: (entities) =>
      entities.some(
        (e) =>
          (e.type === 'date' && e.interpretationStatus === 'explicit') || e.type === 'duration',
      ),
  },
  {
    id: 'design-acceptance',
    projectType: 'design',
    category: 'deliverable',
    label: 'Acceptance criteria',
    explanation: 'Defines required breakpoints, states, and sign-off conditions.',
    suggestedQuestion:
      'Which breakpoints, interactive states, or accessibility checks define completion?',
    priority: 'low',
    answeredPatterns: [
      /\b(?:breakpoints|mobile and desktop|WCAG|accessibility|sign-off|acceptance criteria)\b/i,
    ],
  },
];
