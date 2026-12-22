export enum HttpStatus {
  Ok = 200,
  Created = 201,
  Accepted = 202,
  MovedPermanently = 301,
  BadRequest = 400,
  Unauthorized = 401,
  PaymentRequired = 402,
  Forbidden = 403,
  NotFound = 404,
  Conflict = 409,
  PayloadTooLarge = 413,
  UnprocessableEntity = 422,
  TooManyRequests = 429,
  ServerError = 500,
  BadGateway = 502,
  ServiceUnavailable = 503,
}

export const VERIFIED_EMAIL_HEADER = 'x-verified-email';

export const API_ERROR_CODES = {
  emailUnverified: 'email_unverified',
  undeliverable: 'undeliverable',
  questionCancelled: 'question_cancelled',
  usageExhausted: 'usage_exhausted',
  askerOutOfUsage: 'asker_out_of_usage',
  answererOutOfUsage: 'answerer_out_of_usage',
  answererTeamOutOfUsage: 'answerer_team_out_of_usage',
  ipUsageLimit: 'ip_usage_limit',
  alreadySubscribed: 'already_subscribed',
  teamPlanEnded: 'team_plan_ended',
  notTeamMember: 'not_team_member',
  paygCardNeeded: 'payg_card_needed',
  paygUnpaid: 'payg_unpaid',
  exclusionsUnclear: 'exclusions_unclear',
  exclusionsEverything: 'exclusions_everything',
  recipientBlocked: 'recipient_blocked',
} as const;
