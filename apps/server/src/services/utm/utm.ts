import { randomUUID } from 'crypto';
import { MONGO_DUPLICATE_KEY, UTM_EVENT } from '@/constants';
import { hmacText } from '@/functions/crypto/encryption';
import { Logger } from '@/functions/utils';
import { UtmEventModel } from '@/models';
import type { UtmActivity } from '@/types';

const isDuplicate = (error: unknown): boolean => (error as { code?: number })?.code === MONGO_DUPLICATE_KEY;

export const recordUtmVisit = async (utmSource: string): Promise<string> => {
  const visitId = randomUUID();
  await UtmEventModel.create({ visitId, utmSource, event: UTM_EVENT.visit });
  return visitId;
};

export const attachUtmVisit = async (email: string, visitId: string): Promise<boolean> => {
  const visit = await UtmEventModel.findOne({ visitId, event: UTM_EVENT.visit }, { utmSource: 1 }).lean();
  if (!visit) return false;
  const emailHash = hmacText(email.trim().toLowerCase());
  try {
    await UtmEventModel.updateOne(
      { emailHash, event: UTM_EVENT.signIn },
      { $setOnInsert: { visitId, utmSource: visit.utmSource, emailHash, event: UTM_EVENT.signIn } },
      { upsert: true },
    );
  } catch (error) {
    if (!isDuplicate(error)) throw error;
  }
  return true;
};

export const recordUtmActivity = async ({
  email,
  event,
  questionCount = 0,
  paidUsd = 0,
  refId,
}: UtmActivity): Promise<void> => {
  try {
    const emailHash = hmacText(email.trim().toLowerCase());
    const attribution = await UtmEventModel.findOne(
      { emailHash, event: UTM_EVENT.signIn },
      { visitId: 1, utmSource: 1 },
    ).lean();
    if (!attribution) return;
    await UtmEventModel.create({
      visitId: attribution.visitId,
      utmSource: attribution.utmSource,
      event,
      emailHash,
      questionCount,
      paidUsd,
      refId: refId ?? null,
    });
  } catch (error) {
    if (!isDuplicate(error)) Logger.error('recording a utm event failed:', error);
  }
};
