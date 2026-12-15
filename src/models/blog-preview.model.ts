import mongoose, { Schema } from 'mongoose';
import type { BlogPreviewDocument } from '@/types';

const blogPreviewSchema = new Schema<BlogPreviewDocument>(
  {
    tokenHash: { type: String, required: true, unique: true },
    postId: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { collection: 'blog_previews' },
);

blogPreviewSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const BlogPreviewModel = mongoose.model<BlogPreviewDocument>('BlogPreview', blogPreviewSchema);
