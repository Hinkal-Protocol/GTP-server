import { Request, Response } from 'express';
import { HttpStatus } from '@gtp/shared';
import { trusted } from 'mongoose';
import { ERROR_MESSAGES, GEMINI_TOKEN_KEYS, GEMINI_USD_KEYS, GEMINI_USD_PER_MILLION } from '@/constants';
import { Logger } from '@/functions/utils';
import { GeminiUsageModel, RequestModel } from '@/models';
import { askerWording } from '@/services/requests/requests';
import type { GeminiDetails, GeminiFeatureUsage, GeminiUsageTotals, GeminiUserUsage, QuestionRecord } from '@/types';

type UsageRow = GeminiUsageTotals & {
  _id: { by: string; feature: string; questionId: string | null };
  details: GeminiDetails[];
  createdAt: Date;
};

type QuestionInfo = Pick<QuestionRecord, 'questionId' | 'predicate' | 'connected'>;

const SUMMED_KEYS = ['calls', ...GEMINI_TOKEN_KEYS, 'uncachedInput', ...GEMINI_USD_KEYS] as const;

const noTotals = (): GeminiUsageTotals =>
  Object.fromEntries(SUMMED_KEYS.map((key) => [key, 0])) as Record<(typeof SUMMED_KEYS)[number], number>;

const addTotals = (total: GeminiUsageTotals, part: GeminiUsageTotals) => {
  for (const key of SUMMED_KEYS) total[key] += part[key];
};

const UNCACHED_INPUT = { $subtract: ['$tokens.input', '$tokens.cached'] };

type GeminiPrice = (typeof GEMINI_USD_PER_MILLION)[number];

const pricesFor = (asOf: unknown): readonly GeminiPrice[] => {
  const date = typeof asOf === 'string' ? new Date(asOf) : undefined;
  if (!date || Number.isNaN(date.getTime())) return GEMINI_USD_PER_MILLION;
  const chosen = GEMINI_USD_PER_MILLION.find((price) => date >= price.from);
  return chosen ? [{ ...chosen, from: new Date(0) }] : GEMINI_USD_PER_MILLION;
};

const usdSum = (prices: readonly GeminiPrice[], tokens: unknown, rate: 'input' | 'cached' | 'output') => ({
  $sum: {
    $switch: {
      branches: prices.map((price) => ({
        case: { $gte: ['$createdAt', price.from] },
        then: { $divide: [{ $multiply: [tokens, price[rate]] }, 1_000_000] },
      })),
      default: 0,
    },
  },
});

const sumDetails = (all: GeminiDetails[]): GeminiDetails => {
  const total: GeminiDetails = {};
  for (const details of all) for (const [key, count] of Object.entries(details)) total[key] = (total[key] ?? 0) + count;
  return total;
};

const byCost = (a: GeminiUsageTotals, b: GeminiUsageTotals) => b.usd - a.usd;

// One row per user, feature and question, newest question first
const usageRows = (prices: readonly GeminiPrice[]) =>
  GeminiUsageModel.aggregate<UsageRow>([
    {
      $group: {
        _id: { by: '$by', feature: '$feature', questionId: '$questionId' },
        calls: { $sum: 1 },
        ...Object.fromEntries(GEMINI_TOKEN_KEYS.map((key) => [key, { $sum: `$tokens.${key}` }])),
        // Input counts include cached tokens, so only the rest is billed at the input price; thinking is billed as output
        uncachedInput: { $sum: UNCACHED_INPUT },
        inputUsd: usdSum(prices, UNCACHED_INPUT, 'input'),
        cachedUsd: usdSum(prices, '$tokens.cached', 'cached'),
        outputUsd: usdSum(prices, '$tokens.output', 'output'),
        thinkingUsd: usdSum(prices, '$tokens.thinking', 'output'),
        details: { $push: { $ifNull: ['$details', {}] } },
        createdAt: { $min: '$createdAt' },
      },
    },
    { $set: { usd: { $add: ['$inputUsd', '$cachedUsd', '$outputUsd', '$thinkingUsd'] } } },
    { $sort: { createdAt: -1 } },
  ]).allowDiskUse(true);

// Answering calls count for the asker, so their questions sit on requests they made (indexed)
const questionsFor = async (rows: UsageRow[]): Promise<Map<string, QuestionInfo>> => {
  const questionIds = rows.flatMap(({ _id }) => (_id.questionId ? [_id.questionId] : []));
  if (!questionIds.length) return new Map();
  const requests = await RequestModel.find(
    {
      requesterEmail: trusted({ $in: [...new Set(rows.map(({ _id }) => _id.by))] }),
      'questions.questionId': trusted({ $in: questionIds }),
    },
    { _id: 0, 'questions.questionId': 1, 'questions.predicate': 1, 'questions.connected': 1 },
  ).lean<Array<{ questions: QuestionInfo[] }>>();
  return new Map(requests.flatMap((request) => request.questions).map((question) => [question.questionId, question]));
};

// Users, each with their features, each answering feature with one line per question
const usersFrom = (rows: UsageRow[], questions: Map<string, QuestionInfo>): GeminiUserUsage[] => {
  const users = new Map<string, GeminiUserUsage>();
  const features = new Map<string, GeminiFeatureUsage>();
  for (const { _id: group, details, createdAt, ...totals } of rows) {
    let user = users.get(group.by);
    if (!user) users.set(group.by, (user = { by: group.by, ...noTotals(), features: [] }));
    const featureKey = `${group.by}\n${group.feature}`;
    let feature = features.get(featureKey);
    if (!feature) {
      features.set(featureKey, (feature = { feature: group.feature, ...noTotals(), questions: [] }));
      user.features.push(feature);
    }
    addTotals(user, totals);
    addTotals(feature, totals);
    if (group.questionId) {
      const question = questions.get(group.questionId);
      feature.questions.push({
        questionId: group.questionId,
        question: question ? askerWording(question) : null,
        connected: question?.connected ?? [],
        details: sumDetails(details),
        createdAt,
        ...totals,
      });
    }
  }

  const sorted = [...users.values()].sort(byCost);
  for (const user of sorted) user.features.sort(byCost);
  return sorted;
};

// Everything the admin page shows, in one response
export const listGeminiUsage = async (req: Request, res: Response) => {
  try {
    const rows = await usageRows(pricesFor(req.query.pricesFrom));
    const users = usersFrom(rows, await questionsFor(rows));
    const total = noTotals();
    for (const user of users) addTotals(total, user);
    return res.status(HttpStatus.Ok).json({ users, total, prices: GEMINI_USD_PER_MILLION });
  } catch (error) {
    Logger.error('listing Gemini usage failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
