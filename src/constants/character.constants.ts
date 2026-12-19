import { DEPLOYMENT_MODE, DEPLOYMENT_MODES, type DeploymentMode, PROFILE_PICTURE_MAX_BYTES } from '@gtp/shared';

const BYTES_PER_MB = 1024 * 1024;

export const CHARACTER_ERRORS = {
  invalid: 'Pick a shape, colour and face.',
  badPicture: `Upload a JPEG, PNG or WebP image up to ${PROFILE_PICTURE_MAX_BYTES / BYTES_PER_MB} MB.`,
} as const;

export const PROFILE_PICTURE_BUCKET = 'gtp-profile-pictures';
const PROFILE_PICTURE_URLS: Record<DeploymentMode, string> = {
  [DEPLOYMENT_MODES.development]: 'https://pictures-staging.askgtp.com',
  [DEPLOYMENT_MODES.staging]: 'https://pictures-staging.askgtp.com',
  [DEPLOYMENT_MODES.production]: 'https://pictures.askgtp.com',
};

export const PROFILE_PICTURE_URL = PROFILE_PICTURE_URLS[DEPLOYMENT_MODE];
export const PROFILE_PICTURE_CACHE = 'public, max-age=31536000, immutable';
export const CHARACTER_PICTURE_SIZE = 168;
export const CHARACTER_PICTURE_FOLDER = 'characters/v1';
