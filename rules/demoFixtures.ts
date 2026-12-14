import type { DemoPersona } from '../src/lib/types';

export interface DemoPersonaMeta {
  persona: DemoPersona;
  badgeLabel: string;
  cardTitle: string;
  displayName: string;
  roleSubtitle: string;
  demoUserId: string;
  demoEmail: string;
  audienceDescription: string;
  highlights: readonly string[];
  ctaLabel: string;
  defaultPortalToken?: string;
}

export const DEMO_CLIENT_PORTAL_TOKEN = 'demo-client-taylor-smith-v1';

export const DEMO_PERSONA_CATALOG: ReadonlyArray<DemoPersonaMeta> = [
  {
    persona: 'freelancer',
    badgeLabel: 'Freelancer Demo',
    cardTitle: 'Freelancer Workspace',
    displayName: 'Alex Morgan',
    roleSubtitle: 'Independent Full-Stack Consultant',
    demoUserId: '00000000-0000-4000-8000-000000000101',
    demoEmail: 'alex.morgan.demo@spastata.local',
    audienceDescription:
      'Built for solo developers and consultants turning messy client emails into evidence-backed briefs.',
    highlights: [
      '2 fictional client projects (Harbor Roast Coffee & Greenleaf Dental)',
      'Ambiguous terms, intra-request offline/sync conflict & missing decisions',
      'Immutable v1 -> v2 versions + pending client reply awaiting approval',
    ],
    ctaLabel: 'Launch Freelancer Demo',
  },
  {
    persona: 'agency',
    badgeLabel: 'Agency Demo',
    cardTitle: 'Agency Delivery Studio',
    displayName: 'Jordan Lee',
    roleSubtitle: 'Principal Delivery Lead',
    demoUserId: '00000000-0000-4000-8000-000000000102',
    demoEmail: 'jordan.lee.demo@spastata.local',
    audienceDescription:
      'For teams governing scope baselines, multi-round approvals, and version diffs across active accounts.',
    highlights: [
      '3 projects spanning Active, Draft, and Completed statuses',
      'Approved scope baseline, pending scope drift proposals & client portal review',
      'Multi-version diff history (v1 -> v3) and generated PRD specifications',
    ],
    ctaLabel: 'Launch Agency Demo',
  },
  {
    persona: 'client',
    badgeLabel: 'Client Demo',
    cardTitle: 'Client Review Portal',
    displayName: 'Taylor Smith',
    roleSubtitle: 'Client Stakeholder Reviewer',
    demoUserId: '00000000-0000-4000-8000-000000000103',
    demoEmail: 'taylor.smith.demo@spastata.local',
    audienceDescription:
      'For stakeholders inspecting a shared project brief and answering open questions with zero login.',
    highlights: [
      'Shared brief for Oakridge Clinic — Patient Web Portal (Fictional)',
      'Inspect Confirmed evidence quotes, Unclear flags, and Missing decisions',
      'Answer clarification questions and test client response submission',
    ],
    ctaLabel: 'Launch Client Demo',
    defaultPortalToken: DEMO_CLIENT_PORTAL_TOKEN,
  },
];

export interface DemoProjectSeed {
  id: string;
  name: string;
  clientName: string;
  description: string;
  projectType: 'website' | 'app' | 'design' | 'content' | 'other';
  status: 'draft' | 'active' | 'completed';
  requestText: string;
  followUpReplyText?: string;
  clientSubmissionNote?: string;
  createBaseline?: boolean;
  pendingScopeChangeText?: string;
  createPrdSpec?: boolean;
  sharePortalToken?: string;
}

export const FREELANCER_DEMO_PROJECTS: readonly DemoProjectSeed[] = [
  {
    id: '00000000-0000-4000-9000-000000000201',
    name: '[DEMO] Harbor Roast Coffee — Website Redesign',
    clientName: 'Harbor Roast Coffee (Fictional)',
    description:
      'Fictional client brief demonstrating vague adjectives, missing hosting/payment ownership, and a pending client reply.',
    projectType: 'website',
    status: 'active',
    requestText:
      'Build a modern, fast website with 5 pages using React quickly. Target launch by 30 August 2027.',
    followUpReplyText:
      'We actually need 7 pages and Stripe checkout, and our team will provide all website content.',
    createBaseline: true,
    pendingScopeChangeText:
      'Add Stripe payment integration and an administrator inventory dashboard. Expand site to 7 pages.',
  },
  {
    id: '00000000-0000-4000-9000-000000000202',
    name: '[DEMO] Greenleaf Dental — Appointment App',
    clientName: 'Greenleaf Dental Group (Fictional)',
    description:
      'Fictional booking portal request containing an offline vs real-time cloud sync contradiction.',
    projectType: 'app',
    status: 'draft',
    requestText:
      'Build a dental check-in app using PostgreSQL. The application must work completely offline. All application data must synchronize with the cloud in real time.',
  },
];

export const AGENCY_DEMO_PROJECTS: readonly DemoProjectSeed[] = [
  {
    id: '00000000-0000-4000-9000-000000000301',
    name: '[DEMO] Northstar Retail — Vendor Marketplace',
    clientName: 'Northstar Commerce (Fictional)',
    description:
      'Fictional flagship agency workspace with approved baseline, v1->v3 evolution, scope drift proposals, and PRD spec.',
    projectType: 'app',
    status: 'active',
    requestText:
      'Build a vendor marketplace web application using Next.js and PostgreSQL for 2 user roles over 8 weeks with a USD 18,000 budget.',
    followUpReplyText:
      'Our team will provide brand copy. Require email and password authentication.',
    clientSubmissionNote: 'Please also include automated PDF invoices and Stripe Connect payouts.',
    createBaseline: true,
    pendingScopeChangeText:
      'Add Stripe Connect payment integration, custom CRM reporting, and native iOS and Android apps.',
    createPrdSpec: true,
  },
  {
    id: '00000000-0000-4000-9000-000000000302',
    name: '[DEMO] Meridian Studio — Design System Refresh',
    clientName: 'Meridian Architecture (Fictional)',
    description:
      'Fictional completed design engagement showing an approved baseline and deliverables.',
    projectType: 'design',
    status: 'completed',
    requestText:
      'Deliver 6 mobile UI concepts in Figma with 3 revisions by 15 September 2027. Brand guidelines supplied by client team.',
    createBaseline: true,
  },
  {
    id: '00000000-0000-4000-9000-000000000303',
    name: '[DEMO] Civic Docs — Archive Platform',
    clientName: 'Civic Heritage Trust (Fictional)',
    description: 'Fictional early-stage draft intake illustrating ambiguous enterprise wording.',
    projectType: 'other',
    status: 'draft',
    requestText:
      'We need an enterprise-grade, scalable, reliable document repository asap for our regional offices.',
  },
];

export const CLIENT_DEMO_PROJECT: DemoProjectSeed = {
  id: '00000000-0000-4000-9000-000000000401',
  name: '[DEMO] Oakridge Clinic — Patient Web Portal',
  clientName: 'Taylor Smith (Oakridge Clinic Demo)',
  description:
    'Fictional client stakeholder portal demonstrating shared evidence-backed requirements and clarification questions.',
  projectType: 'app',
  status: 'active',
  requestText:
    'Build a user-friendly patient portal in React and PostgreSQL over 4 weeks. Patients must log in safely, and scheduling data must work offline while syncing with the cloud in real time.',
  sharePortalToken: DEMO_CLIENT_PORTAL_TOKEN,
};
