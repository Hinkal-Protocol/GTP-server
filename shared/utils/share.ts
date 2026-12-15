import { ACCOUNT_NAMES } from '../constants/share.constants';
import type { ArtifactDisclosure, EvidenceSourceId } from '../types';
import { AccountId } from '../types/connector.types';

const answerSources = (disclosure: ArtifactDisclosure | undefined): EvidenceSourceId[] => {
  const found = [...new Set((disclosure?.reasons ?? []).map(({ source }) => source))];
  return found.length ? found : [...new Set(disclosure?.sources_used ?? [])];
};

const andList = (items: string[]): string =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

export const answerSourceNames = (disclosure: ArtifactDisclosure | undefined): string =>
  andList(answerSources(disclosure).map((source) => ACCOUNT_NAMES[source as AccountId]));
