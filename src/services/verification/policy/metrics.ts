import type { EvidenceEvent } from '@/types';

export const sourcesUsed = (events: EvidenceEvent[]) => [...new Set(events.map((e) => e.source))];
