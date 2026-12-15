import { BrevoEmailService } from '@/API';
import type { EmailContent } from '@/types';
import { renderEmail } from './renderEmail';

export const sendEmail = async (to: string, subject: string, content: EmailContent): Promise<void> => {
  const { html, text } = renderEmail(content);
  await new BrevoEmailService().sendOne(to, subject, html, text);
};
