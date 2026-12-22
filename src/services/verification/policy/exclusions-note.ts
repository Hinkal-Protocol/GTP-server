import { createHmac, timingSafeEqual } from 'node:crypto';
import { CHECK_EXCLUSIONS_NOTE_MAX_LENGTH } from '@gtp/shared';
import { Gemini } from '@/API';
import {
  EVIDENCE_SECRET,
  EXCLUSIONS_NOTE_MAX_TOKENS,
  EXCLUSIONS_NOTE_PROMPT,
  GEMINI_MODEL,
  ISO_DATE_LENGTH,
} from '@/constants';
import { languageName } from '@/services/chat-copy/chat-copy';

const NOTE_PURPOSE = 'gtp-exclusions-note';

interface ExclusionsNoteReply {
  clear?: unknown;
  everything?: unknown;
  note?: unknown;
}

interface ExclusionsNote {
  clear: boolean;
  everything: boolean;
  note: string;
}

interface NoteBinding {
  googleSub: string;
  requestId: string;
}

export const exclusionsNoteFor = async (
  exclusions: string,
  questions: string[],
  language = '',
): Promise<ExclusionsNote> => {
  const reply = await new Gemini().chat({
    model: GEMINI_MODEL,
    feature: 'exclusions_note',
    max_tokens: EXCLUSIONS_NOTE_MAX_TOKENS,
    system: EXCLUSIONS_NOTE_PROMPT,
    content: `EXCLUDED: ${JSON.stringify(exclusions)}\n\nQUESTIONS:\n${questions.map((question, index) => `${index + 1}. ${question}`).join('\n')}\n\nTODAY: ${new Date().toISOString().slice(0, ISO_DATE_LENGTH)}${language ? `\n\nLANGUAGE: ${languageName(language)}` : ''}`,
    json: true,
  });
  const { clear, everything, note } = JSON.parse(
    reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1),
  ) as ExclusionsNoteReply;
  if (clear === false) return { clear: false, everything: everything === true, note: '' };
  return {
    clear: true,
    everything: false,
    note:
      typeof note === 'string'
        ? note.replace(/\s+/g, ' ').trim().slice(0, CHECK_EXCLUSIONS_NOTE_MAX_LENGTH).trim()
        : '',
  };
};

export const signExclusionsNote = ({ googleSub, requestId }: NoteBinding, exclusions: string, note: string): string =>
  createHmac('sha256', EVIDENCE_SECRET)
    .update(JSON.stringify([NOTE_PURPOSE, googleSub, requestId, exclusions, note]))
    .digest('base64url');

export const isSignedExclusionsNote = (
  binding: NoteBinding,
  exclusions: string,
  note: string,
  signature: string,
): boolean => {
  const expected = Buffer.from(signExclusionsNote(binding, exclusions, note));
  const offered = Buffer.from(signature);
  return expected.length === offered.length && timingSafeEqual(expected, offered);
};
