import mongoose, { Schema } from 'mongoose';
import type { BlogPostDocument } from '@/types';

const blogPostSchema = new Schema<BlogPostDocument>(
  {
    slug: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    summary: { type: String, required: true },
    kind: { type: String, required: true },
    publishedAt: { type: Date, required: true },
    published: { type: Boolean, default: false, index: true },
    cover: { type: Schema.Types.Mixed, required: true },
    logo: { type: String, default: null },
    crumb: { type: String, required: true },
    dek: { type: String, required: true },
    team: { type: String, default: null },
    result: { type: Schema.Types.Mixed, default: null },
    photo: { type: Schema.Types.Mixed, default: null },
    sections: { type: Schema.Types.Mixed, default: [] },
  },
  { collection: 'blog_posts', timestamps: true },
);

export const BlogPostModel = mongoose.model<BlogPostDocument>('BlogPost', blogPostSchema);
