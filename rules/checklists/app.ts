import type { ChecklistItem } from './types';

export const APP_CHECKLIST: readonly ChecklistItem[] = [
  {
    id: 'app-platforms',
    projectType: 'app',
    category: 'constraint',
    label: 'Target platforms',
    explanation: 'Web, iOS, Android, or desktop targets determine stack and release pipelines.',
    suggestedQuestion: 'Which platforms must the application support (web, iOS, Android, desktop)?',
    priority: 'high',
    answeredPatterns: [
      /\b(?:web app|mobile app|iOS|Android|desktop app|macOS|Windows|browser-based|cross-platform|React Native|Flutter)\b/i,
    ],
  },
  {
    id: 'app-users',
    projectType: 'app',
    category: 'scope',
    label: 'Target users and scale',
    explanation:
      'Internal staff tools vs. public multi-tenant apps have very different UX and scaling needs.',
    suggestedQuestion: 'Who are the target users and roughly how many active users are expected?',
    priority: 'high',
    answeredPatterns: [
      /\b(?:internal\s+(?:team|staff|employees|ops)|clinic staff|field technicians|customers|B2B|admins?)\b/i,
    ],
    answeredByEntity: (entities) =>
      entities.some(
        (e) => e.type === 'quantity' && (e.subtype === 'users' || e.subtype === 'staff'),
      ),
  },
  {
    id: 'app-roles',
    projectType: 'app',
    category: 'scope',
    label: 'User roles and permissions',
    explanation: 'Role-based access controls shape data visibility, routes, and admin tooling.',
    suggestedQuestion: 'What distinct user roles exist and what permissions does each role need?',
    priority: 'high',
    answeredPatterns: [
      /\b(?:admin(?:s)?\s+and\s+(?:users?|members?|staff)|RBAC|role-based|permissions?\s+for)\b/i,
    ],
    answeredByEntity: (entities) =>
      entities.some((e) => e.type === 'quantity' && e.subtype === 'roles'),
  },
  {
    id: 'app-functionality',
    projectType: 'app',
    category: 'deliverable',
    label: 'Core functionality',
    explanation: 'Core user workflows and screens define the engineering scope.',
    suggestedQuestion: 'What are the core end-to-end workflows users must complete in v1?',
    priority: 'high',
    answeredPatterns: [
      /\b(?:core\s+features?\s+(?:include|are)|workflows?\s+include|must\s+(?:allow|support)\s+\w+)\b/i,
    ],
    answeredByEntity: (entities) =>
      entities.some(
        (e) =>
          e.type === 'quantity' &&
          (e.subtype === 'features' || e.subtype === 'screens' || e.subtype === 'endpoints'),
      ),
  },
  {
    id: 'app-auth',
    projectType: 'app',
    category: 'constraint',
    label: 'Authentication requirements',
    explanation: 'Auth method (email/password, OAuth, SSO, MFA) affects security and onboarding.',
    suggestedQuestion:
      'Which authentication method is required (email/password, Google OAuth, SAML SSO, MFA)?',
    priority: 'high',
    answeredPatterns: [
      /\b(?:OAuth|SSO|SAML|Auth0|Clerk|Firebase Auth|Supabase Auth|magic link|email\/password|MFA|2FA)\b/i,
    ],
  },
  {
    id: 'app-backend',
    projectType: 'app',
    category: 'constraint',
    label: 'Backend requirements',
    explanation: 'API style, server runtime, and background jobs govern backend complexity.',
    suggestedQuestion:
      'Do you have a preferred backend runtime/API architecture or existing backend to connect to?',
    priority: 'medium',
    answeredPatterns: [
      /\b(?:Node\.js|Python|Django|FastAPI|Express|NestJS|Go|REST API|GraphQL|serverless|existing backend)\b/i,
    ],
  },
  {
    id: 'app-storage',
    projectType: 'app',
    category: 'constraint',
    label: 'Data storage requirements',
    explanation:
      'Database choice, file uploads, and retention rules drive schema and infra design.',
    suggestedQuestion:
      'Where should structured data and uploaded files be stored, and are there retention rules?',
    priority: 'medium',
    answeredPatterns: [
      /\b(?:PostgreSQL|Postgres|MongoDB|MySQL|SQLite|Redis|Supabase|Firebase|S3|DynamoDB|existing database)\b/i,
    ],
  },
  {
    id: 'app-integrations',
    projectType: 'app',
    category: 'constraint',
    label: 'Third-party integrations',
    explanation:
      'External APIs, webhooks, or calendar/payment sync introduce credential and rate-limit dependencies.',
    suggestedQuestion:
      'Which specific external services or APIs must the application integrate with?',
    priority: 'medium',
    answeredPatterns: [
      /\b(?:Google Calendar|Outlook|Stripe|Twilio|SendGrid|Slack|Salesforce|HubSpot|webhooks?)\b/i,
    ],
  },
  {
    id: 'app-deployment',
    projectType: 'app',
    category: 'responsibility',
    label: 'Deployment responsibility',
    explanation: 'Cloud accounts, app store submission, and CI/CD ownership need clear assignment.',
    suggestedQuestion: 'Who owns the cloud/app-store accounts and ongoing deployment setup?',
    priority: 'medium',
    answeredPatterns: [
      /\b(?:deploy(?:ed|ment)?\s+(?:to|on)|Vercel|AWS|GCP|Azure|App Store|Play Store|Docker|Kubernetes|client owns infra)\b/i,
    ],
  },
  {
    id: 'app-deadline',
    projectType: 'app',
    category: 'timeline',
    label: 'Target deadline',
    explanation: 'Explicit milestone or release dates are necessary to scope v1 realistically.',
    suggestedQuestion: 'What is your target launch or pilot testing date?',
    priority: 'high',
    answeredPatterns: [/\b(?:launch(?:ing)?|deadline|due|release)\s+(?:by|on)\s+\S+/i],
    answeredByEntity: (entities) =>
      entities.some(
        (e) =>
          (e.type === 'date' && e.interpretationStatus === 'explicit') || e.type === 'duration',
      ),
  },
  {
    id: 'app-acceptance',
    projectType: 'app',
    category: 'deliverable',
    label: 'Acceptance criteria',
    explanation: 'Testing, security checks, and UAT sign-off rules clarify what "done" means.',
    suggestedQuestion:
      'What testing, performance, or UAT criteria must pass before final sign-off?',
    priority: 'medium',
    answeredPatterns: [
      /\b(?:acceptance criteria|UAT|test coverage|definition of done|sign-off|SLA)\b/i,
    ],
  },
];
