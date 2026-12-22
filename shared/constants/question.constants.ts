export const SHARPEN_KIND = {
  clear: 'clear',
  suggestion: 'suggestion',
  offTopic: 'off_topic',
  multiple: 'multiple',
  failed: 'failed',
  outOfUsage: 'out_of_usage',
  ipUsageLimit: 'ip_usage_limit',
};

export const MESSAGE_INTENT = {
  question: 'question',
  situation: 'situation',
  help: 'help',
  action: 'action',
  offTopic: 'off_topic',
} as const;

// Things a questioner can ask GTP to do in the chat by typing instead of clicking.
export const CHAT_ACTION = {
  add: 'add', // pick offered ideas
  remove: 'remove', // drop chosen questions not sent yet
  edit: 'edit', // reword a question not sent yet
  finish: 'finish', // done adding questions
  subject: 'subject', // who the questions are for
  resend: 'resend', // ask questions from an earlier round again
  cancel: 'cancel', // withdraw sent questions not answered yet
  show: 'show',
} as const;

export const SHARED_FILES_LEAD = 'Shared ';

export const QUESTION_MAX_LENGTH = 500;
export const IDEAS_PER_BATCH = 8;
export const IDEAS_QUEUE_MAX = 40;
export const REQUEST_QUESTIONS_MAX = 20;
export const QUESTION_IDS_SEPARATOR = ',';

export const DECLINE_NOTE_MAX_LENGTH = 280;
export const CHECK_EXCLUSIONS_MAX_LENGTH = 280;
export const CHECK_EXCLUSIONS_NOTE_MAX_LENGTH = 200;
export const ANSWER_COMMENT_MAX_LENGTH = 500;
export const SENT_STATUS_MAX_LENGTH = 500;

export const CHAT_FILE_TYPES = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  rtf: 'application/rtf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
} as const;

export const CHAT_FILE_OTHER_TYPE = 'application/octet-stream';

export const CHAT_FILES_MAX = 5;
export const CHAT_FILES_MAX_BYTES = 10 * 1024 * 1024;
export const FILE_NAME_MAX_LENGTH = 200;

export const UNDO_SEND_MS = 5000;
