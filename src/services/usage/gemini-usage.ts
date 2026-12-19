import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';
import { API_ERROR_CODES } from '@gtp/shared';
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
  answererPays?: boolean;
}

// Gemini runs deep inside services, so the request that led to a call is carried along with it
const scopes = new AsyncLocalStorage<CallerScope>();

export const trackGeminiCaller = (req: Request, _res: Response, next: NextFunction): void => scopes.run({ req }, next);

export const unbilled = <T>(run: () => Promise<T>): Promise<T> => scopes.exit(run);

// One lookup per request, however many Gemini calls it makes
const payerIn = (scope: CallerScope): Promise<string> => {
  scope.by ??= payerOf(scope.req).catch((error: unknown) => {
    scope.by = undefined;
    throw error;
  });
  return scope.by;
};

export const chargeAnswerer = (payer: string): void => {
  const scope = scopes.getStore();
  if (!scope) return;
  scope.by = Promise.resolve(payer);
  scope.answererPays = true;
};

export const answererPays = (): boolean => Boolean(scopes.getStore()?.answererPays);

export const scopedPayerOf = (req: Request): Promise<string> => {
  const scope = scopes.getStore();
  return scope ? payerIn(scope) : payerOf(req);
};

const outOfUsageError = (scope: CallerScope | undefined): Error =>
  new Error(scope?.answererPays ? USAGE_ERRORS.answererOutOfUsage : USAGE_ERRORS.askerOutOfUsage);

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

export const isAnswererOutOfUsage = (error: unknown): boolean =>
  error instanceof Error && error.message === USAGE_ERRORS.answererOutOfUsage;

export const isOutOfUsage = (error: unknown): boolean =>
  isAnswererOutOfUsage(error) || (error instanceof Error && error.message === USAGE_ERRORS.askerOutOfUsage);

export const outOfUsageReply = (error: unknown): { error: string; code: string } =>
  isAnswererOutOfUsage(error)
    ? { error: USAGE_ERRORS.answererOutOfUsage, code: API_ERROR_CODES.answererOutOfUsage }
    : { error: USAGE_ERRORS.askerOutOfUsage, code: API_ERROR_CODES.askerOutOfUsage };

const checkIn = (scope: CallerScope | undefined): string | null => {
  const questionId = scope?.req.params.questionId;
  return questionId ? String(questionId) : null;
};

export const holdCheckUsage = async (usd: number): Promise<void> => {
  const scope = scopes.getStore();
  const questionId = checkIn(scope);
  if (!scope || !questionId) return;
  if (!(await holdUsage(await payerIn(scope), questionId, usd))) throw outOfUsageError(scope);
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
  if (overdraft && left <= -OVERDRAFT_MAX_USD) throw outOfUsageError(scope);
  if (!overdraft && left <= 0) throw new Error(USAGE_ERRORS.exhaustedCall);
};
