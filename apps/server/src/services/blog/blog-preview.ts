import { randomBytes } from 'node:crypto';
import type { BlogPost, BlogPreviewLink } from '@gtp/shared';
import { trusted } from 'mongoose';
import { BLOG_PREVIEW_MAX_AGE_MS, BLOG_PREVIEW_TOKEN_BYTES, BLOG_PREVIEW_URL } from '@/constants';
import { sha256 } from '@/functions/crypto/hash';
import { BlogPreviewModel } from '@/models';
import { findBlogPostById } from './blog-posts';

export const createBlogPreview = async (postId: string): Promise<BlogPreviewLink> => {
  const token = randomBytes(BLOG_PREVIEW_TOKEN_BYTES).toString('base64url');
  const expiresAt = new Date(Date.now() + BLOG_PREVIEW_MAX_AGE_MS);
  await BlogPreviewModel.create({ tokenHash: sha256(token), postId, expiresAt });
  return { url: `${BLOG_PREVIEW_URL}/${token}`, expiresAt: expiresAt.toISOString() };
};

export const findBlogPreview = async (token: string): Promise<BlogPost | null> => {
  const preview = await BlogPreviewModel.findOne({
    tokenHash: sha256(token),
    expiresAt: trusted({ $gt: new Date() }),
  }).lean();
  return preview ? findBlogPostById(preview.postId) : null;
};
