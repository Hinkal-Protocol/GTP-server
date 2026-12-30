import { QUESTION_DECISION, REQUEST_STATUS } from '@gtp/shared';
import { trusted } from 'mongoose';
import { lookupHash } from '@/functions/crypto/encryption';
import { AccountModel, RequestModel } from '@/models';
import type { RequestDocument } from '@/types';
import { touched } from './activity';

const normalized = (messageId: string): string => messageId.trim().replace(/^<|>$/g, '');

const unopened = { status: REQUEST_STATUS.pendingInvite, undeliveredAt: null };

const waitingOn = (messageId: string) => ({ inviteMessageIds: normalized(messageId), ...unopened });

export const rememberInviteMessage = async (requestId: string, messageId: string): Promise<void> => {
  if (!normalized(messageId)) return;
  await RequestModel.updateOne({ requestId }, { $push: { inviteMessageIds: normalized(messageId) } });
};

const usesGtp = async ({ subjectGoogleSub, subjectEmail }: RequestDocument): Promise<boolean> =>
  Boolean(subjectGoogleSub) || Boolean(await AccountModel.exists({ emailHash: lookupHash(subjectEmail) }));

const giveUp = async (filter: ReturnType<typeof waitingOn> | { requestId: string }, bouncedId = ''): Promise<void> => {
  const found = await RequestModel.findOneAndUpdate(
    { ...unopened, ...filter, deliveredMessageIds: trusted({ $not: { $elemMatch: { $ne: bouncedId } } }) },
    {
      $set: { undeliveredAt: new Date(), deliveryDelayedAt: null, ...touched() },
      $pull: { deliveredMessageIds: bouncedId },
    },
    { new: true },
  );
  if (!found || (await usesGtp(found))) return;
  await RequestModel.updateOne(
    { requestId: found.requestId, status: REQUEST_STATUS.pendingInvite },
    {
      $set: {
        'questions.$[open].decision': QUESTION_DECISION.cancelled,
        status: REQUEST_STATUS.completed,
        cancelledAt: new Date(),
        ...touched(),
      },
    },
    { arrayFilters: [{ 'open.decision': QUESTION_DECISION.pending }] },
  );
};

export const markUndelivered = (messageId: string): Promise<void> =>
  giveUp(waitingOn(messageId), normalized(messageId));

export const markNotSent = (requestId: string): Promise<void> => giveUp({ requestId });

export const markDeliveryDelayed = async (messageId: string): Promise<void> => {
  await RequestModel.updateOne(
    { ...waitingOn(messageId), deliveryDelayedAt: null, deliveredMessageIds: trusted({ $ne: normalized(messageId) }) },
    { $set: { deliveryDelayedAt: new Date() } },
  );
};

export const markDelivered = async (messageId: string): Promise<void> => {
  await RequestModel.updateOne(
    { inviteMessageIds: normalized(messageId) },
    {
      $addToSet: { deliveredMessageIds: normalized(messageId) },
      $set: { deliveryDelayedAt: null },
    },
  );
  await RequestModel.updateOne(
    { inviteMessageIds: normalized(messageId), status: REQUEST_STATUS.pendingInvite },
    { $set: { undeliveredAt: null } },
  );
};
