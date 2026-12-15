import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';
import { OVERDRAFT_FEATURES, USAGE_ERRORS } from '@/constants';
import { Logger } from '@/functions/utils';
import { GeminiUsageModel } from '@/models';
import type { GeminiRequest, GeminiResponse } from '@/types';
import { peekBalance, spendUsage } from './balances';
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
    await spendUsage(by, usd, tokenTotal(tokens));
  } catch (error) {
    Logger.error('Recording Gemini usage failed:', error);
  }
};

export const assertUsageFor = async (feature: string): Promise<void> => {
  const scope = scopes.getStore();
  if (!scope || OVERDRAFT_FEATURES.includes(feature)) return;
  const balance = await peekBalance(await payerIn(scope));
  if (remainingUsd(balance, new Date()) <= 0) throw new Error(USAGE_ERRORS.exhaustedCall);
};
