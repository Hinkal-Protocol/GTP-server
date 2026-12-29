import { Gemini } from '@/API';
import { GEMINI_MODEL, ISO_DATE_LENGTH, MEMO_EVENT_LIMIT, MEMO_MAX_TOKENS, MEMO_PROMPT } from '@/constants';
import { Logger } from '@/functions/utils';
import { RequestModel } from '@/models';
import type { Analysis, EvidenceEvent, QuestionRecord } from '@/types';
import { excludedLine, isWithheldEvent, sanitizeText } from '../policy/privacy';
import { askerWording } from '../../requests/requests';

const strength = (event: EvidenceEvent): number => event.confidence * event.corroboration_count;

const eventDigest = (events: EvidenceEvent[]) =>
  events.map((event) => ({
    type: event.event_type,
    bearing: event.bearing ?? 'context',
    rationale: event.rationale,
    source_item: event.source_item ?? null,
    quote: event.quote ?? null,
    role: event.role,
    organization: event.organization,
    counterparty_role: event.counterparty_role,
    direction: event.direction,
    start_date: event.start_date,
    end_date: event.end_date,
    date: event.timestamp.slice(0, ISO_DATE_LENGTH),
    source: event.source,
    corroboration: event.corroboration_count,
  }));

const notesFor = async (question: QuestionRecord, analysis: Analysis): Promise<string> => {
  if (!analysis.result) return '';
  const events = analysis.events
    .filter((event) => !isWithheldEvent(event))
    .sort((a, b) => strength(b) - strength(a))
    .slice(0, MEMO_EVENT_LIMIT);
  if (!events.length) return '';

  const reply = await new Gemini().chat({
    model: GEMINI_MODEL,
    feature: 'memo',
    max_tokens: MEMO_MAX_TOKENS,
    system: MEMO_PROMPT,
    content: `QUESTION: ${askerWording(question)}${question.exclusions ? `\n${excludedLine(question.exclusions)}` : ''}\n\nEVENTS:\n${JSON.stringify(eventDigest(events))}`,
    json: true,
  });
  const { notes } = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as { notes?: unknown };
  return typeof notes === 'string' ? sanitizeText(notes.trim(), undefined, askerWording(question)) : '';
};

// Best effort: a missing memo only means later questions start without it.
export const saveMemo = async (requestId: string, question: QuestionRecord, analysis: Analysis): Promise<void> => {
  try {
    const memo = await notesFor(question, analysis);
    if (!memo) return;
    await RequestModel.updateOne(
      { requestId, 'questions.questionId': question.questionId },
      { $set: { 'questions.$.memo': memo } },
    );
  } catch {
    Logger.warn('writing the question memo failed');
  }
};
