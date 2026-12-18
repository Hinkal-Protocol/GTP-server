import { randomUUID } from 'node:crypto';
import { FROM_EMAIL } from '@gtp/shared';
import { Logger } from '@/functions/utils';
import { BREVO_API_KEY, BREVO_DOI_ENDPOINT, BREVO_ENDPOINT, EMAIL_THREAD_HEADER, MAIL_QUEUED } from '@/constants';

export class BrevoEmailService {
  async sendOne(
    recipientEmail: string,
    subject: string,
    htmlContent: string,
    textContent: string,
    fromName: string,
  ): Promise<string> {
    const response = await fetch(BREVO_ENDPOINT, {
      method: 'POST',
      headers: {
        'api-key': BREVO_API_KEY,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { email: FROM_EMAIL, name: fromName },
        to: [{ email: recipientEmail }],
        subject,
        htmlContent,
        textContent,
        headers: { [EMAIL_THREAD_HEADER]: randomUUID() },
      }),
    });

    if (!response.ok) {
      throw new Error(`Brevo rejected the message (${response.status}): ${await response.text()}`);
    }

    const accepted = (await response.json().catch(() => ({}))) as { messageId?: string };
    const messageId = accepted.messageId ?? '';
    Logger.log(MAIL_QUEUED, messageId);
    return messageId;
  }

  async confirmSubscription(email: string, listId: number, templateId: number, redirectionUrl: string): Promise<void> {
    const response = await fetch(BREVO_DOI_ENDPOINT, {
      method: 'POST',
      headers: {
        'api-key': BREVO_API_KEY,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({ email, includeListIds: [listId], templateId, redirectionUrl }),
    });

    if (!response.ok) {
      throw new Error(`Brevo rejected the subscription (${response.status}): ${await response.text()}`);
    }
  }
}
