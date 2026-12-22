import { SETTINGS_QUERY_PARAM, WEB_ORIGIN } from '@gtp/shared';

// Tokens go in the fragment, which browsers never send to a server or in a Referer.
export const inviteUrl = (token: string): string => `${WEB_ORIGIN}/invite#${token}`;

export const joinUrl = (token: string): string => `${WEB_ORIGIN}/join#${token}`;

export const teamInviteUrl = (token: string): string => `${WEB_ORIGIN}/team-invite#${token}`;

export const answerResultUrl = (requestId: string, questionId: string): string =>
  `${WEB_ORIGIN}/result/${requestId}/${questionId}`;

export const answerUrl = (requestId: string): string => `${WEB_ORIGIN}/answer/${requestId}`;

export const shareUrl = (code: string): string => `${WEB_ORIGIN}/r/${code}`;

export const askedUrl = (requestId: string): string => `${WEB_ORIGIN}/asked/${requestId}`;

export const pricingUrl = (): string => `${WEB_ORIGIN}/pricing`;

export const billingSettingsUrl = (): string => `${WEB_ORIGIN}/ask/compose?${SETTINGS_QUERY_PARAM}=billing`;

export const askComposeUrl = (): string => `${WEB_ORIGIN}/ask/compose`;

export const checkoutReturnUrl = (kind: string): string =>
  `${WEB_ORIGIN}/checkout/${kind}?session_id={CHECKOUT_SESSION_ID}`;
