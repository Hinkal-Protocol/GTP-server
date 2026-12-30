import { TEAM_MEMBER_STATUS, TEAM_MEMBER_STATUS_VALUES, TEAM_ROLE_VALUES } from '@gtp/shared';
import mongoose, { Schema } from 'mongoose';
import mongooseLeanGetters from 'mongoose-lean-getters';
import type { TeamMemberDocument } from '@/types';
import { encryptedString } from '@/functions/crypto/encryption';

const teamMemberSchema = new Schema<TeamMemberDocument>(
  {
    teamId: { type: String, required: true },
    email: { ...encryptedString, required: true, lowercase: true, trim: true },
    emailHash: { type: String, required: true },
    googleSub: { type: String, default: null },
    role: { type: String, enum: TEAM_ROLE_VALUES, required: true },
    status: { type: String, enum: TEAM_MEMBER_STATUS_VALUES, required: true },
    inviteTokenHash: { type: String, default: null },
    invitedBy: { ...encryptedString, default: null },
    invitedAt: { type: Date, default: null },
    joinedAt: { type: Date, default: null },
    removedAt: { type: Date, default: null },
  },
  { collection: 'team_members' },
);

teamMemberSchema.plugin(mongooseLeanGetters, { defaultLeanOptions: { getters: true } });
teamMemberSchema.index(
  { teamId: 1, emailHash: 1 },
  { unique: true, partialFilterExpression: { removedAt: { $type: 'null' } } },
);
// One team per person, held by the database so two joins at once can't both land.
teamMemberSchema.index(
  { emailHash: 1 },
  { unique: true, partialFilterExpression: { status: TEAM_MEMBER_STATUS.joined, removedAt: { $type: 'null' } } },
);
teamMemberSchema.index({ googleSub: 1, removedAt: 1 });
teamMemberSchema.index({ inviteTokenHash: 1 }, { sparse: true });

export const TeamMemberModel = mongoose.model<TeamMemberDocument>('TeamMember', teamMemberSchema);
