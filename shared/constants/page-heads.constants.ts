export const pageTitle = (name: string): string => `${name} · AskGTP`;

export const PAGE_HEADS: Record<string, { title: string; description: string }> = {
  '/pricing': {
    title: pageTitle('Pricing'),
    description:
      'Start with free checks, then pay as you go or choose a monthly plan for yourself or your team. Answering is free.',
  },
  '/enterprise': {
    title: pageTitle('Enterprise API access'),
    description:
      'Request API access to GTP. Tell us what you want to verify and where it happens in your flow, and we’ll work with your team to fit GTP in.',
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
