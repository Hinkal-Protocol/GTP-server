import { BLOG_IMAGE_MAX_BYTES, BLOG_SUBSCRIBED_PARAM, WEB_ORIGIN } from '@gtp/shared';
import { MILLISECONDS_PER_HOUR } from './time.constants';

export const BLOG_URL = `${WEB_ORIGIN}/blog`;

export const BLOG_SUBSCRIBED_URL = `${BLOG_URL}?${BLOG_SUBSCRIBED_PARAM}=1`;

export const BLOG_PREVIEW_URL = `${BLOG_URL}/preview`;

export const BLOG_PREVIEW_TOKEN_BYTES = 32;

export const BLOG_PREVIEW_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const BLOG_PREVIEW_MAX_AGE_MS = MILLISECONDS_PER_HOUR;

export const BLOG_IMAGE_BODY_LIMIT = BLOG_IMAGE_MAX_BYTES;

export const BLOG_IMAGE_CACHE_HEADER = 'public, max-age=31536000, immutable';

export const BLOG_LIMITS = {
  line: 300,
  text: 4000,
  sections: 30,
  blocks: 60,
  items: 40,
  grid: 10,
  waffle: 200,
} as const;

export const BLOG_IMAGE_SIGNATURES: Record<string, (data: Buffer) => boolean> = {
  'image/jpeg': (data) => data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff,
  'image/png': (data) => data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (data) => data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP',
};

export const BLOG_ERRORS = {
  notFound: 'Blog post not found',
  imageNotFound: 'Image not found',
  slugTaken: 'Another post already uses this slug',
  badImage: 'Upload a JPEG, PNG or WebP image under 3 MB',
  previewNotFound: 'This preview link has expired or does not exist',
} as const;
