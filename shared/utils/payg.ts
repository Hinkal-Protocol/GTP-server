import { PAYG_MIN_LIMIT_USD } from '../constants';
import type { UsagePaygPart } from '../types';

export const paygLimitProblem = (limitUsd: number, payg: UsagePaygPart | null): string => {
  const usedUsd = payg?.on ? payg.usedUsd : 0;
  const least = Math.max(PAYG_MIN_LIMIT_USD, Math.ceil(usedUsd));
  if (limitUsd >= least) return '';
  if (least === PAYG_MIN_LIMIT_USD) return `Set a limit of at least $${PAYG_MIN_LIMIT_USD}.`;
  return `You’ve used $${usedUsd.toFixed(2)} this month, so set a limit of at least $${least}.`;
};
