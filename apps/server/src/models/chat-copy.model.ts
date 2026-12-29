import mongoose, { Schema } from 'mongoose';
import { CHAT_COPY, CHAT_COPY_COUNTED, type ChatCopy } from '@gtp/shared';
import type { ChatCopyDocument } from '@/types';

const PLURAL_CATEGORIES: Intl.LDMLPluralRule[] = ['zero', 'one', 'two', 'few', 'many', 'other'];

const pluralFormsSchema = new Schema(
  Object.fromEntries(PLURAL_CATEGORIES.map((category) => [category, { type: String }])),
  { _id: false },
);

// Built from the English copy, so every line it has is a required string here too.
const copySchema = new Schema<ChatCopy>(
  {
    ...Object.fromEntries(Object.keys(CHAT_COPY).map((key) => [key, { type: String, required: true }])),
    plurals: new Schema(Object.fromEntries(CHAT_COPY_COUNTED.map((key) => [key, { type: pluralFormsSchema }])), {
      _id: false,
    }),
  },
  { _id: false },
);

const chatCopySchema = new Schema<ChatCopyDocument>(
  {
    language: { type: String, required: true, unique: true },
    source: { type: String, required: true },
    copy: { type: copySchema, required: true },
    updatedAt: { type: Date, default: Date.now },
  },
  { collection: 'chat_copies' },
);

export const ChatCopyModel = mongoose.model<ChatCopyDocument>('ChatCopy', chatCopySchema);
