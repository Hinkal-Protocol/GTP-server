import { Gemini } from '@/API';
import { GEMINI_MODEL, PURPOSE_MAX_LENGTH, PURPOSE_MAX_TOKENS, PURPOSE_PROMPT } from '@/constants';
import { Logger } from '@/functions/utils';
import { RequestModel } from '@/models';
import type { RequestDocument } from '@/types';

// Runs after the request is created, so sending never waits on it; a failure only leaves the answers without PURPOSE.
export const notePurpose = async ({ requestId, chat }: Pick<RequestDocument, 'requestId' | 'chat'>): Promise<void> => {
  if (!chat.some((turn) => turn.from === 'asker')) return;
  try {
    const reply = await new Gemini().chat({
      model: GEMINI_MODEL,
      feature: 'purpose',
      max_tokens: PURPOSE_MAX_TOKENS,
      system: PURPOSE_PROMPT,
      content: `CHAT:\n${JSON.stringify(chat)}`,
      json: true,
    });
    const { purpose } = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as {
      purpose?: unknown;
    };
    if (typeof purpose !== 'string') return;
    const noted = purpose.replace(/\s+/g, ' ').trim().slice(0, PURPOSE_MAX_LENGTH);
    if (noted) await RequestModel.updateOne({ requestId }, { purpose: noted });
  } catch (error) {
    Logger.error('Noting the request purpose failed:', error);
  }
};
