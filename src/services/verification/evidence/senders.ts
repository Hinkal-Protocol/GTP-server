import { slackParticipantTitle } from '@gtp/shared';
import { addressOf } from '@/functions/utils';
import {
  ATTACHMENT_ID_MARK,
  PERSONAL_EMAIL_DOMAINS,
  ROLE_TEXT_MAX,
  SECOND_LEVEL_SUFFIX,
  STATED_ROLES_MAX,
} from '@/constants';
import type {
  EvidenceEvent,
  ParticipantDomain,
  RawEvidenceItem,
  RoleClaim,
  SenderList,
  SenderProfile,
  SenderSignals,
  SenderView,
  StatedRole,
  WorkItem,
} from '@/types';

export const domainOf = (address: string): string => address.slice(address.lastIndexOf('@') + 1).toLowerCase();

const registrableDomainOf = (domain: string): string => {
  const labels = domain.split('.').filter(Boolean);
  return SECOND_LEVEL_SUFFIX.test(labels.slice(-2).join('.')) ? labels.slice(-3).join('.') : labels.slice(-2).join('.');
};

export const isPersonalDomain = (domain: string): boolean => PERSONAL_EMAIL_DOMAINS.has(registrableDomainOf(domain));

// A Slack item names another person first only when Slack showed who it is: the author of a received message, or the
// other member of a direct message SUBJECT sent.
const counterpartAddressOf = (item: WorkItem): string | null => {
  const first = item.participants[0];
  if (!first) return null;
  if (item.provider === 'google') return item.direction === 'received' ? addressOf(first) : null;
  if (item.provider !== 'slack') return null;
  const address = addressOf(first);
  return address.includes('@') ? address : null;
};

const isAttachment = (id: string): boolean => id.includes(ATTACHMENT_ID_MARK);

const participantDomainsOf = (
  item: WorkItem,
  ownAddresses: Set<string>,
  ownDomains: Set<string>,
): ParticipantDomain[] => {
  const domains = new Set(
    item.participants
      .map(addressOf)
      .filter((address) => address.includes('@') && !ownAddresses.has(address))
      .map(domainOf),
  );
  return [...domains].map((domain) => ({
    domain,
    personal_address: isPersonalDomain(domain),
    same_domain_as_subject: ownDomains.has(registrableDomainOf(domain)),
  }));
};

export const withSenderSignals = (
  raw: RawEvidenceItem[],
  items: WorkItem[],
  ownAddresses: Set<string>,
): RawEvidenceItem[] => {
  const ownDomains = new Set(
    [...ownAddresses]
      .map(domainOf)
      .filter((domain) => domain && !isPersonalDomain(domain))
      .map(registrableDomainOf),
  );

  const signed = raw.map((entry, index) => {
    const item = items[index];
    if (item.provider === 'granola') {
      const participantDomains = participantDomainsOf(item, ownAddresses, ownDomains);
      return participantDomains.length ? { ...entry, participantDomains } : entry;
    }
    const address = counterpartAddressOf(item);
    if (!address || ownAddresses.has(address)) return entry;
    const domain = domainOf(address);
    const slackTitle = item.provider === 'slack' ? slackParticipantTitle(item.participants[0]) : null;
    const signals: SenderSignals = {
      address,
      domain,
      personal: isPersonalDomain(domain),
      internal: ownDomains.has(registrableDomainOf(domain)),
      ...(slackTitle && { slackTitle }),
    };
    return item.direction === 'authored' ? { ...entry, recipient: signals } : { ...entry, sender: signals };
  });

  return signed;
};

export const senderPayloadOf = (sender: SenderSignals) => ({
  domain: sender.domain,
  personal_address: sender.personal,
  same_domain_as_subject: sender.internal,
});

const roleText = (value: string | null | undefined): string =>
  value ? value.replace(/\s+/g, ' ').trim().slice(0, ROLE_TEXT_MAX) : '';

const addSeen = (list: SenderList, signals: SenderSignals, date: string, sent: number): void => {
  const known = list.get(signals.address);
  if (!known) {
    list.set(signals.address, { ...signals, claims: [], mails: sent, firstSeen: date, lastSeen: date });
    return;
  }
  known.mails += sent;
  known.slackTitle ??= signals.slackTitle;
  if (date < known.firstSeen) known.firstSeen = date;
  if (date > known.lastSeen) known.lastSeen = date;
};

export const senderListOf = (items: RawEvidenceItem[], events: EvidenceEvent[]): SenderList => {
  const list: SenderList = new Map();
  for (const { sender, recipient, content } of items.filter((item) => !isAttachment(item.id))) {
    if (sender) addSeen(list, sender, content.date, 1);
    if (recipient) addSeen(list, recipient, content.date, 0);
  }
  const claimed = new Set<string>();
  for (const event of events) {
    const profile = event.sender_address ? list.get(event.sender_address) : undefined;
    const title = roleText(event.counterparty_role);
    const key = `${event.sender_address}|${event.source_commitment}`;
    if (profile && title && event.counterparty_is_sender && !claimed.has(key)) {
      claimed.add(key);
      profile.claims.push({
        item: event.source_commitment,
        title,
        organization: roleText(event.counterparty_organization) || null,
        date: event.timestamp,
      });
    }
  }
  return list;
};

const statedRolesOf = (claims: RoleClaim[]): StatedRole[] => {
  const byTitle = new Map<string, StatedRole>();
  for (const { title, organization, date } of [...claims].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = `${title.toLowerCase()}|${organization?.toLowerCase() ?? ''}`;
    const known = byTitle.get(key);
    if (known) byTitle.set(key, { ...known, to: date, mails: known.mails + 1 });
    else byTitle.set(key, { title, organization, from: date, to: date, mails: 1 });
  }
  return [...byTitle.values()].slice(-STATED_ROLES_MAX);
};

export const senderViewOf = (profile: SenderProfile): SenderView => ({
  ...senderPayloadOf(profile),
  mails: profile.mails,
  first_seen: profile.firstSeen,
  last_seen: profile.lastSeen,
  stated_roles: statedRolesOf(profile.claims),
  ...(profile.slackTitle && { slack_title: profile.slackTitle }),
});

export const withSenders = (events: EvidenceEvent[], list: SenderList): EvidenceEvent[] =>
  events.map((event) => {
    const profile = event.sender_address ? list.get(event.sender_address) : undefined;
    return profile ? { ...event, sender: senderViewOf(profile) } : event;
  });

export const citedSenders = (reasons: unknown, list: SenderList): SenderProfile[] => {
  const people = (Array.isArray(reasons) ? reasons : []).flatMap((reason: { people?: unknown } | null) =>
    Array.isArray(reason?.people) ? reason.people : [],
  );
  const addresses = new Set(people.filter((person): person is string => typeof person === 'string').map(addressOf));
  return [...addresses].flatMap((address) => {
    const profile = list.get(address);
    return profile ? [profile] : [];
  });
};
