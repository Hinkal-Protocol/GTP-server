import {
  ENTERPRISE_TIMELINES,
  ENTERPRISE_VOLUMES,
  type EnterpriseOption,
  type EnterpriseRequestBody,
} from '@gtp/shared';
import { ENTERPRISE_NOT_GIVEN, ENTERPRISE_REQUEST_TO } from '@/constants';
import { sendEmail } from '@/functions/mail';
import { firstNameOf } from '@/functions/utils';
import type { EmailField } from '@/types';

const WEB_SCHEME = /^https?:\/\//i;

const notGiven = (label: string): EmailField => ({ label, value: ENTERPRISE_NOT_GIVEN, muted: true });

const optionField = <T extends string>(
  label: string,
  options: readonly EnterpriseOption<T>[],
  value: T | null,
): EmailField => {
  const chosen = options.find((option) => option.value === value)?.label;
  return chosen ? { label, value: chosen } : notGiven(label);
};

const websiteField = (website: string): EmailField => {
  if (!website) return notGiven('Website');
  return {
    label: 'Website',
    value: website.replace(WEB_SCHEME, '').replace(/\/$/, ''),
    href: WEB_SCHEME.test(website) ? website : `https://${website}`,
  };
};

export const sendEnterpriseRequest = async (request: EnterpriseRequestBody): Promise<void> => {
  const { name, email, company, website, useCase, volume, timeline } = request;
  const first = firstNameOf(name);

  await sendEmail(ENTERPRISE_REQUEST_TO, `API access request from ${company}`, {
    preheader: `${name} at ${company} wants to use the GTP API.`,
    kicker: 'API access request',
    title: `${company} wants to use the GTP API`,
    paragraphs: [`Reply to ${first} to talk through their flow.`],
    fields: [
      { label: 'Name', value: name },
      { label: 'Work email', value: email, href: `mailto:${email}` },
      { label: 'Company', value: company },
      websiteField(website),
      optionField('Checks per month', ENTERPRISE_VOLUMES, volume),
      optionField('When they need it', ENTERPRISE_TIMELINES, timeline),
      { label: 'What they’d use it for', value: useCase },
    ],
    cta: { label: `Reply to ${first}`, url: `mailto:${email}?subject=${encodeURIComponent('GTP API access')}` },
  });
};
