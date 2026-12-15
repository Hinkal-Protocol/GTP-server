import { trusted } from 'mongoose';
import { mapWithConcurrency } from '@gtp/shared';
import { enrichPersonByEmail } from '@/API';
import {
  AUTOMATED_SENDER,
  EVIDENCE_SECRET,
  ISO_MONTH_LENGTH,
  ISO_YEAR_LENGTH,
  MILLISECONDS_PER_DAY,
  PEOPLE_CHECK_KEY_LABEL,
  PEOPLE_CHECK_TTL_DAYS,
  PEOPLE_LOOKUP_CONCURRENCY,
  PEOPLE_LOOKUP_TIMEOUT_MS,
  PEOPLE_LOOKUPS_MAX,
} from '@/constants';
import { hmacSha256 } from '@/functions/crypto/hash';
import { Logger, messageFrom } from '@/functions/utils';
import { PeopleCheckModel } from '@/models';
import type { PersonCheck, SenderProfile, WorkPeriod } from '@/types';

const keyOf = (address: string): string => hmacSha256(EVIDENCE_SECRET, `${PEOPLE_CHECK_KEY_LABEL}${address}`);

const isLookupWorthy = (person: SenderProfile): boolean => !AUTOMATED_SENDER.test(person.address);

const lookUp = async (address: string): Promise<PersonCheck> => {
  const profile = await enrichPersonByEmail(address, AbortSignal.timeout(PEOPLE_LOOKUP_TIMEOUT_MS));
  const check: PersonCheck = { status: profile ? 'found' : 'not_found', profile, checkedAt: new Date() };
  await PeopleCheckModel.updateOne(
    { key: keyOf(address) },
    {
      $set: {
        ...check,
        expiresAt: new Date(check.checkedAt.getTime() + PEOPLE_CHECK_TTL_DAYS * MILLISECONDS_PER_DAY),
      },
    },
    { upsert: true },
  );
  return check;
};

export const checkPeople = async (people: SenderProfile[]): Promise<Map<string, PersonCheck>> => {
  const checks = new Map<string, PersonCheck>();

  const addresses = people
    .filter(isLookupWorthy)
    .map((person) => person.address)
    .slice(0, PEOPLE_LOOKUPS_MAX);
  if (!addresses.length) return checks;

  const byKey = new Map(addresses.map((address) => [keyOf(address), address]));
  const cached = await PeopleCheckModel.find({ key: trusted({ $in: [...byKey.keys()] }) }).lean();
  for (const { key, status, profile, checkedAt } of cached) {
    const address = byKey.get(key);
    if (address) checks.set(address, { status, profile, checkedAt });
  }

  const missing = addresses.filter((address) => !checks.has(address));
  const looked = await mapWithConcurrency(missing, PEOPLE_LOOKUP_CONCURRENCY, lookUp);
  looked.forEach((result, index) => {
    if (result.status === 'fulfilled') checks.set(missing[index], result.value);
  });

  const failures = looked.flatMap((result) =>
    result.status === 'rejected' ? [messageFrom(result.reason, 'unknown')] : [],
  );
  const failed = failures.length;
  if (failed) {
    const reasons = [...new Set(failures)].map((reason) => `${reason} x${failures.filter((f) => f === reason).length}`);
    Logger.warn(`[people-check] lookups failed: ${reasons.join('; ')}`);
  }
  const withHistory = [...checks.values()].filter(({ profile }) => profile?.history?.length).length;
  Logger.log(
    `[people-check] cited=${people.length} cached=${cached.length} looked=${missing.length} failed=${failed} withHistory=${withHistory}`,
  );
  return checks;
};

const monthStart = (value: string | null): string => {
  if (!value) return '0000-01';
  return value.length === ISO_YEAR_LENGTH ? `${value}-01` : value;
};

const monthEnd = (value: string | null): string => {
  if (!value) return '9999-12';
  return value.length === ISO_YEAR_LENGTH ? `${value}-12` : value;
};

export const periodsCovering = (history: WorkPeriod[], firstSeen: string, lastSeen: string): WorkPeriod[] =>
  history.filter(
    (period) =>
      monthStart(period.from) <= lastSeen.slice(0, ISO_MONTH_LENGTH) &&
      monthEnd(period.to) >= firstSeen.slice(0, ISO_MONTH_LENGTH),
  );
