import path from 'node:path';
import { DEPLOYMENT_MODE, DEPLOYMENT_MODES, type DeploymentMode } from '@gtp/shared';

export const SHARE_LINES_MAX_TOKENS = 600;
export const SHARE_LINES_MAX_TRIES = 2;

export const SHARE_IMAGE_WIDTH = 1200;
export const SHARE_IMAGE_HEIGHT = 630;
export const SHARE_IMAGE_JPEG_QUALITY = 90;
export const SHARE_IMAGE_BUCKET = 'gtp-share-images';
const SHARE_IMAGE_URLS: Record<DeploymentMode, string> = {
  [DEPLOYMENT_MODES.development]: 'https://share-images-staging.askgtp.com',
  [DEPLOYMENT_MODES.staging]: 'https://share-images-staging.askgtp.com',
  [DEPLOYMENT_MODES.production]: 'https://share-images.askgtp.com',
};
export const SHARE_IMAGE_URL = SHARE_IMAGE_URLS[DEPLOYMENT_MODE];
export const SHARE_IMAGE_CACHE = 'public, max-age=3600';
export const SHARE_IMAGE_NAME_BYTES = 16;
export const SHARE_ASSETS_DIR = path.resolve(
  path.dirname(require.main?.filename ?? __filename),
  '..',
  'assets',
  'share',
);

export const SHARE_LINE_FONT_SIZES = [
  { upTo: 90, px: 34 },
  { upTo: 140, px: 28 },
];
export const SHARE_LINE_MIN_FONT_PX = 24;
export const SHARE_LINE_MAX_LINES = 6;
export const SHARE_QUESTION_MAX_LINES = 2;
