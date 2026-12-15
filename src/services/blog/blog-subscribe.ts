import { BrevoEmailService } from '@/API';
import { BLOG_SUBSCRIBED_URL, BREVO_BLOG_LIST_ID, BREVO_BLOG_TEMPLATE_ID } from '@/constants';

export const requestBlogSubscription = (email: string): Promise<void> =>
  new BrevoEmailService().confirmSubscription(email, BREVO_BLOG_LIST_ID, BREVO_BLOG_TEMPLATE_ID, BLOG_SUBSCRIBED_URL);
