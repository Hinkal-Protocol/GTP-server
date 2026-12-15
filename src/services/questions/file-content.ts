import { CHAT_FILE_TYPES, type ChatFileInput } from '@gtp/shared';
import { type OfficeError, OfficeErrorType, type SupportedFileType } from 'officeparser';
import { isReadableFile, Logger, officeText } from '@/functions/utils';
import { FILE_TEXT_MAX_LENGTH } from '@/constants';
import type { GeminiFile } from '@/types';

interface FileSection {
  name: string;
  body: string;
  images: GeminiFile[];
}

export interface FilesForModel {
  sections: FileSection[];
  attached: GeminiFile[];
  images: GeminiFile[];
}

const isAttached = (file: ChatFileInput): boolean =>
  file.mimeType === CHAT_FILE_TYPES.pdf || file.mimeType.startsWith('image/');

const fileText = async (file: ChatFileInput, images: GeminiFile[]): Promise<string> => {
  const data = Buffer.from(file.data, 'base64');
  if (file.mimeType.startsWith('text/')) return data.toString('utf8');
  const fileType = Object.entries(CHAT_FILE_TYPES).find(([, mimeType]) => mimeType === file.mimeType)?.[0];
  // Pictures count toward the unzip limit, so a file too big with them is still read as text alone.
  return officeText(data, fileType as SupportedFileType, images).catch((error: OfficeError) => {
    if (error.officeIssue?.code !== OfficeErrorType.ZIP_SIZE_LIMIT_EXCEEDED) throw error;
    return officeText(data, fileType as SupportedFileType);
  });
};

const fileSection = async (file: ChatFileInput, index: number): Promise<FileSection> => {
  const name = `${index + 1}. ${file.name}`;
  if (!isReadableFile(file)) return { name, body: ' (a type GTP can’t read)', images: [] };
  if (isAttached(file)) return { name, body: ' (attached)', images: [] };
  const images: GeminiFile[] = [];
  try {
    return { name, body: `:\n${(await fileText(file, images)).slice(0, FILE_TEXT_MAX_LENGTH)}`, images };
  } catch (error) {
    Logger.error('Reading a shared file failed:', error);
    return { name, body: ' (could not be read)', images: [] };
  }
};

export const readFilesForModel = async (files: ChatFileInput[]): Promise<FilesForModel> => {
  const sections = await Promise.all(files.map(fileSection));
  return {
    sections,
    attached: files
      .filter((file) => isReadableFile(file) && isAttached(file))
      .map(({ mimeType, data }) => ({ mimeType, data })),
    images: sections.flatMap((section) => section.images),
  };
};

const sectionText = ({ name, body, images }: FileSection, withImages: boolean): string =>
  `${name}${withImages && images.length > 0 ? ` (${images.length} pictures attached)` : ''}${body}`;

// A picture Gemini can't read fails the whole request, so the files are asked about again as text alone.
export const askAboutFiles = async (
  { sections, attached, images }: FilesForModel,
  ask: (sectionTexts: string[], files: GeminiFile[]) => Promise<string>,
): Promise<string> => {
  const askWith = (withImages: boolean): Promise<string> =>
    ask(
      sections.map((section) => sectionText(section, withImages)),
      withImages ? [...attached, ...images] : attached,
    );
  return askWith(true).catch((error) => {
    if (images.length === 0) throw error;
    Logger.error('Reading pictures in shared files failed:', error);
    return askWith(false);
  });
};
