import { GEMINI_USD_PER_MILLION } from '@/constants';

export type GeminiPrice = (typeof GEMINI_USD_PER_MILLION)[number];

export const UNCACHED_INPUT = { $subtract: ['$tokens.input', '$tokens.cached'] };

export const usdSum = (prices: readonly GeminiPrice[], tokens: unknown, rate: 'input' | 'cached' | 'output') => ({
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

// Input counts include cached tokens, so only the rest is billed at the input price; thinking is billed as output
export const costFields = (prices: readonly GeminiPrice[] = GEMINI_USD_PER_MILLION) => ({
  inputUsd: usdSum(prices, UNCACHED_INPUT, 'input'),
  cachedUsd: usdSum(prices, '$tokens.cached', 'cached'),
  outputUsd: usdSum(prices, '$tokens.output', 'output'),
  thinkingUsd: usdSum(prices, '$tokens.thinking', 'output'),
});

export const COST_USD = { $add: ['$inputUsd', '$cachedUsd', '$outputUsd', '$thinkingUsd'] };
