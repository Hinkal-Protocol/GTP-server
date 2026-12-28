import { withoutRefs } from '@gtp/shared';
import { Gemini } from '@/API';
import { GEMINI_MODEL, SHARE_LINES_MAX_TOKENS, SHARE_LINES_PROMPT } from '@/constants';
import { Logger } from '@/functions/utils';
import type { QuestionRecord, ShareLinesRecord } from '@/types';
import { askerWording } from '../requests/requests';
import { unbilled } from '../usage/gemini-usage';
import { withSubjectName } from '../verification/policy/privacy';

const lineOf = (value: unknown, subjectName?: string): string =>
  typeof value === 'string' ? withSubjectName(withoutRefs(value).trim(), subjectName) : '';

export const writeShareLines = async (
  question: QuestionRecord,
  subjectName: string | undefined,
): Promise<ShareLinesRecord | null> => {
  const summary = question.artifact?.disclosure.summary;
  if (!summary) return null;
  try {
    const reply = await unbilled(() =>
      new Gemini().chat({
        model: GEMINI_MODEL,
        feature: 'share_lines',
        max_tokens: SHARE_LINES_MAX_TOKENS,
        system: SHARE_LINES_PROMPT,
        content: [
          `QUESTION: ${askerWording(question)}`,
          subjectName && `SUBJECT_NAME: ${subjectName}`,
          `ANSWER: ${withoutRefs(summary)}`,
        ]
          .filter(Boolean)
          .join('\n\n'),
        json: true,
      }),
    );
    const { own, named } = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as {
      own?: unknown;
      named?: unknown;
    };
    const lines = { own: lineOf(own, subjectName), named: lineOf(named, subjectName) };
    return lines.own && lines.named ? lines : null;
  } catch {
    Logger.warn('writing the share lines failed');
    return null;
  }
};
