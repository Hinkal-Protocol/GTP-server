export const BLOG_PATH = '/blog';

export const BLOG_LINK_PATTERN = /\[([^\]]+)\]\(([^)]*)\)|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"’”])/gi;

export const BLOG_WEB_HOST_PATTERN = /^https?:\/\/(?:www\.)?([^/?#:]+)/i;

export const BLOG_IMAGE_URLS = {
  development: 'https://blog-images-staging.askgtp.com',
  staging: 'https://blog-images-staging.askgtp.com',
  production: 'https://blog-images.askgtp.com',
};
