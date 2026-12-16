import { randomUUID } from 'node:crypto';
import { FROM_EMAIL } from '@gtp/shared';
import { Logger } from '@/functions/utils';
import {
  BREVO_API_KEY,
  BREVO_DOI_ENDPOINT,
  BREVO_ENDPOINT,
  BREVO_EVENTS_ENDPOINT,
  EMAIL_THREAD_HEADER,
  MAIL_ERROR_EVENT,
  MAIL_EVENT_CHECK_LIMIT,
  MAIL_NOT_DELIVERED,
  MAIL_QUEUED,
} from '@/constants';

export class BrevoEmailService {
  async sendOne(
    recipientEmail: string,
    subject: string,
    htmlContent: string,
    textContent: string,
    fromName: string,
  ): Promise<void> {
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

    await this.warnIfUndelivered(recipientEmail, messageId);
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

  private async warnIfUndelivered(recipientEmail: string, messageId: string): Promise<void> {
    try {
      const url = `${BREVO_EVENTS_ENDPOINT}?limit=${MAIL_EVENT_CHECK_LIMIT}&email=${encodeURIComponent(recipientEmail)}`;
      const response = await fetch(url, { headers: { 'api-key': BREVO_API_KEY, accept: 'application/json' } });
      if (!response.ok) return;

      const payload = (await response.json()) as { events?: Array<{ event?: string }> };
      const failure = payload.events?.find((entry) => entry.event === MAIL_ERROR_EVENT);
      if (failure) Logger.error(MAIL_NOT_DELIVERED, messageId);
    } catch {
      // eslint-disable-next-line no-useless-return
      return;
    }
  }
}
