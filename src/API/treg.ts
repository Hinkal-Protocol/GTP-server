import {
  PUBLIC_PROFILE_TEXT_MAX,
  TREG_API_KEY,
  TREG_LOG_NAME,
  TREG_MAX_COST_USD,
  TREG_PEOPLE_ENRICH_URL,
  TREG_PREFERRED_PROVIDER,
  WORK_HISTORY_MAX,
  WORK_HISTORY_READERS,
  WORK_PERIOD_MONTH,
} from '@/constants';
import { Logger } from '@/functions/utils';
import type { PublicProfile, TregEnrichResponse, WorkHistoryReader, WorkPeriod } from '@/types';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const field = (value: unknown): string | null =>
  typeof value === 'string' && value.trim()
    ? value.replace(/\s+/g, ' ').trim().slice(0, PUBLIC_PROFILE_TEXT_MAX)
    : null;

const logName = (value: unknown): string =>
  typeof value === 'string' && TREG_LOG_NAME.test(value) ? value : 'unknown';

const valueAt = (value: unknown, path: string[]): unknown =>
  path.reduce<unknown>((current, key) => (isRecord(current) ? current[key] : undefined), value);

const firstAt = (entry: Record<string, unknown>, paths: string[][]): unknown =>
  paths.map((path) => valueAt(entry, path)).find((value) => value !== undefined && value !== null);

const monthOf = (value: unknown): string | null =>
  typeof value === 'string' ? (value.match(WORK_PERIOD_MONTH)?.[0] ?? null) : null;

const periodOf = (entry: unknown, reader: WorkHistoryReader): WorkPeriod[] => {
  if (!isRecord(entry)) return [];
  const title = field(firstAt(entry, reader.title));
  const from = monthOf(firstAt(entry, reader.from));
  if (!title || !from) return [];
  return [
    {
      title,
      organization: field(firstAt(entry, reader.organization)),
      domain: field(firstAt(entry, reader.domain)),
      from,
      to: monthOf(firstAt(entry, reader.to)),
    },
  ];
};

const workHistoryOf = (raw: unknown, servedBy: unknown): WorkPeriod[] => {
  const reader =
    typeof servedBy === 'string' && Object.hasOwn(WORK_HISTORY_READERS, servedBy)
      ? WORK_HISTORY_READERS[servedBy]
      : undefined;
  const list = reader ? valueAt(raw, reader.list) : undefined;
  if (!reader || !Array.isArray(list)) return [];
  return list
    .flatMap((entry) => periodOf(entry, reader))
    .sort((a, b) => (b.from ?? '').localeCompare(a.from ?? ''))
    .slice(0, WORK_HISTORY_MAX);
};

export const enrichPersonByEmail = async (email: string, signal: AbortSignal): Promise<PublicProfile | null> => {
  const response = await fetch(TREG_PEOPLE_ENRICH_URL, {
    method: 'POST',
    headers: {
      'X-Treg-Token': TREG_API_KEY,
      'X-Treg-Route-Max-Cost': TREG_MAX_COST_USD,
      'X-Treg-Route-Prefer': TREG_PREFERRED_PROVIDER,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({ email }),
    signal,
  });
  if (!response.ok) throw new Error(`treg people lookup failed (${response.status})`);

  const { output, raw, _treg: meta } = (await response.json()) as TregEnrichResponse;
  const profile: PublicProfile = {
    title: field(output?.title),
    company: field(output?.company),
    companyDomain: field(output?.company_domain),
    history: workHistoryOf(raw, meta?.served_by),
  };
  const hit = Boolean(profile.title || profile.company || profile.history.length);
  Logger.log(`[treg] servedBy=${logName(meta?.served_by)} hit=${hit} history=${profile.history.length}`);
  return hit ? profile : null;
};
