import type { ChecklistItem } from './types';

export const OTHER_CHECKLIST: readonly ChecklistItem[] = [
  {
    id: 'other-objectives',
    projectType: 'other',
    category: 'objective',
    label: 'Project objectives',
    explanation: 'Clear business or user goals keep decisions aligned throughout delivery.',
    suggestedQuestion: 'What primary problem or goal should this project solve?',
    priority: 'high',
    answeredPatterns: [/\b(?:goal|objective|aim|purpose)\s+(?:is|to)\b/i],
  },
  {
    id: 'other-scope',
    projectType: 'other',
    category: 'scope',
    label: 'Project scope boundaries',
    explanation: 'Explicitly naming what is in and out of scope prevents misunderstandings.',
    suggestedQuestion: 'What work is explicitly included in scope, and what is out of scope?',
    priority: 'high',
    answeredPatterns: [/\b(?:in scope|out of scope|scope includes)\b/i],
  },
  {
    id: 'other-deliverables',
    projectType: 'other',
    category: 'deliverable',
    label: 'Concrete deliverables',
    explanation: 'Tangible outputs must be agreed before estimating effort.',
    suggestedQuestion: 'What specific deliverables will be handed over at the end of the project?',
    priority: 'high',
    answeredPatterns: [/\bdeliverables?\b\s*:|\bhandoff artifacts\b/i],
    answeredByEntity: (entities) => entities.some((e) => e.type === 'quantity'),
  },
  {
    id: 'other-responsibilities',
    projectType: 'other',
    category: 'responsibility',
    label: 'Client vs. builder responsibilities',
    explanation: 'Shared projects stall when asset, access, or review duties are unassigned.',
    suggestedQuestion:
      'Which inputs, tools, or approvals will your team supply versus the builder?',
    priority: 'medium',
    answeredPatterns: [
      /\b(?:client|our team|we)\s+(?:will\s+)?(?:provide|supply|handle|manage)\b/i,
    ],
  },
  {
    id: 'other-constraints',
    projectType: 'other',
    category: 'constraint',
    label: 'Budget and technical constraints',
    explanation: 'Budget limits, compliance rules, or mandatory tools constrain viable options.',
    suggestedQuestion:
      'Are there budget caps, regulatory constraints, or mandatory tools to work within?',
    priority: 'medium',
    answeredPatterns: [/\b(?:budget|constraint|compliance|GDPR|HIPAA|must use)\b/i],
    answeredByEntity: (entities) =>
      entities.some((e) => e.type === 'currency' || e.type === 'technology'),
  },
  {
    id: 'other-timeline',
    projectType: 'other',
    category: 'timeline',
    label: 'Target timeline',
    explanation: 'A confirmed completion date or duration anchors scheduling.',
    suggestedQuestion: 'What is your target completion date or timeframe?',
    priority: 'high',
    answeredPatterns: [/\b(?:deadline|due|complete)\s+(?:by|on)\s+\S+/i],
    answeredByEntity: (entities) =>
      entities.some(
        (e) =>
          (e.type === 'date' && e.interpretationStatus === 'explicit') || e.type === 'duration',
      ),
  },
  {
    id: 'other-acceptance',
    projectType: 'other',
    category: 'deliverable',
    label: 'Acceptance criteria',
    explanation: 'Defines how both parties verify that the work is complete.',
    suggestedQuestion: 'How will we verify and sign off that the project is complete?',
    priority: 'medium',
    answeredPatterns: [/\b(?:acceptance criteria|definition of done|sign-off)\b/i],
  },
];
