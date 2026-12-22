import {
  ANSWER_COMMENT_MAX_LENGTH,
  ANSWER_SHARES_MAX,
  CHECK_EXCLUSIONS_MAX_LENGTH,
  MAX_RECIPIENTS,
  REQUEST_QUESTIONS_MAX,
} from '@gtp/shared';
import { MILLISECONDS_PER_DAY, MILLISECONDS_PER_HOUR, MILLISECONDS_PER_MINUTE } from './time.constants';

export const REQUEST_ID_PREFIX = 'req_';
export const REQUEST_ID_LENGTH = 20;
export const QUESTION_ID_PREFIX = 'q_';
export const QUESTION_ID_LENGTH = 24;
export const SHARE_CODE_BYTES = 8;
export const REQUEST_LIST_LIMIT = 50;
export const REQUEST_SEARCH_MAX_LENGTH = 100;

export const CHECK_STALE_MINUTES = 3;
export const CHECK_STALE_MS = CHECK_STALE_MINUTES * MILLISECONDS_PER_MINUTE;

export const DEFAULT_REQUESTER_NAME = 'A requester';

// Set far above normal use: they only stop one sender, or one inbox, being flooded.
export const REQUEST_SENDER_CAPS = [
  { limit: 30, windowMs: MILLISECONDS_PER_HOUR },
  { limit: 300, windowMs: MILLISECONDS_PER_DAY },
];
export const REQUEST_RECIPIENT_CAP = { limit: 10, windowMs: MILLISECONDS_PER_HOUR };

export const REQUEST_ERRORS = {
  questionRequired: 'A question and a valid subject email are required',
  subjectEmailRequired: 'A valid subject email is required',
  tooManyRecipients: `Send to at most ${MAX_RECIPIENTS} people at once.`,
  visibilityInvalid: 'isPublic must be true or false',
  titleInvalid: 'title must be text',
  notAnsweredYet: 'Only an answered question can be made public',
  notPublic: 'Make the answer public to share it',
  commentNotAnswered: 'A note can only be added to an answered question',
  commentInvalid: `A note must be text of at most ${ANSWER_COMMENT_MAX_LENGTH} characters`,
  questionNotFound: 'Question not found',
  questionNotAccepted: 'This question was not accepted, so it cannot be checked',
  questionCancelled: 'This question was cancelled, so it cannot be checked',
  cancelNotAllowed: 'This question can no longer be cancelled. It was answered, or its check has started.',
  cancelDeclined: 'This question was declined, so there is nothing to cancel.',
  alreadyCancelled: 'This question is already cancelled.',
  notYourQuestion: 'Only the person who asked can cancel this question',
  notYourRequest: 'Only the person who asked can add questions to this request',
  addClosed: 'This request is already finished. Ask a follow-up instead.',
  addAfterAccept: 'They already accepted your questions. You can ask another once the answer appears.',
  alreadyAsked: 'You already asked this question.',
  questionsTooMany: `A request can have up to ${REQUEST_QUESTIONS_MAX} questions.`,
  senderTooMany: 'You sent a lot of requests recently. Try again later.',
  recipientTooMany: 'This person got a lot of requests in the last hour. Try again later.',
  decisionsIncomplete: 'Mark every question as accepted or declined first',
  decisionsAlreadyMade: 'You already answered this request',
  decisionsLocked: 'Your choices can’t be changed now. A check has started or an answer was already shared.',
  createFailed: 'Could not create the request',
  screeningUnavailable: 'We couldn’t check your question right now, so nothing was sent. Try again in a moment.',
  chatWaiting: 'You already have a question waiting for this person. You can ask another once they answer.',
  blocked: 'This person isn’t accepting questions from you.',
  commitBeforeAnswer: 'Accept the request before it can be answered',
  analysisFailed: 'Could not complete the check',
  judgeUnavailable:
    'The service that reads the evidence is unavailable right now, so the check did not run. Nothing was decided about you. Try again in a few minutes.',
  checkAlreadyRunning: 'A check is already running for this question',
  exclusionsInvalid: `What to leave out must be text of at most ${CHECK_EXCLUSIONS_MAX_LENGTH} characters`,
  exclusionsNoteMissing: 'Wait for GTP’s note about what you left out, then run the check.',
  exclusionsNoteFailed: 'GTP couldn’t write the note about what you left out. Try again.',
  exclusionsUnclear: 'GTP can’t tell what to leave out. Name a topic, person or period, or clear the field.',
  exclusionsEverything: 'That leaves out all your records, so GTP would have nothing to check. Narrow it, or clear the field.',
  hideWhileChecking: 'A check is running in this chat. You can delete it once the check finishes.',
  checkInterrupted: 'The check was interrupted. Nothing was decided about you.',
  shareEmailInvalid: 'Enter a valid email address.',
  shareNotAnswered: 'Only an answered question can be shared.',
  shareSelf: 'You and they can already see this answer.',
  shareTooMany: `An answer can be shared with up to ${ANSWER_SHARES_MAX} people.`,
  shareNotAsker: 'Only the person who asked can ask to share this answer.',
  shareNotSubject: 'Only the person who answered can decide who sees it.',
  shareNotFound: 'No one with that email was asked to see this answer.',
  shareDeclined: 'They already declined sharing this answer with that person.',
  shareClosed: 'This answer can no longer be shared.',
  shareBlocked: 'This person isn’t accepting requests from you.',
  shareChanged: 'Who can see this answer just changed. Try again.',
  shareDecisionInvalid: 'approve must be true or false',
} as const;
