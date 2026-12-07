import type { ChecklistItem } from './types';

export const WEBSITE_CHECKLIST: readonly ChecklistItem[] = [
  {
    id: 'website-pages',
    projectType: 'website',
    category: 'deliverable',
    label: 'Number of pages and sitemap',
    explanation: 'Page count and individual templates drive design, copy, and development effort.',
    suggestedQuestion: 'How many pages are needed, and which specific pages should be included?',
    priority: 'high',
    answeredPatterns: [/\b(?:sitemap|page list|pages include|landing page|homepage,\s+.+)\b/i],
    answeredByEntity: (entities) =>
      entities.some((e) => e.type === 'quantity' && e.subtype === 'pages'),
  },
  {
    id: 'website-audience',
    projectType: 'website',
    category: 'scope',
    label: 'Target audience',
    explanation:
      'Messaging, accessibility needs, and conversion flows depend on who visits the site.',
    suggestedQuestion: 'Who is the primary target audience for this website?',
    priority: 'medium',
    answeredPatterns: [
      /\b(?:target audience|targeted at|built for|aimed at|for (?:B2B|B2C|enterprise|small business|students|patients|parents|developers|customers|freelancers|clinics|agencies))\b/i,
    ],
  },
  {
    id: 'website-content',
    projectType: 'website',
    category: 'responsibility',
    label: 'Content responsibility',
    explanation: 'Unclear copy and photography ownership is the top cause of launch delays.',
    suggestedQuestion: 'Who will supply the final written copy, images, and brand assets?',
    priority: 'high',
    answeredPatterns: [
      /\b(?:client|our team|we(?:'ll|’ll)?|you|agency|builder)\s+(?:will\s+)?(?:provide|provides|supply|supplies|write|writes|deliver|delivers|own|owns)\s+(?:all\s+)?(?:the\s+)?(?:website\s+)?(?:content|copy|text|assets|photos|images)\b/i,
      /\b(?:copy|content)\s+(?:is\s+)?(?:ready|provided|supplied)\b/i,
    ],
  },
  {
    id: 'website-references',
    projectType: 'website',
    category: 'design',
    label: 'Design references and brand direction',
    explanation: 'Visual references or brand guidelines prevent subjective redesign cycles.',
    suggestedQuestion:
      'Do you have brand guidelines or 2–3 reference websites whose look you like?',
    priority: 'medium',
    answeredPatterns: [
      /\b(?:brand guidelines|style guide|figma|design system|reference site|inspired by|like https?:\/\/)\b/i,
    ],
  },
  {
    id: 'website-integrations',
    projectType: 'website',
    category: 'constraint',
    label: 'Required integrations',
    explanation: 'CRM, analytics, booking, or newsletter embeds change backend and testing scope.',
    suggestedQuestion: 'Which third-party tools (CRM, analytics, forms, booking) must integrate?',
    priority: 'medium',
    answeredPatterns: [
      /\b(?:integrat(?:e|ion|ions)|HubSpot|Mailchimp|Calendly|Stripe|Google Analytics|GA4|Zapier|CRM|webhook|API)\b/i,
    ],
  },
  {
    id: 'website-payments',
    projectType: 'website',
    category: 'constraint',
    label: 'Payment requirements',
    explanation:
      'Payment gateways, taxes, and checkout compliance require explicit provider selection.',
    suggestedQuestion: 'Which payment provider, currencies, and checkout flow are required?',
    priority: 'high',
    applicableWhen: (text) =>
      /\b(?:payment|checkout|ecommerce|e-commerce|shop|store|cart|subscription|donate|donation|billing|sell online)\b/i.test(
        text,
      ),
    answeredPatterns: [/\b(?:Stripe|PayPal|Razorpay|Square|Shopify Payments|Apple Pay|UPI)\b/i],
  },
  {
    id: 'website-hosting',
    projectType: 'website',
    category: 'responsibility',
    label: 'Hosting responsibility',
    explanation: 'Deployment target determines build architecture, SSL, and ongoing ownership.',
    suggestedQuestion: 'Who will host the website, and which hosting platform should be used?',
    priority: 'medium',
    answeredPatterns: [
      /\b(?:host(?:ed|ing)?\s+(?:on|by|with)|Vercel|Netlify|Webflow|AWS|Cloudflare|WordPress\.com|client hosts)\b/i,
    ],
  },
  {
    id: 'website-domain',
    projectType: 'website',
    category: 'responsibility',
    label: 'Domain responsibility',
    explanation: 'DNS access and domain ownership must be confirmed prior to launch.',
    suggestedQuestion: 'Do you already own the domain name, and who will manage DNS cutover?',
    priority: 'low',
    answeredPatterns: [
      /\b(?:domain\s+(?:is\s+)?(?:owned|registered|ready)|registrar|Cloudflare DNS|GoDaddy|Namecheap|Route\s?53|client owns the domain)\b/i,
    ],
  },
  {
    id: 'website-deadline',
    projectType: 'website',
    category: 'timeline',
    label: 'Target deadline',
    explanation: 'A firm launch date is needed to plan milestones and review turnaround.',
    suggestedQuestion: 'What is the target launch date for the website?',
    priority: 'high',
    answeredPatterns: [/\b(?:launch(?:ing)?|deadline|due|deliver(?:y)?)\s+(?:by|on)\s+\S+/i],
    answeredByEntity: (entities) =>
      entities.some(
        (e) =>
          (e.type === 'date' && e.interpretationStatus === 'explicit') || e.type === 'duration',
      ),
  },
  {
    id: 'website-acceptance',
    projectType: 'website',
    category: 'deliverable',
    label: 'Acceptance criteria',
    explanation: 'Clear sign-off conditions prevent open-ended post-launch revisions.',
    suggestedQuestion:
      'What specific checks or deliverables define final acceptance and launch readiness?',
    priority: 'medium',
    answeredPatterns: [
      /\b(?:acceptance criteria|definition of done|sign-off|lighthouse|WCAG|browser support|approved when)\b/i,
    ],
  },
];
