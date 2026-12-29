import type { AskerOutcome } from '@/types';

export const ASKER_ERRORS = {
  requesterEmailRequired: 'Add your email so the answer can reach you.',
} as const;

export const ASKER_OUTCOME = {
  answered: 'answered',
  declined: 'declined',
} as const;

export const ASKER_EMAIL_SUBJECTS: Record<AskerOutcome, (subjectName: string) => string> = {
  [ASKER_OUTCOME.answered]: (subjectName) => `Your answer about ${subjectName} is ready`,
  [ASKER_OUTCOME.declined]: (subjectName) => `${subjectName} chose not to answer`,
};
