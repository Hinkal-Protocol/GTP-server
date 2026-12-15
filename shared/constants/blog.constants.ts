import { DEPLOYMENT_MODE, DEPLOYMENT_MODES, type DeploymentMode } from './deployment.constants';

export const BLOG_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const BLOG_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export const BLOG_IMAGE_MAX_BYTES = 3 * 1024 * 1024;

export const BLOG_IMAGE_ID_PATTERN = /^[a-f0-9]{32}$/;

export const BLOG_IMAGE_BUCKET = 'gtp-blog-images';

const BLOG_IMAGE_URLS: Record<DeploymentMode, string> = {
  [DEPLOYMENT_MODES.development]: 'https://blog-images-staging.askgtp.com',
  [DEPLOYMENT_MODES.staging]: 'https://blog-images-staging.askgtp.com',
  [DEPLOYMENT_MODES.production]: 'https://blog-images.askgtp.com',
};

export const BLOG_IMAGE_URL = BLOG_IMAGE_URLS[DEPLOYMENT_MODE];

export const BLOG_MORE_COUNT = 3;

export const BLOG_SUBSCRIBED_PARAM = 'subscribed';
