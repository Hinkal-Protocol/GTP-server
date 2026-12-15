import { parseOffice, type SupportedFileType } from 'officeparser';
import {
  FILE_IMAGES_MAX,
  FILE_MAX_TABLE_CELLS,
  FILE_MAX_XML_ELEMENTS,
  FILE_MAX_ZIP_ENTRIES,
  FILE_PARSE_TIMEOUT_MS,
  FILE_UNZIPPED_MAX_BYTES,
} from '@/constants/question.constants';
import type { GeminiFile } from '@/types';

// Office files come from anyone who can send an email, so parsing is bounded: a zip bomb or an oversized XML part
// stops at these limits instead of exhausting memory, and nothing in the file is ever run.
// Pictures Gemini can read are added to images when given: decks often show names and roles only in pictures.
export const officeText = async (data: Buffer, fileType: SupportedFileType, images?: GeminiFile[]): Promise<string> => {
  const document = await parseOffice(data, {
    fileType,
    extractAttachments: !!images,
    abortSignal: AbortSignal.timeout(FILE_PARSE_TIMEOUT_MS),
    decompressionLimits: {
      maxUncompressedBytes: FILE_UNZIPPED_MAX_BYTES,
      maxZipEntries: FILE_MAX_ZIP_ENTRIES,
      maxXmlElements: FILE_MAX_XML_ELEMENTS,
      maxTableCells: FILE_MAX_TABLE_CELLS,
    },
  });
  images?.push(
    ...document.attachments
      .filter(({ mimeType }) => /^image\/(png|jpeg|webp)$/.test(mimeType))
      .slice(0, FILE_IMAGES_MAX)
      .map(({ mimeType, data: image }) => ({ mimeType, data: image })),
  );
  return (await document.to('text')).value;
};
