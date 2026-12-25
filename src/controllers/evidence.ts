import { Request, Response } from 'express';
import { type GmailHeadersInput, type GranolaMeetingsInput, HttpStatus } from '@gtp/shared';
import { ERROR_MESSAGES, REQUEST_ERRORS } from '@/constants';
import { Logger, questionWithFile } from '@/functions/utils';
import { requireSession } from '@/middlewares/requireSession';
import { findQuestion, findRequest } from '@/services/requests/requests';
import { askerOf } from '@/services/requests/team-access';
import { noteCheckBlockedForUsage } from '@/services/requests/usage-notice';
import { isAnswererOutOfUsage, isOutOfUsage, outOfUsageReply } from '@/services/usage/gemini-usage';
import { priorFor } from '@/services/verification/memory/prior';
import { gmailHeadersFrom } from '@/services/verification/evidence/gmail-headers';
import { granolaMeetingsFrom } from '@/services/verification/evidence/granola-meetings';
import { pickMeetings, pickRelevant, searchQueriesFor, slackQueriesFor } from '@/services/verification/evidence/select';
import type { QuestionRecord, RequestDoc } from '@/types';
import { isCheckable } from './checks';

// The browser reads Gmail and Granola itself. These steps only look at message headers and meeting overviews, so the
// model that chooses what to open stays on the server and no token is involved.
const evidenceSelection = async <I, T>(
  req: Request,
  res: Response,
  read: (body: unknown) => I,
  choose: (found: NonNullable<RequestDoc>, question: QuestionRecord, input: I) => Promise<T>,
) => {
  try {
    const found = await findRequest(req.params.requestId);
    const question = found && findQuestion(found, req.params.questionId);
    if (!found) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    if (!question) return res.status(HttpStatus.NotFound).json({ error: REQUEST_ERRORS.questionNotFound });

    const session = await requireSession(req, res);
    if (!session) return undefined;
    if (!(await isCheckable(found, question, session, res))) return undefined;

    const result = await choose(found, question, read(req.body));
    return res.status(HttpStatus.Ok).json(result);
  } catch (error) {
    if (isOutOfUsage(error)) {
      if (!isAnswererOutOfUsage(error)) await noteCheckBlockedForUsage(String(req.params.requestId));
      return res.status(HttpStatus.PaymentRequired).json(outOfUsageReply(error));
    }
    Logger.error('choosing evidence failed');
    return res.status(HttpStatus.BadGateway).json({ error: ERROR_MESSAGES.unexpected });
  }
};

const gmailHeadersOf = (body: unknown) => gmailHeadersFrom((body as GmailHeadersInput | undefined)?.headers);

const granolaMeetingsOf = (body: unknown) => granolaMeetingsFrom((body as GranolaMeetingsInput | undefined)?.meetings);

const questionOf = (question: QuestionRecord): string =>
  questionWithFile(
    question.predicate.subject ?? question.predicate.question,
    question.document?.claims,
    question.document?.shows,
  );

// The first search of a mailbox always includes mail with the person who asked.
const askerQueries = (asker: { email: string }): string[] =>
  asker.email ? [`from:${asker.email} OR to:${asker.email}`] : [];

export const gmailQueries = (req: Request, res: Response) =>
  evidenceSelection(req, res, gmailHeadersOf, async (found, question, headers) => {
    const asker = askerOf(found, question);
    const prior = await priorFor(found, question);
    const queries = await searchQueriesFor(
      questionOf(question),
      headers,
      asker,
      prior,
      question.exclusions,
      question.depth,
    );
    return { queries: headers.length ? queries : [...askerQueries(asker), ...queries] };
  });

export const slackQueries = (req: Request, res: Response) =>
  evidenceSelection(
    req,
    res,
    () => null,
    async (found, question) => ({
      queries: await slackQueriesFor(
        questionOf(question),
        await priorFor(found, question),
        question.exclusions,
        question.depth,
        question.document?.files.map((file) => file.name) ?? [],
      ),
    }),
  );

export const pickGmailMessages = (req: Request, res: Response) =>
  evidenceSelection(req, res, gmailHeadersOf, async (found, question, headers) => ({
    ids: await pickRelevant(
      questionOf(question),
      headers,
      askerOf(found, question),
      await priorFor(found, question),
      question.exclusions,
      question.depth,
    ),
  }));

export const pickGranolaMeetings = (req: Request, res: Response) =>
  evidenceSelection(req, res, granolaMeetingsOf, async (found, question, meetings) => {
    const ids = await pickMeetings(
      questionOf(question),
      meetings,
      askerOf(found, question),
      await priorFor(found, question),
      question.exclusions,
      question.depth,
    );
    Logger.log(`[granola-debug] pick question=${question.questionId} listed=${meetings.length} picked=${ids.length}`);
    return { ids };
  });
