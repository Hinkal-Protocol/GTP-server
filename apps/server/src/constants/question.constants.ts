import {
  CHAT_ACTION,
  CHAT_FILE_TYPES,
  CHAT_FILES_MAX,
  IDEAS_PER_BATCH,
  QUESTION_MAX_LENGTH,
  REQUEST_QUESTIONS_MAX,
  SENT_STATUS_MAX_LENGTH,
} from '@gtp/shared';
import { MIN_CHARS_PER_TOKEN } from './gemini.constants';
import { MILLISECONDS_PER_MINUTE } from './time.constants';

const QUESTIONS_TEXT_TOKENS = Math.ceil((REQUEST_QUESTIONS_MAX * QUESTION_MAX_LENGTH) / MIN_CHARS_PER_TOKEN);
export const SHARPEN_MAX_TOKENS = 400 + QUESTIONS_TEXT_TOKENS;
export const ADDRESS_TO_YOU_MAX_TOKENS = 400 + QUESTIONS_TEXT_TOKENS;
export const SHARPEN_ADDED_PATTERN = /\[\[(.*?)\]\]/g;
export const SHARPEN_STRAY_MARKER = /\[\[|\]\]/g;
export const QUESTION_BREAK_PATTERN = /(?<=[?？؟])\s+/g;
const QUESTION_LABEL = String.raw`(?:q(?:uestion)?\s?\d{0,2}\s?[:.)]|\d{1,2}[.)]|[-•*])\s`;
export const LABELLED_QUESTIONS_PATTERN = new RegExp(String.raw`(?:^|[?？؟:]\s+)${QUESTION_LABEL}`, 'i');
export const LABEL_BREAK_PATTERN = new RegExp(String.raw`(?<=[?？؟])\s+(?=${QUESTION_LABEL})`, 'gi');

export const FOLLOW_UP_IDEAS = 2;
export const FOLLOW_UP_MAX_TOKENS = 300;
export const FOLLOW_UP_CONTEXT_QUESTIONS = 5;

export const OVERLAP_MAX_TOKENS = 200;

export const EXCLUSIONS_NOTE_MAX_TOKENS = 800;

export const UNDERSTAND_REPLY_TOKENS = 900;
export const UNDERSTAND_MAX_TOKENS =
  UNDERSTAND_REPLY_TOKENS + Math.ceil((2 * REQUEST_QUESTIONS_MAX * QUESTION_MAX_LENGTH) / MIN_CHARS_PER_TOKEN);
export const CHAT_COPY_MAX_TOKENS = 32_000;
export const CHAT_COPY_CHUNK_SIZE = 45;
export const CHAT_COPY_RETRIES = 2;
// Share of lines that must translate cleanly before a copy is saved; the rest stay in English.
export const CHAT_COPY_MIN_COVERAGE = 0.9;
export const CHAT_COPY_FAILURE_COOLDOWN_MS = 10 * MILLISECONDS_PER_MINUTE;
export const CHAT_COPY_LIMIT = 30;
export const CHAT_COPY_WINDOW_MS = 15 * MILLISECONDS_PER_MINUTE;
export const CHAT_COPY_TRACKED_CALLERS = 10_000;
export const CHAT_COPY_NOTES: Record<string, string> = {
  usageLimitReached: '{limit} is a dollar amount such as $40',
  usagePaygReady:
    '"pay as you go" is the billing option that charges for usage past the plan; {limit} is a dollar amount',
  turnOnPayg: 'button that turns on the "pay as you go" billing option',
  raiseLimit: 'button that raises the monthly spending limit',
  checkBlockedLimit: '{used} and {limit} are dollar amounts such as $38 and $40',
  blockedKeepPlan: '{plan} is a plan name such as Pro',
  suggested: 'badge on a question GTP reworded for the questioner',
  usingSuggestion: 'label above a question: the questioner chose the wording GTP suggested',
  keepingWording: 'label above a question: the questioner kept their own wording instead of the suggested one',
  questionDropped: 'label above a question the questioner chose not to ask',
  yourWording: 'badge on the question as the questioner wrote it',
  yourQuestion: "heading above the questioner's question",
  continue: 'button that moves on to the next step',
  cardExcluded: '{list} is a short phrase GTP wrote, such as "a colleague’s health"',
  cardExcludedOwn:
    '{name} is the questioner; {list} is the short phrase GTP shows them, written about the person, such as "their GitHub account"',
  cardExcludedYou: '{list} is a short phrase GTP wrote to the person, such as "your GitHub account"',
  cardHiddenCode:
    'stands in an answer where a key, reference code, card number or bank account was removed; keep the square brackets',
  exclusionsSees: 'small label above the exact line the questioner will see under each answer',
  cardNoteAdd: 'button that sends the person’s own note on an answer',
  cardNoteSave: 'button that saves the changed note',
  cardNoteEdit: 'button that opens the note for changes',
  cardNoteRemove: 'button that deletes the note',
  cardNoteEdited: 'small marker next to a note changed after it was first sent',
  keep: 'button that keeps the questions instead of cancelling them',
  adding: 'shown while questions are being added to a request',
  cancelling: 'shown while questions are being cancelled',
  readingFile: 'shown while GTP reads the one file the questioner attached',
  readingFiles: 'shown while GTP reads the files the questioner attached',
  noneOfThese: "the questioner's answer when none of the suggested questions fit",
  dropQuestion: 'button that removes this question from the ones to send',
  splitStep: 'progress through several questions reviewed one at a time',
  addPickedOne: 'button that adds the ticked suggested questions',
  addPickedMany: 'button that adds the ticked suggested questions',
  cancelledLabel: 'status under a question the questioner cancelled',
  rowAccepted: 'status of a question the person agreed to answer',
  rowDeclined: 'status of a question the person chose not to answer',
  cardDeclined: 'badge on a question the person chose not to answer',
  connectAccount: 'button that connects an account such as Gmail',
  connectAnother: 'button that connects one more account of the same kind',
  starting: 'shown on the button while the check starts',
  dataEmails: 'a kind of data in someone’s accounts, used in "won’t see your {data}"',
  dataSlack: 'a kind of data in someone’s accounts, used in "won’t see your {data}"',
  dataGithubActivity: 'a kind of data in someone’s accounts, used in "won’t see your {data}"',
  codeSent: 'followed by a "Change" link that changes the email',
  checkSpam: 'continued by the link "send a new code", which finishes the sentence',
  newCode: 'link that finishes the sentence "Didn’t get it? Check spam, or …"',
  newCodeIn: 'finishes the sentence "Didn’t get it? Check spam, or …"; {time} is a countdown like 0:42',
  sentManyChatOne: 'follows "Your questions have been sent to …", about one person',
  sentManyChatMany: 'follows "Your questions have been sent to …", about several people',
  savedAdded: 'status on a saved question already added to this chat',
  savedRemoveShort: 'tooltip of a button that removes a saved question',
  messageLabel: 'screen-reader name of the box where the questioner types',
  sendButton: 'button that sends the typed message',
  stopButton: 'button that stops GTP while it is reading the message',
  thinking: 'shown while GTP is working on a reply',
  closeLabel: 'button that closes an image preview',
  share: 'button that opens who can see an answer',
  sharePublic: 'status: the answer can be seen by anyone with the link',
  sharePrivate: 'status: only the questioner can see the answer',
  shareApproved: 'status of a person who can see the answer',
  stopped: 'GTP’s reply after the questioner stopped it reading their message',
  dataMeetings: 'a kind of data in someone’s accounts, used in "won’t see your {data}"',
  dataOr: 'ends a list of kinds of data, e.g. "emails, Slack messages or code"',
  answerDone: 'the check has finished',
  elapsedSeconds: 'a short duration: "s" is the shortest abbreviation for seconds in this language, as on a timer',
  elapsedMinutes:
    'a short duration: "m" and "s" are the shortest abbreviations for minutes and seconds in this language, as on a timer',
  cardFindingsOne: '{from} is an account name such as Gmail, or a list of them',
  cardFindingsMany: '{from} is an account name such as Gmail, or a list of them',
  cardAnd: 'ends a list of account names, e.g. "Gmail, Slack and GitHub"',
  cardUnreadOne: '{sources} is one account name such as Slack, which GTP could not read during the check',
  cardUnreadMany:
    '{sources} is a list of account names such as "Gmail and Slack", which GTP could not read during the check',
  askHeldOne: 'button that sends the question that was waiting',
  askHeldMany: 'button that sends the questions that were waiting',
  signIn: 'button',
  sendTo: 'button that sends the questions to the person',
  answerAccept: 'button that accepts a question',
  answerDecline: 'button that declines a question',
  answerBack: 'button that goes back to the accounts step',
  depthStandard: 'name of the option for a short answer that keeps names private',
  depthInDepth: 'name of the option for a fuller answer that can include names and figures',
};
export const UNDERSTAND_IDEAS = 4;
export const UNDERSTAND_IDEAS_MAX = IDEAS_PER_BATCH;
export const CHAT_TURN_MAX_LENGTH = (REQUEST_QUESTIONS_MAX + 1) * (QUESTION_MAX_LENGTH + SENT_STATUS_MAX_LENGTH);
export const UNDERSTAND_HISTORY_MAX_CHARS = 30_000;
export const REQUEST_CHAT_MAX_CHARS = 15_000;
// Prompt-only intent: a follow-up on this chat, shown to the questioner like a help answer.
export const UNDERSTAND_CHAT_INTENT = 'chat';
export const LONE_ACTIONS: string[] = [CHAT_ACTION.finish, CHAT_ACTION.show];
export const HELP_ANSWER_MAX_LENGTH = 900 + REQUEST_QUESTIONS_MAX * QUESTION_MAX_LENGTH;

export const ASKER_PROFILE_MAX_LENGTH = 400;
export const ASKER_PROFILE_MAX_TOKENS = 250;

export const PURPOSE_MAX_LENGTH = 300;
export const PURPOSE_MAX_TOKENS = 250;

export const FILE_IDEAS_MAX_TOKENS = 1200;
export const FILE_TEXT_MAX_LENGTH = 50_000;
// Each picture costs ~258 input tokens, and a deck can hold hundreds of logos and icons
export const FILE_IMAGES_MAX = 20;
export const FILE_UNZIPPED_MAX_BYTES = 50 * 1024 * 1024;
export const FILE_PARSE_TIMEOUT_MS = 10_000;
// Well above a real CV, deck or sheet; parsing one XML part can't be aborted midway, so its size is what bounds it
export const FILE_MAX_ZIP_ENTRIES = 2_000;
export const FILE_MAX_XML_ELEMENTS = 500_000;
export const FILE_MAX_TABLE_CELLS = 200_000;

export const CHAT_FILE_HEAD_BYTES = 1024;
const ZIP_SIGNATURE = [{ offset: 0, bytes: 'PK\x03\x04' }];
export const CHAT_FILE_SIGNATURES: Record<string, { offset: number; bytes: string }[]> = {
  [CHAT_FILE_TYPES.pdf]: [{ offset: 0, bytes: '%PDF' }],
  [CHAT_FILE_TYPES.png]: [{ offset: 0, bytes: '\x89PNG' }],
  [CHAT_FILE_TYPES.jpg]: [{ offset: 0, bytes: '\xff\xd8\xff' }],
  [CHAT_FILE_TYPES.webp]: [
    { offset: 0, bytes: 'RIFF' },
    { offset: 8, bytes: 'WEBP' },
  ],
  [CHAT_FILE_TYPES.heic]: [{ offset: 4, bytes: 'ftyp' }],
  [CHAT_FILE_TYPES.heif]: [{ offset: 4, bytes: 'ftyp' }],
  [CHAT_FILE_TYPES.rtf]: [{ offset: 0, bytes: '{\\rtf' }],
  [CHAT_FILE_TYPES.docx]: ZIP_SIGNATURE,
  [CHAT_FILE_TYPES.xlsx]: ZIP_SIGNATURE,
  [CHAT_FILE_TYPES.pptx]: ZIP_SIGNATURE,
  [CHAT_FILE_TYPES.odt]: ZIP_SIGNATURE,
  [CHAT_FILE_TYPES.ods]: ZIP_SIGNATURE,
  [CHAT_FILE_TYPES.odp]: ZIP_SIGNATURE,
};
export const FILE_CLAIMS_MAX = 20;
export const FILE_CLAIM_MAX_LENGTH = 200;
export const FILE_CLAIMS_MAX_TOKENS = 8000;
export const FILE_ID_BYTES = 16;
export const FILE_ID_PATTERN = /^[0-9a-f]{32}$/;
export const FILE_TYPE_UNREADABLE_ANSWER =
  "I can't read that type of file, so I can't suggest questions from it or have it checked. Attach a PDF, image, Office or text version.";
export const FILE_UNREADABLE_ANSWER = "I couldn't find anything in that file. What would you like to verify?";
export const UNDERSTAND_FAILED_ANSWER = "I couldn't read that message. Try sending it again.";

export const QUESTION_AI_LIMIT = 120;
export const QUESTION_AI_WINDOW_MS = 15 * MILLISECONDS_PER_MINUTE;
export const QUESTION_AI_TRACKED_CALLERS = 10_000;

export const QUESTION_ERRORS = {
  required: 'Type a question first.',
  tooLong: 'That question is too long. Keep it to one question.',
  tooMany: 'Too many messages in a short time. Wait a few minutes and try again.',
  files: `You can attach up to ${CHAT_FILES_MAX} files, 10 MB in total.`,
  fileUnreadable: 'GTP found nothing in that file, so it can’t be sent with the question.',
  filesUnreadable: 'GTP found nothing in their files, so they can’t be sent with the questions.',
  fileNotFound: 'That file was not found.',
  fileMissing: 'That file was not found, so it can’t be sent with the question.',
  filesMissing: 'Their files were not found, so they can’t be sent with the questions.',
  questionUnreadable: 'GTP can’t make sense of that question, so it can’t be sent. Reword it or remove it.',
  questionsUnreadable: 'GTP can’t make sense of those questions, so they can’t be sent. Reword or remove them.',
  questionSecret:
    'GTP never asks for passwords, keys or other secrets, so that question can’t be sent. Reword it or remove it.',
  questionsSecret:
    'GTP never asks for passwords, keys or other secrets, so those questions can’t be sent. Reword or remove them.',
  language: 'That language isn’t supported.',
  copyUnavailable: 'The chat isn’t available in that language right now.',
};
