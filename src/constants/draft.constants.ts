export const DRAFT_ID_PATTERN = /^[\w-]{1,64}$/;
export const DRAFT_TITLE_MAX = 300;
export const DRAFT_EMAIL_MAX = 320;
// Stays under JSON_BODY_LIMIT with room for the rest of the body.
export const DRAFT_EVENTS_MAX_BYTES = 200_000;

export const DRAFT_ERRORS = {
  invalid: 'That draft is not valid.',
  tooLarge: 'This draft is too long to save.',
} as const;
