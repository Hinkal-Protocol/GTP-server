import type { AskChatState } from './ask.types';

// An unsent chat, saved for its owner only.
export interface DraftBody {
  title: string;
  chat: AskChatState;
  requesterEmail: string;
  subjectEmail?: string;
  revision: number;
}

export interface DraftRecord extends DraftBody {
  id: string;
  updatedAt: string;
}
