import { FREE_CHECKS, PLAN_PRICE_USD } from './billing.constants.ts';

export const pageTitle = (name: string): string => `${name} · AskGTP`;

export const PAGE_HEADS: Record<string, { title: string; description: string }> = {
  '/': {
    title: 'AskGTP · Global Trust Protocol',
    description:
      'AskGTP (Global Trust Protocol) lets you verify what you need to know about someone, without accessing their personal data.',
  },
  '/pricing': {
    title: pageTitle('Pricing'),
    description: `Start with about ${FREE_CHECKS} free checks, then pay as you go or choose Personal at $${PLAN_PRICE_USD.personal}, Pro at $${PLAN_PRICE_USD.pro} or Team at $${PLAN_PRICE_USD.team} a month. Answering is free.`,
  },
  '/enterprise': {
    title: pageTitle('Enterprise API access'),
    description:
      'Request API access to GTP. Tell us what you want to verify and where it happens in your flow, and we’ll work with your team to fit GTP in.',
  },
  '/contact': {
    title: pageTitle('Contact'),
    description: 'Reach the GTP team by email or on Discord.',
  },
  '/blog': {
    title: pageTitle('Blog'),
    description: 'Customer stories, explainers and guides from the team building GTP.',
  },
  '/privacy': {
    title: pageTitle('Privacy Policy'),
    description: 'What data GTP collects, how we use and share it, and the choices you have.',
  },
  '/terms': {
    title: pageTitle('Terms of Service'),
    description: 'The terms that govern your use of GTP, including the website, web app and API.',
  },
};
