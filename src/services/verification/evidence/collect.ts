import { isSlackChannelLabel } from '@gtp/shared';
import { hashObject } from '@/functions/crypto/hash';
import type { RawEvidenceItem, WorkItem } from '@/types';
import { addressOf } from '@/functions/utils';
import { EVIDENCE_SOURCE_IDS } from '@/constants';
import { withSenderSignals } from './senders';

// A Slack channel message from someone else is written to the channel, not to the subject.
const receivedBy = (item: WorkItem, subjectEmail: string): string[] =>
  item.provider === 'slack' && isSlackChannelLabel(item.title) ? [item.title] : [subjectEmail];

const fallbackRecipients = (item: WorkItem, participants: string[], subjectEmail: string): string[] => {
  const { groupMembers = [] } = item;
  if (item.direction === 'received' && !item.notAttended) return [...receivedBy(item, subjectEmail), ...groupMembers];
  return groupMembers.length ? groupMembers : participants;
};

const toRawItem = (item: WorkItem, subjectEmail: string, ownAddresses: Set<string>): RawEvidenceItem => {
  const asSubject = (participant: string): string =>
    ownAddresses.has(addressOf(participant)) ? subjectEmail : participant;
  const participants = item.participants.map(asSubject);
  const to = (item.to ?? []).map(asSubject);
  const cc = (item.cc ?? []).map(asSubject);
  const content = {
    subject: item.title,
    body: item.body,
    from: item.direction === 'authored' ? subjectEmail : participants[0],
    to: to.length ? to : fallbackRecipients(item, participants, subjectEmail),
    ...(cc.length > 0 && { cc }),
    participants,
    date: item.at,
  };

  return {
    id: item.id,
    ...(item.thread && { thread: item.thread }),
    ...(item.conversation && { conversation: item.conversation }),
    ...(item.file && { file: item.file }),
    ...(item.notAttended && { notAttended: true }),
    ...(item.outsideAuthor && { outsideAuthor: true }),
    provenance: {
      source: EVIDENCE_SOURCE_IDS[item.provider],
      source_account: subjectEmail,
      timestamp: item.at,
      content_hash: hashObject(content),
    },
    content,
  };
};

// `ownEmails` are the mailboxes the browser read; together with the subject's own address they are "the subject".
export const collect = (items: WorkItem[], subjectEmail: string, ownEmails: string[]): RawEvidenceItem[] => {
  const ownAddresses = new Set([subjectEmail, ...ownEmails].map(addressOf).filter(Boolean));
  return withSenderSignals(
    items.map((item) => toRawItem(item, subjectEmail, ownAddresses)),
    items,
    ownAddresses,
  );
};
