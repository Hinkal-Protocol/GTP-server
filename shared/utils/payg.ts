import { PAYG_MAX_LIMIT_USD, PAYG_MIN_LIMIT_USD } from '../constants';
import type { UsagePaygPart } from '../types';

const usedOf = (payg: UsagePaygPart | null): number => (payg?.on ? payg.usedUsd : 0);

// In debt, the limit must also leave room for one check, which needs strictly more than the reserve left
const paygLeastLimit = (payg: UsagePaygPart | null): number => {
  const used = usedOf(payg);
  if (!payg?.owedUsd) return Math.max(PAYG_MIN_LIMIT_USD, Math.ceil(used));
  return Math.max(PAYG_MIN_LIMIT_USD, Math.floor(used + payg.owedUsd + payg.checkReserveUsd) + 1);
};

export const paygOwedNote = (payg: UsagePaygPart | null): string =>
  payg?.owedUsd
    ? `You’ve gone $${payg.owedUsd.toFixed(2)} over your usage, so your limit needs to be at least $${paygLeastLimit(payg)}.`
    : '';

export const paygLimitProblem = (limitUsd: number, payg: UsagePaygPart | null): string => {
  if (limitUsd > PAYG_MAX_LIMIT_USD) return `Set a limit of at most $${PAYG_MAX_LIMIT_USD.toLocaleString('en-US')}.`;
  const least = paygLeastLimit(payg);
  if (limitUsd >= least) return '';
  if (payg?.owedUsd) return paygOwedNote(payg);
  if (least === PAYG_MIN_LIMIT_USD) return `Set a limit of at least $${PAYG_MIN_LIMIT_USD}.`;
  return `You’ve used $${usedOf(payg).toFixed(2)} this month, so set a limit of at least $${least}.`;
};
