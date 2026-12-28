import { BLOG_LINK_PATTERN, BLOG_PATH, BLOG_WEB_HOST_PATTERN } from '../constants/blog-public.constants.ts';
import type { BlogTextPart } from '../types/blog.types.ts';

const blogLinkPart = ([, label = '', target = '', url]: RegExpMatchArray): BlogTextPart => {
  if (url) return { text: url.match(BLOG_WEB_HOST_PATTERN)?.[1] ?? url, href: url };
  if (BLOG_WEB_HOST_PATTERN.test(target)) return { text: label, href: target };
  return { text: label, to: target ? `${BLOG_PATH}/${target}` : BLOG_PATH };
};

export const parseBlogText = (text: string): BlogTextPart[] => {
  const parts: BlogTextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(BLOG_LINK_PATTERN)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    parts.push(blogLinkPart(match));
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
};
