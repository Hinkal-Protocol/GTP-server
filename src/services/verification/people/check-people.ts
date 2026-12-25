import { trusted } from 'mongoose';
import { mapWithConcurrency } from '@gtp/shared';
import { enrichPersonByEmail } from '@/API';
import {
  AUTOMATED_SENDER,
  EVIDENCE_SECRET,
  ISO_MONTH_LENGTH,
  ISO_YEAR_LENGTH,
  MILLISECONDS_PER_DAY,
  MILLISECONDS_PER_YEAR,
  PEOPLE_CHECK_KEY_LABEL,
  PEOPLE_CHECK_TTL_DAYS,
  PEOPLE_LOOKUP_CONCURRENCY,
  PEOPLE_LOOKUP_TIMEOUT_MS,
  PEOPLE_LOOKUPS_MAX,
} from '@/constants';
import { hmacSha256 } from '@/functions/crypto/hash';
import { Logger, messageFrom } from '@/functions/utils';
import { PeopleCheckModel } from '@/models';
import type {
  PersonCheck,
  PersonRole,
  PublicProfile,
  SenderProfile,
  StatedRole,
  WorkPeriod,
  Workplaces,
} from '@/types';
import { registrableDomainOf } from '../evidence/senders';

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

const covers = ({ from, to }: WorkPeriod, month: string): boolean => monthStart(from) <= month && monthEnd(to) >= month;

const periodsCovering = (history: WorkPeriod[], months: Set<string>): WorkPeriod[] =>
  history.filter((period) => [...months].some((month) => covers(period, month)));

const hostOf = (website: string): string =>
  website
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0];

const wordsOf = (organization: string | null): string[] =>
  (organization ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const isNamedLikeDomain = (organization: string | null, domain: string): boolean => {
  const label = registrableDomainOf(domain).split('.')[0].replaceAll('-', '');
  const words = wordsOf(organization);
  return words.some((_, index) => words.slice(0, index + 1).join('') === label);
};

const isAtDomain = (organization: string | null, website: string | null, domain: string): boolean =>
  (Boolean(website) && registrableDomainOf(hostOf(website ?? '')) === registrableDomainOf(domain)) ||
  isNamedLikeDomain(organization, domain);

const isSameCompany = (one: string | null, other: string | null): boolean => {
  const [short, long] = [wordsOf(one), wordsOf(other)].sort((a, b) => a.length - b.length);
  return short.length > 0 && short.every((word, index) => long[index] === word);
};

const periodsOf = ({ title, company, companyDomain, history }: PublicProfile, checkedAt: Date): WorkPeriod[] => {
  const listed = history ?? [];
  const atCompany = listed.filter(({ organization }) => isSameCompany(organization, company));
  if (!title || atCompany.some((job) => !job.to || job.title.toLowerCase() === title.toLowerCase())) return listed;
  const yearAgo = new Date(checkedAt.getTime() - MILLISECONDS_PER_YEAR).toISOString().slice(0, ISO_MONTH_LENGTH);
  const from = [yearAgo, ...atCompany.map(({ to }) => monthEnd(to))].sort().at(-1) ?? yearAgo;
  return [...listed, { title, organization: company, domain: companyDomain, from, to: null }];
};

const provenRolesOf = (
  person: SenderProfile,
  check: PersonCheck | undefined,
  { companies, subjectDomain }: Workplaces,
): WorkPeriod[] => {
  if (!check?.profile) return [];
  const { company, companyDomain } = check.profile;
  const covering = periodsCovering(periodsOf(check.profile, check.checkedAt), person.months);
  if (person.personal) {
    return covering.filter(
      ({ organization, domain }) =>
        isAtDomain(organization, domain, subjectDomain) ||
        companies.some((named) => isSameCompany(organization, named)),
    );
  }

  const isAtWork = isAtDomain(company, companyDomain, person.domain);
  return covering.filter(
    ({ organization, domain }) =>
      isAtDomain(organization, domain, person.domain) || (isAtWork && isSameCompany(organization, company)),
  );
};

const overlaps = (period: WorkPeriod, { from, to }: StatedRole): boolean =>
  monthStart(period.from) <= to.slice(0, ISO_MONTH_LENGTH) && monthEnd(period.to) >= from.slice(0, ISO_MONTH_LENGTH);

export const personRolesOf = (
  person: SenderProfile | undefined,
  stated: StatedRole[],
  check: PersonCheck | undefined,
  workplaces: Workplaces,
): PersonRole[] => {
  const proven = person ? provenRolesOf(person, check, workplaces) : [];
  const isSameTitle = (period: WorkPeriod, role: StatedRole): boolean =>
    period.title.toLowerCase() === role.title.toLowerCase();
  const isStated = (period: WorkPeriod): boolean => stated.some((role) => isSameTitle(period, role));
  const unconfirmed = stated.filter(
    (role) => !proven.some((period) => isSameTitle(period, role) && overlaps(period, role)),
  );
  return [...proven.filter(isStated), ...proven.filter((period) => !isStated(period))].map((period) => {
    const { title, organization, from, to } = period;
    const replaces = [...new Set(unconfirmed.filter((role) => overlaps(period, role)).map((role) => role.title))];
    return { title, organization, from, to, ...(replaces.length > 0 && { replaces }) };
  });
};
