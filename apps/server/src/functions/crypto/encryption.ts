import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { mongo, Schema } from 'mongoose';
import {
  DATA_ENCRYPTION_KEY,
  ENCRYPTION_IV_BYTES,
  ENCRYPTION_KEY_BYTES,
  ENCRYPTION_PREFIX,
  ENCRYPTION_TAG_BYTES,
} from '@/constants';

const masterKey = Buffer.from(DATA_ENCRYPTION_KEY, 'base64');
const encryptionKey = Buffer.from(hkdfSync('sha256', masterKey, '', 'gtp-data-encryption', ENCRYPTION_KEY_BYTES));
const hashKey = Buffer.from(hkdfSync('sha256', masterKey, '', 'gtp-data-hash', ENCRYPTION_KEY_BYTES));
const prefixBytes = Buffer.from(ENCRYPTION_PREFIX);

const seal = (plain: Buffer): Buffer => {
  const iv = randomBytes(ENCRYPTION_IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
};

const open = (sealed: Buffer): Buffer => {
  const tagEnd = ENCRYPTION_IV_BYTES + ENCRYPTION_TAG_BYTES;
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey, sealed.subarray(0, ENCRYPTION_IV_BYTES));
  decipher.setAuthTag(sealed.subarray(ENCRYPTION_IV_BYTES, tagEnd));
  return Buffer.concat([decipher.update(sealed.subarray(tagEnd)), decipher.final()]);
};

const encryptText = (value: string): string =>
  value ? `${ENCRYPTION_PREFIX}${seal(Buffer.from(value)).toString('base64')}` : value;

const decryptText = (value: string): string =>
  value && value.startsWith(ENCRYPTION_PREFIX)
    ? open(Buffer.from(value.slice(ENCRYPTION_PREFIX.length), 'base64')).toString()
    : value;

const encryptJson = (value: unknown) => encryptText(JSON.stringify(value));

const decryptJson = (value: unknown) =>
  typeof value === 'string' && value.startsWith(ENCRYPTION_PREFIX) ? JSON.parse(decryptText(value)) : value;

export const encryptBuffer = (value?: Buffer | null) => (value ? Buffer.concat([prefixBytes, seal(value)]) : value);

export const decryptBuffer = (value?: Buffer | mongo.Binary | null) => {
  if (!value) return value;
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value.buffer);
  return bytes.subarray(0, prefixBytes.length).equals(prefixBytes) ? open(bytes.subarray(prefixBytes.length)) : bytes;
};

export const hmacText = (value: string): string => createHmac('sha256', hashKey).update(value).digest('base64');

export const lookupHash = (value: string): string => hmacText(value.trim().toLowerCase());

export const encryptedString = { type: String, set: encryptText, get: decryptText };
export const encryptedJson = { type: Schema.Types.Mixed, set: encryptJson, get: decryptJson };
export const encryptedBuffer = { type: Buffer, set: encryptBuffer, get: decryptBuffer };
