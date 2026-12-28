import { BLOG_IMAGE_URLS } from './blog-public.constants';
import { DEPLOYMENT_MODE } from './deployment.constants';

export const BLOG_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const BLOG_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export const BLOG_IMAGE_MAX_BYTES = 3 * 1024 * 1024;

export const BLOG_IMAGE_ID_PATTERN = /^[a-f0-9]{32}$/;

export const BLOG_IMAGE_BUCKET = 'gtp-blog-images';

export const BLOG_IMAGE_URL = BLOG_IMAGE_URLS[DEPLOYMENT_MODE];

export const BLOG_MORE_COUNT = 3;

export const BLOG_SUBSCRIBED_PARAM = 'subscribed';
