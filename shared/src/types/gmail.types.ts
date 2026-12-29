import type { GMAIL_FILE_TYPES } from '../constants';

export interface GmailPart {
  mimeType?: string;
  filename?: string;
  body?: { data?: string; attachmentId?: string; size?: number };
  parts?: GmailPart[];
  headers?: Array<{ name: string; value: string }>;
}

export interface GmailMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  internalDate?: string;
  snippet?: string;
  payload?: GmailPart;
}

export interface GmailList {
  messages?: Array<{ id: string }>;
  nextPageToken?: string;
}

export interface GmailAttachment {
  data?: string;
  size?: number;
}

export interface GmailProfile {
  emailAddress?: string;
}

export type GmailFileType = keyof typeof GMAIL_FILE_TYPES;

export interface GmailFilePart {
  attachmentId: string;
  filename: string;
  size: number;
  type: GmailFileType | 'image';
}
