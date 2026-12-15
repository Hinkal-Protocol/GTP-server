import type { MethodCard } from '@gtp/shared';

// Shown to both the asker and the subject, so it must not restate the question
// in either person's voice.
export const methodCardFor = (): MethodCard => ({
  label: 'Checked against connected accounts',
  reads: 'Gmail, plus GitHub, Slack and Granola if you add them for this check.',
  threshold: 'Answers from what the connected accounts show. When the evidence is thin, the answer says so.',
  answers: 'A written answer.',
});
