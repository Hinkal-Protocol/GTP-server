import { type FollowUpQuestions, withoutRefs } from '@gtp/shared';
import { RequestModel } from '@/models';
import type { QuestionRecord, RequestDocument } from '@/types';
import { askerWording, chatFilter, type ChatOwner } from '../requests/requests';
import { Gemini } from '@/API';
import { Logger } from '@/functions/utils';
import { languageName } from '@/services/chat-copy/chat-copy';
import {
  FOLLOW_UP_CONTEXT_QUESTIONS,
  FOLLOW_UP_IDEAS,
  FOLLOW_UP_MAX_TOKENS,
  FOLLOW_UP_PROMPT,
  GEMINI_MODEL,
  PRIOR_REQUEST_SCAN,
} from '@/constants';

const comparable = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[?.!,\s]+/g, ' ')
    .trim();

// Only what the asker was already shown: their question, the public summary and reasons.
export const shownAnswer = ({ artifact, ...question }: Pick<QuestionRecord, 'predicate' | 'artifact'>): string =>
  [
    `Q: ${askerWording(question)}`,
    `Summary: ${withoutRefs(artifact?.disclosure.summary ?? '')}`,
    ...(artifact?.disclosure.reasons ?? []).map(
      ({ finding, label }) => `Reason: ${finding}${label ? ` ${label}` : ''}`,
    ),
  ]
    .filter(Boolean)
    .join('\n');

export const answeredInChat = async (owner: ChatOwner, subjectEmail: string): Promise<string[]> => {
  const rows = await RequestModel.find({ ...chatFilter(owner, subjectEmail), askerHiddenAt: null }, { questions: 1 })
    .sort({ createdAt: -1 })
    .limit(PRIOR_REQUEST_SCAN)
    .lean<Pick<RequestDocument, 'questions'>[]>();
  return rows
    .flatMap((row) => [...row.questions].reverse())
    .filter((question) => question.artifact)
    .slice(0, FOLLOW_UP_CONTEXT_QUESTIONS)
    .map(shownAnswer);
};

// Built from what the asker typed and was already shown, so nothing private about the person can leak into the ideas.
export const followUpQuestions = async (
  questions: string[],
  answered: string[] = [],
  language = '',
): Promise<FollowUpQuestions> => {
  try {
    const reply = await new Gemini().chat({
      model: GEMINI_MODEL,
      feature: 'follow_ups',
      max_tokens: FOLLOW_UP_MAX_TOKENS,
      system: FOLLOW_UP_PROMPT,
      content: `QUESTIONS:\n${questions.map((question, index) => `${index + 1}. ${question}`).join('\n') || '(none yet)'}${answered.length ? `\n\nANSWERED:\n${answered.join('\n\n')}` : ''}${language ? `\n\nLANGUAGE: ${languageName(language)}` : ''}`,
      json: true,
    });
    const { ideas } = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as { ideas?: unknown };
    const asked = questions.map(comparable);
    return {
      ideas: (Array.isArray(ideas) ? ideas : [])
        .filter((idea): idea is string => typeof idea === 'string')
        .map((idea) => idea.replace(/\s+/g, ' ').trim())
        .filter((idea) => idea && !asked.some((question) => `${comparable(idea)} `.startsWith(`${question} `)))
        .slice(0, FOLLOW_UP_IDEAS),
    };
  } catch (error) {
    Logger.error('Suggesting follow-up questions failed:', error);
    return { ideas: [] };
  }
};
