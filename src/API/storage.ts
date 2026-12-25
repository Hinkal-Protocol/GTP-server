import { randomBytes } from 'node:crypto';
import { Storage } from '@google-cloud/storage';
import { BLOG_IMAGE_BUCKET } from '@gtp/shared';
import {
  BLOG_IMAGE_CACHE_HEADER,
  PROFILE_PICTURE_BUCKET,
  PROFILE_PICTURE_CACHE,
  PROFILE_PICTURE_URL,
  REQUEST_FILES_BUCKET,
  SHARE_IMAGE_BUCKET,
  SHARE_IMAGE_CACHE,
  SHARE_IMAGE_NAME_BYTES,
  SHARE_IMAGE_URL,
} from '@/constants';
import { decryptBuffer, encryptBuffer } from '@/functions/crypto/encryption';

const storage = new Storage();
const pictures = storage.bucket(PROFILE_PICTURE_BUCKET);
const requestFiles = storage.bucket(REQUEST_FILES_BUCKET);
const blogImages = storage.bucket(BLOG_IMAGE_BUCKET);
const shareImages = storage.bucket(SHARE_IMAGE_BUCKET);

export const profilePictureUrl = (name: string): string => `${PROFILE_PICTURE_URL}/${name}`;

export const saveProfilePicture = async (mimeType: string, data: Buffer): Promise<string> => {
  const name = randomBytes(16).toString('hex');
  await pictures.file(name).save(data, {
    resumable: false,
    contentType: mimeType,
    metadata: { cacheControl: PROFILE_PICTURE_CACHE },
  });
  return name;
};

export const deleteProfilePicture = async (name: string): Promise<void> => {
  await pictures.file(name).delete({ ignoreNotFound: true });
};

const isNotFound = (error: unknown): boolean => {
  const { code, status } = (error ?? {}) as { code?: unknown; status?: unknown };
  return code === 404 || status === 404;
};

// file.exists() in @google-cloud/storage 9 rethrows a 404: it reads err.status, but the error carries the 404 in code.
export const profilePictureExists = async (name: string): Promise<boolean> => {
  try {
    await pictures.file(name).getMetadata();
    return true;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
};

export const saveCharacterPicture = async (name: string, png: Buffer): Promise<void> => {
  await pictures.file(name).save(png, {
    resumable: false,
    contentType: 'image/png',
    metadata: { cacheControl: PROFILE_PICTURE_CACHE },
  });
};

export const saveRequestFileBytes = async (fileId: string, data: Buffer): Promise<void> => {
  const sealed = encryptBuffer(data);
  if (!sealed) throw new Error('Request file could not be encrypted');
  await requestFiles.file(fileId).save(sealed, { resumable: false });
};

export const readRequestFileBytes = async (fileId: string): Promise<Buffer> => {
  const [bytes] = await requestFiles.file(fileId).download();
  const opened = decryptBuffer(bytes);
  if (!opened) throw new Error('Request file could not be decrypted');
  return opened;
};

export const uploadBlogImage = async (imageId: string, mimeType: string, data: Buffer): Promise<void> => {
  await blogImages.file(imageId).save(data, {
    resumable: false,
    contentType: mimeType,
    metadata: { cacheControl: BLOG_IMAGE_CACHE_HEADER },
  });
};

export const shareImageUrl = (name: string): string => `${SHARE_IMAGE_URL}/${name}`;

export const saveShareImage = async (jpeg: Buffer): Promise<string> => {
  const name = `${randomBytes(SHARE_IMAGE_NAME_BYTES).toString('hex')}.jpg`;
  await shareImages.file(name).save(jpeg, {
    resumable: false,
    contentType: 'image/jpeg',
    metadata: { cacheControl: SHARE_IMAGE_CACHE },
  });
  return name;
};

export const deleteShareImage = async (name: string): Promise<void> => {
  await shareImages.file(name).delete({ ignoreNotFound: true });
};
