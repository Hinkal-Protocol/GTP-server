import { BLOG_IMAGE_URL } from '../constants/blog.constants';

export const blogImageUrl = (image: string): string => `${BLOG_IMAGE_URL}/${image}`;
