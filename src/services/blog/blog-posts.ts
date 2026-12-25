import { randomBytes } from 'node:crypto';
import { trusted } from 'mongoose';
import {
  BLOG_IMAGE_TYPES,
  BLOG_MORE_COUNT,
  type BlogKind,
  type BlogLogo,
  type BlogPost,
  type BlogPostAdmin,
  type BlogPostInput,
  type BlogPostSummary,
} from '@gtp/shared';
import { uploadBlogImage } from '@/API';
import { BLOG_IMAGE_SIGNATURES } from '@/constants';
import { BlogPostModel } from '@/models';
import type { BlogPostDocument } from '@/types';

type StoredPost = BlogPostDocument & { _id: unknown };

const SUMMARY_FIELDS = {
  _id: 0,
  slug: 1,
  title: 1,
  summary: 1,
  kind: 1,
  publishedAt: 1,
  updatedAt: 1,
  cover: 1,
  logo: 1,
};

const toSummary = (post: Pick<BlogPostDocument, keyof BlogPostSummary>): BlogPostSummary => ({
  slug: post.slug,
  title: post.title,
  summary: post.summary,
  kind: post.kind as BlogKind,
  publishedAt: post.publishedAt.toISOString(),
  updatedAt: post.updatedAt.toISOString(),
  cover: post.cover,
  logo: (post.logo as BlogLogo | null) ?? null,
});

const toContent = (post: BlogPostDocument) => ({
  crumb: post.crumb,
  dek: post.dek,
  team: post.team ?? null,
  result: post.result ?? null,
  photo: post.photo ?? null,
  sections: post.sections,
});

const toAdmin = (post: StoredPost): BlogPostAdmin => ({
  ...toSummary(post),
  ...toContent(post),
  id: String(post._id),
  published: post.published,
});

const toStored = (input: BlogPostInput) => ({ ...input, publishedAt: new Date(input.publishedAt) });

export const listPublishedBlogPosts = async (): Promise<BlogPostSummary[]> => {
  const posts = await BlogPostModel.find({ published: true }, SUMMARY_FIELDS).sort({ publishedAt: -1 }).lean();
  return posts.map(toSummary);
};

const withMore = async (post: BlogPostDocument): Promise<BlogPost> => {
  const more = await BlogPostModel.find({ published: true, slug: trusted({ $ne: post.slug }) }, SUMMARY_FIELDS)
    .sort({ publishedAt: -1 })
    .limit(BLOG_MORE_COUNT)
    .lean();
  return { ...toSummary(post), ...toContent(post), more: more.map(toSummary) };
};

export const findPublishedBlogPost = async (slug: string): Promise<BlogPost | null> => {
  const post = await BlogPostModel.findOne({ slug, published: true }).lean();
  return post ? withMore(post) : null;
};

export const findBlogPostById = async (id: string): Promise<BlogPost | null> => {
  const post = await BlogPostModel.findById(id).lean();
  return post ? withMore(post) : null;
};

export const listAdminBlogPosts = async (): Promise<BlogPostAdmin[]> => {
  const posts = await BlogPostModel.find().sort({ publishedAt: -1 }).lean();
  return posts.map(toAdmin);
};

export const findAdminBlogPost = async (id: string): Promise<BlogPostAdmin | null> => {
  const post = await BlogPostModel.findById(id).lean();
  return post ? toAdmin(post) : null;
};

export const createBlogPost = async (input: BlogPostInput): Promise<BlogPostAdmin> => {
  const post = await BlogPostModel.create(toStored(input));
  return toAdmin(post.toObject());
};

export const updateBlogPost = async (id: string, input: BlogPostInput): Promise<BlogPostAdmin | null> => {
  const post = await BlogPostModel.findByIdAndUpdate(id, toStored(input), { new: true }).lean();
  return post ? toAdmin(post) : null;
};

export const deleteBlogPost = async (id: string): Promise<boolean> => {
  const { deletedCount } = await BlogPostModel.deleteOne({ _id: id });
  return deletedCount > 0;
};

export const isBlogImage = (mimeType: string, data: Buffer): boolean =>
  BLOG_IMAGE_TYPES.includes(mimeType) && Boolean(BLOG_IMAGE_SIGNATURES[mimeType]?.(data));

export const saveBlogImage = async (mimeType: string, data: Buffer): Promise<string> => {
  const imageId = randomBytes(16).toString('hex');
  await uploadBlogImage(imageId, mimeType, data);
  return imageId;
};
