import { Request, Response } from 'express';
import { isValidObjectId } from 'mongoose';
import { BLOG_IMAGE_ID_PATTERN, blogImageUrl, EMAIL_PATTERN, HttpStatus } from '@gtp/shared';
import {
  ACCESS_ERRORS,
  BLOG_ERRORS,
  BLOG_IMAGE_CACHE_HEADER,
  BLOG_PREVIEW_TOKEN_PATTERN,
  ERROR_MESSAGES,
  MONGO_DUPLICATE_KEY,
} from '@/constants';
import { BlogInputError } from '@/errors';
import { undeliverableReason } from '@/functions/mail';
import { Logger } from '@/functions/utils';
import { readBlogPostInput } from '@/services/blog/blog-input';
import { createBlogPreview, findBlogPreview } from '@/services/blog/blog-preview';
import { requestBlogSubscription } from '@/services/blog/blog-subscribe';
import {
  createBlogPost,
  deleteBlogPost,
  findAdminBlogPost,
  findPublishedBlogPost,
  isBlogImage,
  listAdminBlogPosts,
  listPublishedBlogPosts,
  saveBlogImage,
  updateBlogPost,
} from '@/services/blog/blog-posts';

const failSaving = (res: Response, error: unknown, action: string) => {
  if (error instanceof BlogInputError) return res.status(HttpStatus.BadRequest).json({ error: error.message });
  if ((error as { code?: unknown })?.code === MONGO_DUPLICATE_KEY)
    return res.status(HttpStatus.Conflict).json({ error: BLOG_ERRORS.slugTaken });
  Logger.error(`${action} a blog post failed:`, error);
  return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
};

export const listBlogPosts = async (_req: Request, res: Response) => {
  try {
    return res.status(HttpStatus.Ok).json({ posts: await listPublishedBlogPosts() });
  } catch (error) {
    Logger.error('listing blog posts failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const getBlogPost = async (req: Request, res: Response) => {
  try {
    const post = await findPublishedBlogPost(String(req.params.slug));
    if (!post) return res.status(HttpStatus.NotFound).json({ error: BLOG_ERRORS.notFound });
    return res.status(HttpStatus.Ok).json(post);
  } catch (error) {
    Logger.error('reading a blog post failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const getBlogPreview = async (req: Request, res: Response) => {
  const token = String(req.params.token);
  if (!BLOG_PREVIEW_TOKEN_PATTERN.test(token))
    return res.status(HttpStatus.NotFound).json({ error: BLOG_ERRORS.previewNotFound });
  try {
    const post = await findBlogPreview(token);
    if (!post) return res.status(HttpStatus.NotFound).json({ error: BLOG_ERRORS.previewNotFound });
    return res.status(HttpStatus.Ok).json(post);
  } catch (error) {
    Logger.error('reading a blog preview failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const createAdminPreview = async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!isValidObjectId(id)) return res.status(HttpStatus.NotFound).json({ error: BLOG_ERRORS.notFound });
  try {
    if (!(await findAdminBlogPost(String(id))))
      return res.status(HttpStatus.NotFound).json({ error: BLOG_ERRORS.notFound });
    return res.status(HttpStatus.Ok).json(await createBlogPreview(String(id)));
  } catch (error) {
    Logger.error('creating a blog preview failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const getBlogImage = (req: Request, res: Response) => {
  const { imageId } = req.params;
  if (!BLOG_IMAGE_ID_PATTERN.test(String(imageId)))
    return res.status(HttpStatus.NotFound).json({ error: BLOG_ERRORS.imageNotFound });
  res.setHeader('Cache-Control', BLOG_IMAGE_CACHE_HEADER);
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  return res.redirect(HttpStatus.MovedPermanently, blogImageUrl(String(imageId)));
};

export const subscribeToBlog = async (req: Request, res: Response) => {
  const { email } = (req.body ?? {}) as { email?: unknown };
  const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!EMAIL_PATTERN.test(address))
    return res.status(HttpStatus.BadRequest).json({ error: ACCESS_ERRORS.invalidEmail });

  try {
    const unreachable = await undeliverableReason(address);
    if (unreachable) return res.status(HttpStatus.BadRequest).json({ error: unreachable });
    await requestBlogSubscription(address);
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('subscribing to the blog failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const listAdminPosts = async (_req: Request, res: Response) => {
  try {
    return res.status(HttpStatus.Ok).json({ posts: await listAdminBlogPosts() });
  } catch (error) {
    Logger.error('listing blog posts for the admin failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const getAdminPost = async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!isValidObjectId(id)) return res.status(HttpStatus.NotFound).json({ error: BLOG_ERRORS.notFound });
  try {
    const post = await findAdminBlogPost(String(id));
    if (!post) return res.status(HttpStatus.NotFound).json({ error: BLOG_ERRORS.notFound });
    return res.status(HttpStatus.Ok).json(post);
  } catch (error) {
    Logger.error('reading a blog post for the admin failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const createAdminPost = async (req: Request, res: Response) => {
  try {
    return res.status(HttpStatus.Ok).json(await createBlogPost(readBlogPostInput(req.body)));
  } catch (error) {
    return failSaving(res, error, 'creating');
  }
};

export const updateAdminPost = async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!isValidObjectId(id)) return res.status(HttpStatus.NotFound).json({ error: BLOG_ERRORS.notFound });
  try {
    const post = await updateBlogPost(String(id), readBlogPostInput(req.body));
    if (!post) return res.status(HttpStatus.NotFound).json({ error: BLOG_ERRORS.notFound });
    return res.status(HttpStatus.Ok).json(post);
  } catch (error) {
    return failSaving(res, error, 'updating');
  }
};

export const deleteAdminPost = async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!isValidObjectId(id)) return res.status(HttpStatus.NotFound).json({ error: BLOG_ERRORS.notFound });
  try {
    if (!(await deleteBlogPost(String(id))))
      return res.status(HttpStatus.NotFound).json({ error: BLOG_ERRORS.notFound });
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('deleting a blog post failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const uploadAdminImage = async (req: Request, res: Response) => {
  const mimeType = req.get('content-type')?.split(';')[0].trim() ?? '';
  const data: unknown = req.body;
  if (!Buffer.isBuffer(data) || !isBlogImage(mimeType, data))
    return res.status(HttpStatus.BadRequest).json({ error: BLOG_ERRORS.badImage });
  try {
    return res.status(HttpStatus.Ok).json({ image: await saveBlogImage(mimeType, data) });
  } catch (error) {
    Logger.error('saving a blog image failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
