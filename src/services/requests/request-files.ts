import { randomBytes } from 'node:crypto';
import { trusted } from 'mongoose';
import type { ChatFileInput, RequestFileMeta } from '@gtp/shared';
import { Gemini, readRequestFileBytes, saveRequestFileBytes } from '@/API';
import {
  FILE_CLAIM_MAX_LENGTH,
  FILE_CLAIMS_MAX,
  FILE_CLAIMS_MAX_TOKENS,
  FILE_CLAIMS_PROMPT,
  FILE_ID_BYTES,
  GEMINI_MODEL,
} from '@/constants';
import { PredicateUnavailableError } from '@/errors';
import { sha256 } from '@/functions/crypto/hash';
import { isReadableFile, Logger } from '@/functions/utils';
import { RequestFileModel, RequestModel } from '@/models';
import type {
  FileReading,
  QuestionDocumentRecord,
  RequestDocument,
  RequestFileDocument,
  StoredRequestFile,
} from '@/types';
import { askAboutFiles, readFilesForModel } from '../questions/file-content';
import { type ChatOwner, sentFilter } from './requests';

export interface PreparedDocument {
  document: QuestionDocumentRecord;
  files: RequestFileDocument[];
}

const fileText = (value: unknown): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, FILE_CLAIM_MAX_LENGTH) : '';

const readingFrom = (reply: string): FileReading => {
  const { claims, shows } = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as {
    claims?: unknown;
    shows?: unknown;
  };
  return {
    claims: (Array.isArray(claims) ? claims : []).map(fileText).filter(Boolean).slice(0, FILE_CLAIMS_MAX),
    shows: fileText(shows),
  };
};

const isUsable = ({ claims, shows }: FileReading): boolean => claims.length > 0 || Boolean(shows);

const readFiles = async (question: string, files: ChatFileInput[]): Promise<FileReading> => {
  try {
    const read = await readFilesForModel(files);
    const reply = await askAboutFiles(read, (sections, attached) =>
      new Gemini().chat({
        model: GEMINI_MODEL,
        feature: 'file-claims',
        max_tokens: FILE_CLAIMS_MAX_TOKENS,
        system: FILE_CLAIMS_PROMPT,
        content: `QUESTION: ${question}\n\nFILES:\n${sections.join('\n\n')}`,
        files: attached,
        json: true,
      }),
    );
    return readingFrom(reply);
  } catch (error) {
    Logger.error(
      'Listing the claims in a file to verify failed:',
      error instanceof SyntaxError ? 'invalid JSON' : error,
    );
    throw new PredicateUnavailableError();
  }
};

export const hasUsableFiles = (question: string, files: ChatFileInput[]): Promise<boolean> =>
  readFiles(question, files).then(isUsable, () => true);

const storedFile = ({ name, mimeType, data }: ChatFileInput): RequestFileDocument => {
  const bytes = Buffer.from(data, 'base64');
  return {
    fileId: randomBytes(FILE_ID_BYTES).toString('hex'),
    name,
    mimeType,
    size: bytes.length,
    sha256: sha256(bytes),
    data: bytes,
    createdAt: new Date(),
  };
};

const fileMeta = ({ fileId, name, mimeType, size, sha256: hash }: RequestFileDocument): RequestFileMeta => ({
  fileId,
  name,
  mimeType,
  size,
  sha256: hash,
});

const asChatFile = ({ name, mimeType, data }: RequestFileDocument): ChatFileInput => ({
  name,
  mimeType,
  data: Buffer.from(data).toString('base64'),
});

export const prepareDocument = async (
  question: string,
  files: ChatFileInput[],
  uploaded: RequestFileDocument[] = [],
): Promise<PreparedDocument | null> => {
  const readable = files.filter(isReadableFile);
  if (!readable.length && !uploaded.length) return null;
  const reading = await readFiles(question, [...uploaded.map(asChatFile), ...readable]);
  if (!isUsable(reading)) return null;
  const { claims, shows } = reading;
  const stored = readable.map(storedFile);
  return {
    document: { files: [...uploaded, ...stored].map(fileMeta), claims, ...(shows && { shows }) },
    files: stored,
  };
};

const storeFiles = async (files: RequestFileDocument[]): Promise<void> => {
  await Promise.all(files.map(({ fileId, data }) => saveRequestFileBytes(fileId, data)));
  await RequestFileModel.insertMany(files.map(({ data: _data, ...meta }) => meta));
};

const withData = async (file: StoredRequestFile): Promise<RequestFileDocument> => ({
  ...file,
  data: await readRequestFileBytes(file.fileId),
});

export const saveUploadedFile = async (owner: string, file: ChatFileInput): Promise<string> => {
  const stored = { ...storedFile(file), owner };
  await storeFiles([stored]);
  return stored.fileId;
};

const sentFileIdsOf = async (asker: ChatOwner | undefined, fileIds: string[]): Promise<string[]> => {
  if (!asker || !fileIds.length) return [];
  const requests = await RequestModel.find(
    {
      ...sentFilter(asker),
      'questions.document.files.fileId': trusted({ $in: fileIds }),
    },
    { 'questions.document.files.fileId': 1 },
  ).lean();
  const sent = requests.flatMap((request) =>
    request.questions.flatMap((question) => question.document?.files.map((file) => file.fileId) ?? []),
  );
  return fileIds.filter((fileId) => sent.includes(fileId));
};

export const foundFilesOf = async (
  owner: string | null,
  fileIds: string[],
  asker?: ChatOwner,
): Promise<StoredRequestFile[]> => {
  if (!fileIds.length) return [];
  const owned = owner
    ? await RequestFileModel.find({ fileId: trusted({ $in: fileIds }), owner }).lean<StoredRequestFile[]>()
    : [];
  const sentIds = await sentFileIdsOf(
    asker,
    fileIds.filter((fileId) => !owned.some((file) => file.fileId === fileId)),
  );
  const sent = sentIds.length
    ? await RequestFileModel.find({ fileId: trusted({ $in: sentIds }) }).lean<StoredRequestFile[]>()
    : [];
  return [...owned, ...sent];
};

export const loadedFilesOf = async (found: StoredRequestFile[]): Promise<Map<string, RequestFileDocument>> => {
  const loaded = await Promise.all(found.map(withData));
  return new Map(loaded.map((file) => [file.fileId, file]));
};

export const uploadedFilesOf = async (
  owner: string | null,
  fileIds: string[],
): Promise<Map<string, RequestFileDocument> | null> => {
  const found = await foundFilesOf(owner, fileIds);
  if (!fileIds.every((fileId) => found.some((file) => file.fileId === fileId))) return null;
  return loadedFilesOf(found);
};

export const fileHashesOf = async (fileIds: string[]): Promise<Map<string, string>> => {
  if (!fileIds.length) return new Map();
  const files = await RequestFileModel.find({ fileId: trusted({ $in: fileIds }) }).lean<StoredRequestFile[]>();
  return new Map(files.map((file) => [file.fileId, file.sha256]));
};

export const uploadedChatFiles = async (owner: string | null, fileIds: string[]): Promise<ChatFileInput[]> => {
  const uploaded = await uploadedFilesOf(owner, fileIds);
  return uploaded ? fileIds.flatMap((fileId) => uploaded.get(fileId) ?? []).map(asChatFile) : [];
};

export const saveRequestFiles = async (files: RequestFileDocument[]): Promise<void> => {
  if (files.length) await storeFiles(files);
};

export const requestFileOf = async (found: RequestDocument, fileId: string): Promise<RequestFileDocument | null> => {
  const listed = found.questions.some((question) => question.document?.files.some((file) => file.fileId === fileId));
  if (!listed) return null;
  const file = await RequestFileModel.findOne({ fileId }).lean<StoredRequestFile>();
  return file ? withData(file) : null;
};
