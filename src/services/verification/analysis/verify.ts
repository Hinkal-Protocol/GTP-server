import {
  type ArtifactAccount,
  CHECK_STAGE,
  type CheckChoice,
  type CheckDepth,
  type CheckStage,
  type EvidenceSourceId,
  type Predicate,
  type VerificationArtifact,
} from '@gtp/shared';
import { collect } from '../evidence/collect';
import { extractEvents } from '../evidence/extract';
import { senderListOf, withSenders } from '../evidence/senders';
import { checkPeople } from '../people/check-people';
import { judgeQuestion } from '../policy/judge';
import type { Analysis, AskerIdentity, EvidenceCoverage, RawEvidenceItem, SourceProfile, WorkItem } from '@/types';
import { ATTACHMENT_ID_MARK, MILLISECONDS_PER_YEAR } from '@/constants';
import { firstNameFromNames, questionWithFile } from '@/functions/utils';
import { holdCheckUsage } from '@/services/usage/gemini-usage';
import { checkCostOf } from './check-cost';

const coverageOf = (items: RawEvidenceItem[]): EvidenceCoverage => {
  const dates = items.map((item) => item.content.date).sort();
  const bySource: Record<string, number> = {};
  for (const item of items) bySource[item.provenance.source] = (bySource[item.provenance.source] ?? 0) + 1;
  return {
    items_read: items.length,
    by_source: bySource,
    period: dates.length ? { start: dates[0], end: dates[dates.length - 1] } : null,
  };
};

export const analyze = async (input: {
  requestId: string | null;
  subjectEmail: string;
  items: WorkItem[];
  ownEmails: string[];
  subjectNames?: string[];
  accountName?: string;
  predicate: Predicate | null;
  sources?: SourceProfile[];
  asker?: AskerIdentity | null;
  prior?: string;
  purpose?: string;
  claims?: string[];
  shows?: string;
  depth?: CheckDepth;
  exclusions?: string;
  language?: string;
  onStage?: (stage: CheckStage) => Promise<void>;
}): Promise<Analysis> => {
  const items = collect(input.items, input.subjectEmail, input.ownEmails);
  const claims = input.claims ?? [];
  const shows = input.shows ?? '';
  const asked = input.predicate?.subject ?? input.predicate?.question;
  await holdCheckUsage(checkCostOf(items, input.depth));
  const subjectName = firstNameFromNames([
    ...(input.accountName ? [input.accountName] : []),
    ...(input.subjectNames ?? []),
  ]);
  await input.onStage?.(CHECK_STAGE.extracting);
  const extraction = await extractEvents(
    items,
    input.subjectEmail,
    questionWithFile(asked ?? '', claims, shows),
    input.asker ?? null,
    input.subjectNames ?? [],
    input.exclusions ?? '',
    input.depth,
    subjectName,
  );
  // With EXCLUDED, only items behind surviving events count, so the period read and the senders' dates never show an
  // excluded one. A surviving attachment keeps its email, which carries its sender.
  const kept = new Set(extraction.events.map((event) => event.source_commitment));
  const keptItems = items.filter((item) => kept.has(item.provenance.content_hash));
  const parents = new Set(keptItems.map((item) => item.id.split(ATTACHMENT_ID_MARK)[0]));
  const covered = input.exclusions
    ? items.filter((item) => kept.has(item.provenance.content_hash) || parents.has(item.id))
    : items;
  const senders = senderListOf(covered, extraction.events);
  const events = withSenders(extraction.events, senders);
  const { usedFallback, itemsAnalyzed } = extraction;

  if (input.predicate) await input.onStage?.(CHECK_STAGE.judging);
  const result = input.predicate
    ? await judgeQuestion(events, input.predicate, {
        asker: input.asker ?? null,
        coverage: { ...coverageOf(covered), ...(input.sources?.length && { sources: input.sources }) },
        prior: input.prior ?? '',
        purpose: input.purpose ?? '',
        subjectName,
        ...(claims.length > 0 && { claims }),
        ...(shows && { shows }),
        ...(input.depth && { depth: input.depth }),
        ...(input.exclusions && { exclusions: input.exclusions }),
        ...(input.language && { language: input.language }),
        senders,
        checkPeople,
      })
    : null;

  return {
    requestId: input.requestId,
    events,
    itemsAnalyzed,
    usedFallback,
    result,
  };
};

// Every searched account is listed, even one that gave no evidence for the answer. A connected source the browser could
// not read is listed apart, so the answer shows it was not used.
export const buildArtifact = (
  analysis: Analysis,
  accounts: ArtifactAccount[] = [],
  searched: EvidenceSourceId[] = [],
  unread: EvidenceSourceId[] = [],
  choice: Pick<CheckChoice, 'depth' | 'exclusionsNote'> | null = null,
  granolaHistoryDays: number | null = null,
): VerificationArtifact => {
  if (!analysis.result) throw new Error('Analysis has no policy result');
  const r = analysis.result;
  const sources = [...new Set([...searched, ...(r.disclosure.sources_used ?? [])])].filter(
    (source) => !unread.includes(source),
  );
  const used = accounts.filter((account) => sources.includes(account.source));
  return {
    disclosure: {
      ...r.disclosure,
      sources_used: sources,
      ...(used.length > 0 && { accounts: used }),
      ...(unread.length > 0 && { sources_unread: unread }),
      ...(granolaHistoryDays && sources.includes('granola') && { granola_history_days: granolaHistoryDays }),
      ...(choice && { depth: choice.depth }),
      ...(choice?.exclusionsNote && { excluded: choice.exclusionsNote }),
    },
    timestamp: new Date().toISOString(),
  };
};

export const evidenceSummary = (analysis: Analysis) => {
  const byType = new Map<string, number>();
  for (const e of analysis.events) byType.set(e.event_type, (byType.get(e.event_type) ?? 0) + 1);
  const dates = analysis.events.map((e) => e.timestamp).sort();
  const years =
    dates.length > 1 ? (Date.parse(dates[dates.length - 1]) - Date.parse(dates[0])) / MILLISECONDS_PER_YEAR : 0;
  return {
    itemsAnalyzed: analysis.itemsAnalyzed,
    eventsFound: analysis.events.length,
    yearsCovered: Number(years.toFixed(1)),
    counterparties: new Set(analysis.events.map((e) => e.counterparty_id).filter(Boolean)).size,
    categories: [...byType.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
    usedFallback: analysis.usedFallback,
  };
};
