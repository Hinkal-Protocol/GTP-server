import { BrevoEmailService } from '@/API';
import { FROM_NAME, FROM_NAME_VIA } from '@/constants';
import type { EmailContent } from '@/types';
import { renderEmail } from './renderEmail';

export const sendEmail = async (
  to: string,
  subject: string,
  content: EmailContent,
  onBehalfOf?: string,
): Promise<string> => {
  const { html, text } = renderEmail(content);
  const fromName = onBehalfOf ? FROM_NAME_VIA(onBehalfOf) : FROM_NAME;
  return new BrevoEmailService().sendOne(to, subject, html, text, fromName);
};
