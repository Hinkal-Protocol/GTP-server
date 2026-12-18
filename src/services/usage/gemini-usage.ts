import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';
import { OVERDRAFT_FEATURES, OVERDRAFT_MAX_USD, USAGE_ERRORS } from '@/constants';
import { Logger } from '@/functions/utils';
import { GeminiUsageModel } from '@/models';
import type { GeminiRequest, GeminiResponse } from '@/types';
import { holdUsage, peekBalance, releaseHold, renewHold, spendUsage } from './balances';
import { payerOf } from './payer';
import { remainingUsd, tokenTotal, usdOf } from './spend';

interface CallerScope {
  req: Request;
  by?: Promise<string>;
}

// Gemini runs deep inside services, so the request that led to a call is carried along with it
const scopes = new AsyncLocalStorage<CallerScope>();

export const trackGeminiCaller = (req: Request, _res: Response, next: NextFunction): void => scopes.run({ req }, next);

// One lookup per request, however many Gemini calls it makes
const payerIn = (scope: CallerScope): Promise<string> => {
  scope.by ??= payerOf(scope.req).catch((error: unknown) => {
    scope.by = undefined;
    throw error;
  });
  return scope.by;
};

// Best effort: a failed write never breaks the Gemini reply
export const recordGeminiUsage = async (
  request: GeminiRequest,
  usage: GeminiResponse['usageMetadata'],
): Promise<void> => {
  const scope = scopes.getStore();
  if (!scope) return;
  try {
    const by = await payerIn(scope);
    const { questionId } = scope.req.params;
    const tokens = {
      input: usage?.promptTokenCount ?? 0,
      cached: usage?.cachedContentTokenCount ?? 0,
      output: usage?.candidatesTokenCount ?? 0,
      thinking: usage?.thoughtsTokenCount ?? 0,
    };
    const usd = usdOf(tokens, new Date());
    await GeminiUsageModel.create({
      by,
      feature: request.feature,
      questionId: questionId ? String(questionId) : null,
      tokens,
      details: request.details,
    });
    await spendUsage(by, usd, tokenTotal(tokens), questionId ? String(questionId) : null);
  } catch (error) {
    Logger.error('Recording Gemini usage failed:', error);
  }
};

export const isOutOfUsage = (error: unknown): boolean =>
  error instanceof Error && error.message === USAGE_ERRORS.askerOutOfUsage;

const checkIn = (scope: CallerScope | undefined): string | null => {
  const questionId = scope?.req.params.questionId;
  return questionId ? String(questionId) : null;
};

export const holdCheckUsage = async (usd: number): Promise<void> => {
  const scope = scopes.getStore();
  const questionId = checkIn(scope);
  if (!scope || !questionId) return;
  if (!(await holdUsage(await payerIn(scope), questionId, usd))) throw new Error(USAGE_ERRORS.askerOutOfUsage);
};

export const renewCheckHold = async (): Promise<void> => {
  const scope = scopes.getStore();
  const questionId = checkIn(scope);
  if (scope && questionId) await renewHold(await payerIn(scope), questionId);
};

export const releaseCheckHold = async (): Promise<void> => {
  const scope = scopes.getStore();
  const questionId = checkIn(scope);
  if (!scope || !questionId) return;
  try {
    await releaseHold(await payerIn(scope), questionId);
  } catch (error) {
    Logger.error('Releasing a usage hold failed:', error);
  }
};

// A started check may run past the usage left, but only up to OVERDRAFT_MAX_USD
export const assertUsageFor = async (feature: string): Promise<void> => {
  const scope = scopes.getStore();
  if (!scope) return;
  const overdraft = OVERDRAFT_FEATURES.includes(feature);
  const balance = await peekBalance(await payerIn(scope));
  const left = remainingUsd(balance, new Date());
  if (overdraft && left <= -OVERDRAFT_MAX_USD) throw new Error(USAGE_ERRORS.askerOutOfUsage);
  if (!overdraft && left <= 0) throw new Error(USAGE_ERRORS.exhaustedCall);
};
