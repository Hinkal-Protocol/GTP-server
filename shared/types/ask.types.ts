import type { SharpenedQuestion } from './api.types';

export enum ChatFileKind {
  Image = 'image',
  Pdf = 'pdf',
  Sheet = 'sheet',
  Slides = 'slides',
  Doc = 'doc',
  File = 'file',
}

export interface ChatFile {
  id: string;
  name: string;
  kind: ChatFileKind;
  size: number;
  url?: string;
}

export enum WordingPick {
  Use = 'use',
  Keep = 'keep',
  Drop = 'drop',
}

export type AskContent =
  | { type: 'said'; text: string; lines?: string[]; files?: ChatFile[] }
  | { type: 'reply'; text: string; list?: string[]; note?: string; gone?: string[]; generated?: boolean }
  | {
      type: 'suggestion';
      questionId: string;
      asked: string;
      text: string;
      sharpened: SharpenedQuestion;
      picked?: WordingPick;
    }
  | { type: 'offTopic'; text?: string }
  | { type: 'split'; parts: string[]; clear: number }
  | { type: 'ideas'; lead: string; ideas: string[]; files?: Record<string, ChatFile[]> }
  | { type: 'cancel'; text: string; targets: AskCancelTarget[] }
  | {
      type: 'review';
      questions: string[];
      files?: ChatFile[][];
      to?: string;
      adding?: boolean;
      confirm?: boolean;
      checking?: boolean;
      blocked?: boolean;
      explained?: boolean;
      same?: boolean;
      over?: number;
      removed?: string[];
    }
  | { type: 'notSent'; reason: string }
  | { type: 'usage'; anonymous: boolean; unread?: AskUnread };

export interface AskCancelTarget {
  requestId: string;
  questionId: string;
  question: string;
  label?: string;
}

export interface AskChatMessage {
  id: string;
  from: 'asker' | 'gtp';
  at: string;
  language?: string;
  content: AskContent;
}

export interface AskQuestion {
  id: string;
  text: string;
  asked: string;
  language?: string;
  files?: ChatFile[];
}

export interface AskDroppedQuestion extends AskQuestion {
  position?: number;
}

export interface AskDraftQuestion extends AskQuestion {
  typed?: string;
  sharpened?: SharpenedQuestion;
  batch?: string;
  announced?: boolean;
}

export interface AskWork {
  parts: AskDraftQuestion[];
  at: number;
}

export interface AskRecipient {
  email: string;
  name?: string;
  others?: string[];
  names?: Record<string, string>;
}

export interface AskRecipients {
  chosen: AskRecipient | null;
  noted: { email: string; others?: string[] } | null;
}

export interface AskIdeasOffer {
  messageId: string;
  ideas: string[];
  more?: number;
  fresh?: boolean;
}

export interface AskUnread {
  id: string;
  text: string;
  files?: ChatFile[];
  queued?: number;
}

export interface AskChatState {
  transcript: AskChatMessage[];
  questions: AskQuestion[];
  work: AskWork | null;
  recipients: AskRecipients;
  dropped: AskDroppedQuestion[];
  ideas: AskIdeasOffer | null;
  cancelOffer: { messageId: string; targets: AskCancelTarget[]; confirmed?: boolean } | null;
  reading: AskUnread | null;
  held: string[];
  heldFiles?: Record<string, ChatFile[]>;
  blocked?: string[];
  keptOverlaps?: string[];
  heldReviewed?: string[];
  sharedFiles?: ChatFile[];
  storedFiles: Record<string, string>;
  confirmedKey: string;
  announcedKey: string;
}
