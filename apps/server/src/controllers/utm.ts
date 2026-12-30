import { Request, Response } from 'express';
import { HttpStatus, UTM_SOURCE_MAX, type UtmSignInBody, type UtmVisitBody, type UtmVisitResponse } from '@gtp/shared';
import { ERROR_MESSAGES, OWN_DEPLOYMENT_MATCH, UTM_ERRORS, UTM_EVENT, UTM_VISIT_ID_PATTERN } from '@/constants';
import { Logger } from '@/functions/utils';
import { rejectOverCap, utmVisitCapReached } from '@/middlewares/rateLimit';
import { callerEmailOf } from '@/middlewares/requireSession';
import { UtmEventModel } from '@/models';
import { attachUtmVisit, recordUtmVisit } from '@/services/utm/utm';
import type { UtmEvent, UtmSourceRow } from '@/types';

const sumOf = (event: UtmEvent, amount: 1 | string) => ({
  $sum: { $cond: [{ $eq: ['$event', event] }, amount, 0] },
});

const dateFrom = (value: unknown, fallback: Date): Date | null => {
  if (value === undefined) return fallback;
  const date = typeof value === 'string' ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};

export const createUtmVisit = async (req: Request, res: Response) => {
  const { utmSource } = (req.body ?? {}) as Partial<Record<keyof UtmVisitBody, unknown>>;
  const source = typeof utmSource === 'string' ? utmSource.trim().toLowerCase() : '';
  if (!source || source.length > UTM_SOURCE_MAX)
    return res.status(HttpStatus.BadRequest).json({ error: UTM_ERRORS.invalidSource });
  if (utmVisitCapReached(req)) return rejectOverCap(res, UTM_ERRORS.tooMany);

  try {
    const visitId = await recordUtmVisit(source);
    return res.status(HttpStatus.Ok).json({ visitId } satisfies UtmVisitResponse);
  } catch (error) {
    Logger.error('recording a utm visit failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const attachUtmSignIn = async (req: Request, res: Response) => {
  const { visitId } = (req.body ?? {}) as Partial<Record<keyof UtmSignInBody, unknown>>;
  if (typeof visitId !== 'string' || !UTM_VISIT_ID_PATTERN.test(visitId))
    return res.status(HttpStatus.BadRequest).json({ error: UTM_ERRORS.invalidVisit });
  const email = await callerEmailOf(req);
  if (!email) return res.status(HttpStatus.Unauthorized).json({ error: ERROR_MESSAGES.signInRequired });

  try {
    if (!(await attachUtmVisit(email, visitId)))
      return res.status(HttpStatus.NotFound).json({ error: UTM_ERRORS.invalidVisit });
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('attaching a utm visit failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const listUtmSources = async (req: Request, res: Response) => {
  const from = dateFrom(req.query.from, new Date(0));
  const to = dateFrom(req.query.to, new Date());
  if (!from || !to || from > to) return res.status(HttpStatus.BadRequest).json({ error: UTM_ERRORS.invalidRange });

  try {
    const sources = await UtmEventModel.aggregate<UtmSourceRow>([
      { $match: { ...OWN_DEPLOYMENT_MATCH, createdAt: { $gte: from, $lte: to } } },
      {
        $group: {
          _id: '$utmSource',
          visits: sumOf(UTM_EVENT.visit, 1),
          signIns: sumOf(UTM_EVENT.signIn, 1),
          questions: sumOf(UTM_EVENT.questions, '$questionCount'),
          answers: sumOf(UTM_EVENT.answer, 1),
          paidUsd: sumOf(UTM_EVENT.paid, '$paidUsd'),
        },
      },
      { $project: { _id: 0, utmSource: '$_id', visits: 1, signIns: 1, questions: 1, answers: 1, paidUsd: 1 } },
      { $sort: { visits: -1, utmSource: 1 } },
    ]);
    const total = sources.reduce(
      (sum, row) => ({
        visits: sum.visits + row.visits,
        signIns: sum.signIns + row.signIns,
        questions: sum.questions + row.questions,
        answers: sum.answers + row.answers,
        paidUsd: sum.paidUsd + row.paidUsd,
      }),
      { visits: 0, signIns: 0, questions: 0, answers: 0, paidUsd: 0 },
    );
    return res.status(HttpStatus.Ok).json({ sources, total });
  } catch (error) {
    Logger.error('listing utm sources failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
