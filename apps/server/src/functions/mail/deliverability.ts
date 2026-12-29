import { Resolver } from 'node:dns/promises';
import {
  DELIVERABILITY_CACHE_LIMIT,
  DELIVERABILITY_MISS_TTL_MS,
  MILLISECONDS_PER_HOUR,
  MX_LOOKUP_TIMEOUT_MS,
  MX_LOOKUP_TRIES,
  RESERVED_EMAIL_DOMAINS,
  RESERVED_EMAIL_TLDS,
  UNDELIVERABLE,
} from '@/constants';
import { Logger } from '../utils';

const resolver = new Resolver({ timeout: MX_LOOKUP_TIMEOUT_MS, tries: MX_LOOKUP_TRIES });

const cache = new Map<string, { reason: string | null; until: number }>();

const isReserved = (domain: string): boolean =>
  RESERVED_EMAIL_TLDS.includes(domain.split('.').pop() ?? '') ||
  RESERVED_EMAIL_DOMAINS.some((reserved) => domain === reserved || domain.endsWith(`.${reserved}`));

const codeOf = (error: unknown): string => (error as NodeJS.ErrnoException)?.code ?? '';

const missing = (error: unknown): boolean => codeOf(error) === 'ENOTFOUND';
const empty = (error: unknown): boolean => codeOf(error) === 'ENODATA';

const hasAddress = async (domain: string): Promise<boolean> => {
  const found = await Promise.allSettled([resolver.resolve4(domain), resolver.resolve6(domain)]);
  return found.some((lookup) => lookup.status === 'fulfilled' && lookup.value.length > 0);
};

const lookUp = async (domain: string): Promise<string | null> => {
  try {
    const records = await resolver.resolveMx(domain);
    const nullMx = records.length > 0 && records.every((record) => record.exchange === '' || record.exchange === '.');
    if (nullMx) return UNDELIVERABLE.noMail(domain);
    if (records.length) return null;
  } catch (error) {
    if (missing(error)) return UNDELIVERABLE.noDomain(domain);
    if (!empty(error)) throw error;
  }
  return (await hasAddress(domain)) ? null : UNDELIVERABLE.noMail(domain);
};

const remember = (domain: string, reason: string | null): void => {
  if (cache.size >= DELIVERABILITY_CACHE_LIMIT) cache.delete(cache.keys().next().value ?? '');
  cache.set(domain, { reason, until: Date.now() + (reason ? DELIVERABILITY_MISS_TTL_MS : MILLISECONDS_PER_HOUR) });
};

export const undeliverableReason = async (email: string): Promise<string | null> => {
  const domain = email.trim().toLowerCase().split('@').pop()?.replace(/\.$/, '') ?? '';
  if (!domain) return null;
  if (isReserved(domain)) return UNDELIVERABLE.reserved(domain);

  const cached = cache.get(domain);
  if (cached && cached.until > Date.now()) return cached.reason;
  try {
    const reason = await lookUp(domain);
    remember(domain, reason);
    return reason;
  } catch (error) {
    Logger.warn(`email domain lookup failed for ${domain}:`, error);
    return null;
  }
};
