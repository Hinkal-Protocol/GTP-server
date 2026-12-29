import {
  CHAT_FILE_OTHER_TYPE,
  CHAT_FILE_TYPES,
  CHAT_FILES_MAX,
  CHAT_FILES_MAX_BYTES,
  type ChatFileInput,
  cleanFileName,
} from '@gtp/shared';
import { CHAT_FILE_HEAD_BYTES, CHAT_FILE_SIGNATURES, FILE_ID_PATTERN } from '@/constants/question.constants';

const CHAT_FILE_MIME_TYPES: string[] = Object.values(CHAT_FILE_TYPES);

const startsAsDeclared = (mimeType: string, data: string): boolean => {
  const head = Buffer.from(data.slice(0, Math.ceil(CHAT_FILE_HEAD_BYTES / 3) * 4), 'base64');
  if (mimeType.startsWith('text/')) return !head.includes(0);
  const signatures = CHAT_FILE_SIGNATURES[mimeType] ?? [];
  return (
    signatures.length > 0 &&
    signatures.every(({ offset, bytes }) => head.toString('latin1', offset, offset + bytes.length) === bytes)
  );
};

const isFileInput = (file: unknown): file is ChatFileInput => {
  const { name, mimeType, data } = (file ?? {}) as Partial<ChatFileInput>;
  return typeof name === 'string' && typeof data === 'string' && typeof mimeType === 'string';
};

const declaredType = ({ mimeType, data }: ChatFileInput): string =>
  CHAT_FILE_MIME_TYPES.includes(mimeType) && startsAsDeclared(mimeType, data) ? mimeType : CHAT_FILE_OTHER_TYPE;

export const questionWithFile = (question: string, claims: string[] = [], shows = ''): string =>
  [
    question,
    shows && `THE FILE SENT WITH IT SHOWS: ${shows}`,
    claims.length > 0 && `CLAIMS TO CHECK:\n${claims.map((claim) => `- ${claim}`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n');

export const isReadableFile = (file: ChatFileInput): boolean => file.mimeType !== CHAT_FILE_OTHER_TYPE;

export const chatFiles = (value: unknown): ChatFileInput[] | null => {
  const files: unknown[] = Array.isArray(value) ? value : [];
  if (files.length > CHAT_FILES_MAX || !files.every(isFileInput)) return null;
  const bytes = files.reduce((total, file) => total + Buffer.byteLength(file.data, 'base64'), 0);
  if (bytes > CHAT_FILES_MAX_BYTES) return null;
  return files.map((file) => ({ name: cleanFileName(file.name), mimeType: declaredType(file), data: file.data }));
};

export const fileIdsOf = (value: unknown): string[] | null => {
  if (value === undefined) return [];
  const ids: unknown[] = Array.isArray(value) ? value : [];
  if (!ids.length || ids.length > CHAT_FILES_MAX) return null;
  return ids.every((id) => typeof id === 'string' && FILE_ID_PATTERN.test(id)) ? (ids as string[]) : null;
};
