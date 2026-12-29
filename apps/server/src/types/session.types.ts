import type { HydratedDocument } from 'mongoose';
import type { AccountDocument } from './model.types';

export interface SessionEntry {
  googleSub: string;
  issuedAt: number;
}

export interface SessionAccount {
  entry: SessionEntry;
  account: HydratedDocument<AccountDocument>;
  live: boolean;
}
