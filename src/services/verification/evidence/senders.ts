import { SLACK_PERSON_PREFIX, slackParticipantTitle } from '@gtp/shared';
import { addressOf } from '@/functions/utils';
import {
  ATTACHMENT_ID_MARK,
  ISO_MONTH_LENGTH,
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
  Workplaces,
} from '@/types';

export const domainOf = (address: string): string => address.slice(address.lastIndexOf('@') + 1).toLowerCase();

export const registrableDomainOf = (domain: string): string => {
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
  people: string[],
  ownAddresses: Set<string>,
  ownDomains: Set<string>,
): ParticipantDomain[] => {
  const domains = new Set(
    people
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

const contactAddressesOf = (item: WorkItem, ownAddresses: Set<string>): string[] => {
  if (item.provider !== 'google' && item.provider !== 'granola') return [];
  const addresses = [...item.participants, ...(item.to ?? []), ...(item.cc ?? [])].map(addressOf);
  return [...new Set(addresses)].filter((address) => address.includes('@') && !ownAddresses.has(address));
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

  const signalsOf = (address: string): SenderSignals => {
    const domain = domainOf(address);
    return {
      address,
      domain,
      personal: isPersonalDomain(domain),
      internal: ownDomains.has(registrableDomainOf(domain)),
    };
  };

  const signed = raw.map((rawEntry, index) => {
    const item = items[index];
    const contacts = contactAddressesOf(item, ownAddresses).map(signalsOf);
    const groupDomains = participantDomainsOf(item.groupMembers ?? [], ownAddresses, ownDomains);
    const entry = {
      ...rawEntry,
      ...(contacts.length > 0 && { contacts }),
      ...(groupDomains.length > 0 && { participantDomains: groupDomains }),
    };
    if (item.provider === 'granola') {
      const participantDomains = participantDomainsOf(item.participants, ownAddresses, ownDomains);
      return participantDomains.length ? { ...entry, participantDomains } : entry;
    }
    const address = counterpartAddressOf(item);
    if (!address || ownAddresses.has(address)) return entry;
    const slackTitle = item.provider === 'slack' ? slackParticipantTitle(item.participants[0]) : null;
    const signals: SenderSignals = { ...signalsOf(address), ...(slackTitle && { slackTitle }) };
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
  const month = date.slice(0, ISO_MONTH_LENGTH);
  if (!known) {
    list.set(signals.address, {
      ...signals,
      claims: [],
      mails: sent,
      firstSeen: date,
      lastSeen: date,
      months: new Set([month]),
    });
    return;
  }
  known.mails += sent;
  known.months.add(month);
  known.slackTitle ??= signals.slackTitle;
  if (date < known.firstSeen) known.firstSeen = date;
  if (date > known.lastSeen) known.lastSeen = date;
};

export const senderListOf = (items: RawEvidenceItem[], events: EvidenceEvent[]): SenderList => {
  const list: SenderList = new Map();
  const messages = items.filter((item) => !isAttachment(item.id));
  for (const { sender, recipient, content } of messages) {
    if (sender) addSeen(list, sender, content.date, 1);
    if (recipient) addSeen(list, recipient, content.date, 0);
  }
  const wrote = new Set(list.keys());
  for (const { contacts = [], content } of messages) {
    for (const contact of contacts) {
      if (wrote.has(contact.address)) list.get(contact.address)?.months.add(content.date.slice(0, ISO_MONTH_LENGTH));
      else addSeen(list, contact, content.date, 0);
    }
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

export const evidenceRolesOf = (events: EvidenceEvent[], list: SenderList): Map<string, StatedRole[]> => {
  const claims = new Map<string, RoleClaim[]>();
  const addClaim = (person: string, claim: RoleClaim): void => {
    claims.set(person, [...(claims.get(person) ?? []), claim]);
  };
  for (const event of events) {
    const title = roleText(event.counterparty_role);
    if (title && event.counterparty_id) {
      addClaim(event.counterparty_id, {
        item: event.source_commitment,
        title,
        organization: roleText(event.counterparty_organization) || null,
        date: event.timestamp,
      });
    }
  }
  const present = new Set(events.flatMap((event) => [event.counterparty_id, event.sender_address]));
  for (const { address, slackTitle, firstSeen, lastSeen } of list.values()) {
    const title = roleText(slackTitle);
    if (title && present.has(address)) {
      [firstSeen, lastSeen].forEach((date) => addClaim(address, { item: address, title, organization: null, date }));
    }
  }
  return new Map([...claims].map(([person, stated]) => [person, statedRolesOf(stated)]));
};

export const workplacesOf = (person: string, events: EvidenceEvent[]): Workplaces => ({
  companies: events
    .filter((event) => event.counterparty_id === person || event.sender_address === person)
    .flatMap((event) => [event.counterparty_organization ?? null, event.organization]),
  subjectDomain: domainOf(events[0]?.subject_id ?? ''),
});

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

export const citedPeople = (reasons: unknown): string[] => {
  const people = (Array.isArray(reasons) ? reasons : []).flatMap((reason: { people?: unknown } | null) =>
    Array.isArray(reason?.people) ? reason.people : [],
  );
  return [...new Set(people.filter((person): person is string => typeof person === 'string').map(addressOf))];
};

export const citedSenders = (reasons: unknown, list: SenderList): SenderProfile[] =>
  citedPeople(reasons).flatMap((address) => {
    const profile = list.get(address);
    return profile ? [profile] : [];
  });

export const isUnknownPerson = (event: EvidenceEvent): boolean =>
  Boolean(event.counterparty_id?.startsWith(SLACK_PERSON_PREFIX)) &&
  !(event.counterparty_organization && event.organization_shown_by);

export const placeOf = (person: string, events: EvidenceEvent[]): { works_at: string[]; guesses: string[] } => {
  const worksAt = new Set<string>();
  const guesses = new Set<string>();
  for (const event of events.filter(({ counterparty_id: id }) => id === person)) {
    const { counterparty_role: title, counterparty_organization: organization, organization_shown_by: shownBy } = event;
    if (organization && shownBy) worksAt.add(`${organization} (${shownBy})`);
    else if (title || organization) guesses.add([title, organization].filter(Boolean).join(' at '));
  }
  return { works_at: [...worksAt], guesses: [...guesses] };
};
