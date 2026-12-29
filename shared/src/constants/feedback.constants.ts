export const FEEDBACK_KIND = {
  // GTP chat message
  reply: 'reply',
  // answer rated by the questioner
  answer: 'answer',
  // answer rated by the person who answered
  report: 'report',
} as const;

// Shorter notes say too little to act on.
export const FEEDBACK_NOTE_MIN = 10;

export const FEEDBACK_CHAT_MAX = 10;

export const FEEDBACK_RATING = {
  like: 'like',
  dislike: 'dislike',
} as const;
