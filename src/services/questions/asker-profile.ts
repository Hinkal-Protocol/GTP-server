import type { HydratedDocument } from 'mongoose';
import { Gemini } from '@/API';
import { Logger } from '@/functions/utils';
import { ASKER_PROFILE_MAX_LENGTH, ASKER_PROFILE_MAX_TOKENS, ASKER_PROFILE_PROMPT, GEMINI_MODEL } from '@/constants';
import { AccountModel } from '@/models';
import type { AccountDocument } from '@/types';

// Only the message where the asker describes their own situation goes in, never the history or files about the person.
export const updateAskerProfile = async (
  account: HydratedDocument<AccountDocument>,
  message: string,
): Promise<void> => {
  try {
    const reply = await new Gemini().chat({
      model: GEMINI_MODEL,
      feature: 'asker-profile',
      max_tokens: ASKER_PROFILE_MAX_TOKENS,
      system: ASKER_PROFILE_PROMPT,
      content: [account.askerProfile && `PROFILE: ${account.askerProfile}`, `MESSAGE: ${message}`]
        .filter(Boolean)
        .join('\n\n'),
      json: true,
    });
    const { profile } = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as {
      profile?: unknown;
    };
    if (typeof profile !== 'string') return;
    const askerProfile = profile.replace(/\s+/g, ' ').trim().slice(0, ASKER_PROFILE_MAX_LENGTH);
    if (!askerProfile || askerProfile === account.askerProfile) return;
    await AccountModel.updateOne({ googleSub: account.googleSub }, { askerProfile });
  } catch (error) {
    Logger.error('Updating the asker profile failed:', error);
  }
};
