import type { CheckDepth } from '@gtp/shared';
import {
  CHECK_CHARS_PER_TOKEN,
  CHECK_COST_FACTOR,
  CHECK_OTHER_CALLS_USD,
  CHECK_OUTPUT_PER_INPUT,
  CHECK_PROMPT_CACHED_SHARE,
  CHECK_RESERVE_USD,
  CHECK_TOKENS_PER_FILE,
} from '@/constants';
import type { RawEvidenceItem } from '@/types';
import { usdOf } from '../../usage/spend';
import { extractionInputOf } from '../evidence/extract';

export const checkCostOf = (items: RawEvidenceItem[], depth?: CheckDepth): number => {
  const { chars, files, repeatedSystemChars } = extractionInputOf(items, depth);
  const input = Math.ceil(chars / CHECK_CHARS_PER_TOKEN) + files * CHECK_TOKENS_PER_FILE;
  const cached = Math.floor((repeatedSystemChars / CHECK_CHARS_PER_TOKEN) * CHECK_PROMPT_CACHED_SHARE);
  const output = Math.ceil(input * CHECK_OUTPUT_PER_INPUT);
  const usd = (usdOf({ input, cached, output, thinking: 0 }, new Date()) + CHECK_OTHER_CALLS_USD) * CHECK_COST_FACTOR;
  return Math.max(CHECK_RESERVE_USD, usd);
};
