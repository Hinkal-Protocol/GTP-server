import { answerSourceNames, type ArtifactDisclosure, WEB_ORIGIN } from '@gtp/shared';
import { shareImageUrl } from '@/API';
import type { AnswerPreview } from '@/types';

interface AnswerPreviewInput {
  question: string;
  name: string | undefined;
  disclosure: ArtifactDisclosure;
  image: string | null | undefined;
}

export const answerPreviewOf = ({ question, name, disclosure, image }: AnswerPreviewInput): AnswerPreview => ({
  title: name ? `${name} shared a verified answer` : 'A verified answer, shared on GTP',
  description: `Shared exactly as GTP wrote it, verified straight from ${name ? `${name}'s` : 'their'} ${answerSourceNames(disclosure)}.`,
  image: image ? shareImageUrl(image) : `${WEB_ORIGIN}/og-image.png`,
  imageAlt: `Q: ${question}`,
});
