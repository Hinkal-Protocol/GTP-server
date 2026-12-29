import {
  type CheckDepth,
  GRANOLA_RECORDER_LABEL,
  GRANOLA_SPEAKER_LINE,
  GRANOLA_TRANSCRIPT_TITLE,
  isSlackChannelLabel,
  mapWithConcurrency,
  SLACK_GROUP_LABEL,
  SLACK_PERSON_PREFIX,
  SLACK_PREVIEW_LABEL,
  SLACK_SUBJECT_MENTION,
  SLACK_THREAD_CONTEXT_LABEL,
} from '@gtp/shared';
import { hashObject, sha256 } from '@/functions/crypto/hash';
import type {
  AskerIdentity,
  EventBearing,
  EventOriginator,
  EvidenceEvent,
  ExtractionResult,
  GeminiDetails,
  RawEvidenceItem,
} from '@/types';
import { Gemini } from '@/API';
import { addressOf, Logger } from '@/functions/utils';
import { isOutOfUsage } from '@/services/usage/gemini-usage';
import {
  ATTACHMENT_ID_MARK,
  BODY_MAX_LENGTH,
  CORROBORATION_LIFT,
  DEFAULT_EXTRACTED_CONFIDENCE,
  EVENT_BEARINGS,
  EVENT_ID_LENGTH,
  EVENT_ORIGINATORS,
  EVENT_TYPES,
  EXTRACTION_BATCH_SIZE,
  EXTRACTION_CONCURRENCY,
  EXTRACTION_FILE_BATCH_SIZE,
  EXTRACTION_GROUP_MAX,
  EXTRACTION_MAX_TOKENS,
  EXTRACTION_READ_DETAIL,
  extractionPrompt,
  GEMINI_MODEL,
  GROUP_DOMAINS_SHOWN_BY,
  HEURISTIC_CONFIDENCE,
  ISO_DATE_LENGTH,
  MILLISECONDS_PER_YEAR,
  NAME_TOKEN_MIN_LENGTH,
  QUOTE_MATCH_LENGTH,
  QUOTE_MATCH_MIN_LENGTH,
  TYPED_MESSAGE_SOURCES,
} from '@/constants';
import { excludedLine } from '../policy/privacy';
import { domainOf, isPersonalDomain, senderPayloadOf } from './senders';

const MIN_LABEL_LENGTH = 3;

const originatorOf = (value: unknown): EventOriginator | null =>
  EVENT_ORIGINATORS.includes(value as EventOriginator) ? (value as EventOriginator) : null;

const isTypedBySubject = (item: RawEvidenceItem, subjectId: string): boolean =>
  TYPED_MESSAGE_SOURCES.includes(item.provenance.source) && item.content.from === subjectId;

const othersIn = (item: RawEvidenceItem, subjectId: string): string[] => {
  const subject = addressOf(subjectId);
  const { from, to, participants = [], subject: title } = item.content;
  // Besides people, a Slack item lists its conversation's label, which is also its title, and SUBJECT's workspace.
  const labels = item.provenance.source === 'slack' ? [title, participants.at(-1)] : [];
  return [from, ...(to ?? participants)]
    .filter((participant): participant is string => Boolean(participant))
    .filter((participant) => !labels.includes(participant))
    .filter((participant) => addressOf(participant) !== subject);
};

const namedCounterpartyOf = (item: RawEvidenceItem, subjectId: string, named: unknown): string | null => {
  const label = typeof named === 'string' ? named.trim().toLowerCase() : '';
  const matched =
    label.length >= MIN_LABEL_LENGTH &&
    othersIn(item, subjectId).find((participant) => participant.toLowerCase().includes(label));
  if (matched) return addressOf(matched);
  return label.includes('@') ? addressOf(label) : null;
};

const isOwnGroupMessage = (item: RawEvidenceItem, subjectId: string): boolean =>
  item.provenance.source === 'slack' && item.content.subject === SLACK_GROUP_LABEL && item.content.from === subjectId;

const groupDomainsOf = (item: RawEvidenceItem): string | null => {
  const addresses = (item.content.to ?? []).map(addressOf);
  const isKnown = addresses.every((address) => address.includes('@') && !isPersonalDomain(domainOf(address)));
  if (!addresses.length || !isKnown) return null;
  const domains = addresses.map(domainOf);
  return [...new Set(domains)]
    .map((domain) => `${domains.filter((other) => other === domain).length} at ${domain}`)
    .join(', ');
};

// One identity per person: prefer an address from the item itself, since the model may return a bare name. SUBJECT's own
// message to a group goes to everyone in it, so the group stands for the people in it.
const counterpartyOf = (item: RawEvidenceItem, subjectId: string, named?: unknown): string | null => {
  const group = item.conversation?.replace('slack-', SLACK_PERSON_PREFIX);
  if (group && isOwnGroupMessage(item, subjectId)) return group;
  const [first = group] = othersIn(item, subjectId);
  return namedCounterpartyOf(item, subjectId, named) ?? (first ? addressOf(first) : null);
};

const displayNameOf = (participant: string): string => {
  const open = participant.indexOf('<');
  return open > 0 ? participant.slice(0, open).trim().replace(/^"|"$/g, '').toLowerCase() : '';
};

const nameTokensOf = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length >= NAME_TOKEN_MIN_LENGTH);

const isSenderNamed = (item: RawEvidenceItem, named: unknown): boolean => {
  const label = typeof named === 'string' ? named.trim().toLowerCase() : '';
  const from = item.content.from?.toLowerCase() ?? '';
  if (!item.sender || !from || item.id.includes(ATTACHMENT_ID_MARK) || label.length < MIN_LABEL_LENGTH) return false;
  if (label.includes('@')) return addressOf(label) === item.sender.address;
  const labelTokens = nameTokensOf(label);
  const nameTokens = nameTokensOf(displayNameOf(from));
  const senderTokens = new Set([...nameTokens, ...nameTokensOf(item.sender.address.split('@')[0])]);
  return (
    (labelTokens.length > 0 && labelTokens.every((token) => senderTokens.has(token))) ||
    (nameTokens.length > 0 && nameTokens.every((token) => labelTokens.includes(token)))
  );
};

// Slack may give no email and spell a name unlike the model does ("chris.wells"), so one shared word is enough. Someone
// known only by an ID has no name to compare.
const isSlackPersonNamed = (item: RawEvidenceItem, subjectId: string, named: unknown): boolean => {
  const [person = ''] = othersIn(item, subjectId);
  const name = nameTokensOf(displayNameOf(person));
  return !name.length || nameTokensOf(String(named ?? '')).some((token) => name.includes(token));
};

// The name of SUBJECT's own workspace is no proof of where someone works, as outside people write there too.
const isWorkspaceName = (item: RawEvidenceItem, company: string): boolean => {
  const workspace = ` ${item.content.participants?.at(-1)?.toLowerCase()} `;
  const label = ` ${company.toLowerCase()} `;
  return label.includes(workspace) || workspace.includes(label);
};

const heuristicEvents = (items: RawEvidenceItem[], subjectId: string): EvidenceEvent[] => {
  const KEYWORDS: Array<[RegExp, EvidenceEvent['event_type'], string]> = [
    [
      /\b(deploy|refactor|backend|frontend|api|pull request|code review|migration|release|sprint|architecture)\b/i,
      'PROFESSIONAL_ACTIVITY',
      'software_engineering',
    ],
    [
      /\b(offer letter|start date|joining|onboarding|welcome to the team|contract of employment)\b/i,
      'EMPLOYMENT',
      'employment',
    ],
    [/\b(thanks for|thank you for|really helped|appreciate your)\b/i, 'VALUE_CREATED', 'value'],
    [/\b(connecting you|introducing you|intro:|let me introduce)\b/i, 'INTRODUCTION', 'introduction'],
    [/\b(i'?ll|i will|i can) (send|do|get|have|finish|ship|review)\b/i, 'COMMITMENT', 'commitment'],
    [/\b(done|shipped|sent it over|as promised|completed|delivered)\b/i, 'COMMITMENT_FULFILLED', 'commitment'],
    [/\b(could you|can you|would you mind|asking for your help|need your)\b/i, 'REQUEST', 'request'],
    [/\b(invoice|payment|paid|salary|wire transfer)\b/i, 'PAYMENT', 'payment'],
  ];

  const events: EvidenceEvent[] = [];
  for (const item of items) {
    const text = `${item.content.subject ?? ''}\n${item.content.body}`;
    let ordinal = 0;
    for (const [re, type, topic] of KEYWORDS) {
      if (ordinal >= 2) break;
      const match = text.match(re);
      if (match) {
        const outbound = !item.content.from || item.content.from === subjectId;
        const counterparty = counterpartyOf(item, subjectId);
        const id = sha256(`${item.id}:${ordinal}`).slice(0, EVENT_ID_LENGTH);
        ordinal += 1;
        events.push({
          id,
          subject_id: subjectId,
          counterparty_id: counterparty,
          counterparty_role: null,
          direction: outbound ? 'outbound' : 'inbound',
          event_type: type,
          topic,
          role: null,
          organization: null,
          start_date: item.content.date.slice(0, ISO_DATE_LENGTH),
          end_date: null,
          timestamp: item.content.date,
          confidence: HEURISTIC_CONFIDENCE,
          rationale: `Matched "${match[0]}" in ${item.provenance.source}.`,
          source_commitment: item.provenance.content_hash,
          source: item.provenance.source,
          corroboration_count: 1,
        });
      }
    }
  }
  return events;
};

const nameWordsOf = (name: string): string[] =>
  name
    .toLowerCase()
    .split(/[\s._-]+/)
    .filter(Boolean);

// Text that identifies the subject: their full names, as people can share a first name or a surname, their address and
// the Slack mention marker.
const subjectTokensOf = (subjectId: string, subjectNames: string[]): string[] => [
  ...new Set([
    ...subjectNames
      .map(nameWordsOf)
      .filter((words) => words.length > 1)
      .map((words) => words.join(' ')),
    subjectId.toLowerCase(),
    SLACK_SUBJECT_MENTION.toLowerCase(),
  ]),
];

const mentions = (text: string, tokens: string[]): boolean =>
  tokens.some((token) => {
    const pattern = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[\\s*._-]+');
    return new RegExp(`(^|[^\\p{L}\\p{N}])${pattern}($|[^\\p{L}\\p{N}])`, 'iu').test(text);
  });

const indentOf = (line: string): number => line.length - line.trimStart().length;

// Notes are markdown and the model drops "**", "#", curly quotes and dash styles when it copies a line.
const comparable = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[*_`#>~]/g, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

// The line at `index` and the bullets it sits under: in notes, "- Animation issues (Sam)" owns the points below it.
const lineWithParents = (lines: string[], index: number): string => {
  const kept = [lines[index]];
  let indent = indentOf(lines[index]);
  for (let above = index - 1; above >= 0 && indent > 0; above -= 1) {
    if (lines[above].trim() && indentOf(lines[above]) < indent) {
      kept.push(lines[above]);
      indent = indentOf(lines[above]);
    }
  }
  return kept.join('\n');
};

const speakerAbove = (lines: string[], index: number): string =>
  lines.slice(0, index).findLast((line) => GRANOLA_SPEAKER_LINE.test(line)) ?? '';

// A spoken line can look like a label ("Question for Dana:"), so a label is the subject's only when it is their name alone.
const isSubjectLabel = (label: string, tokens: string[], recordedBySubject: boolean): boolean => {
  if (label === GRANOLA_RECORDER_LABEL) return recordedBySubject;
  return tokens.includes(nameWordsOf(label.slice(0, -1)).join(' '));
};

const peopleIn = (item: RawEvidenceItem): string[] => [
  ...(item.content.participants ?? [])
    .map((participant) => participant.replace(/<[^>]*>/, ''))
    .filter((name) => !name.includes('@')),
  ...item.content.body
    .split('\n')
    .filter((line) => GRANOLA_SPEAKER_LINE.test(line))
    .map((line) => line.slice(0, -1)),
];

const withUniqueFirstName = (item: RawEvidenceItem, tokens: string[], subjectName: string | undefined): string[] => {
  const [firstName] = nameWordsOf(subjectName ?? '');
  if (!firstName || firstName.length < NAME_TOKEN_MIN_LENGTH) return tokens;
  const isShared = peopleIn(item).some((name) => {
    const words = nameWordsOf(name);
    return words.length > 1 && words[0] === firstName && !tokens.includes(words.join(' '));
  });
  return isShared ? tokens : [...tokens, firstName];
};

const isOthersChannelPost = (item: RawEvidenceItem, subjectId: string): boolean =>
  item.provenance.source === 'slack' &&
  item.content.from !== subjectId &&
  (item.content.to ?? []).some(isSlackChannelLabel);

const postNamesSubject = (item: RawEvidenceItem, tokens: string[]): boolean =>
  mentions(item.content.body.split(SLACK_THREAD_CONTEXT_LABEL)[0], tokens);

// Meeting notes and other people's channel posts hold everyone's words, and the model tends to credit them to whoever
// recorded or can read them. There a fact is the subject's only when a line the model cites for it (its subject line or
// its quote), or the bullet that line sits under, really is in the item and names them. In a transcript a speaker label
// alone ties no fact to them, nor does the header above the first label (title, participants): a cited line counts when
// it names them, and lines under their own label count only when every cited line is theirs, so their reply to another
// speaker never makes that speaker's words theirs. The model rewrites Slack markup when it copies a line, so a channel
// post whose cited lines cannot be found counts when the post itself names them.
const isTiedToSubject = (
  item: RawEvidenceItem,
  subjectId: string,
  cited: Array<string | null>,
  subjectTokens: string[],
  subjectName: string | undefined,
): boolean => {
  const isMeeting = item.provenance.source === 'granola';
  if (!isMeeting && !isOthersChannelPost(item, subjectId)) return true;
  const tokens = isMeeting ? withUniqueFirstName(item, subjectTokens, subjectName) : subjectTokens;

  const lines = item.content.body.split('\n');
  const matches = cited.flatMap((line) => {
    const target = comparable(line ?? '').slice(0, QUOTE_MATCH_LENGTH);
    if (target.length < QUOTE_MATCH_MIN_LENGTH) return [];
    return [lines.findIndex((entry) => comparable(entry).includes(target))];
  });
  if (item.content.subject?.startsWith(`${GRANOLA_TRANSCRIPT_TITLE}:`)) {
    const firstLabel = lines.findIndex((line) => GRANOLA_SPEAKER_LINE.test(line));
    const spoken = matches.filter(
      (index) => index < 0 || (index > firstLabel && !GRANOLA_SPEAKER_LINE.test(lines[index])),
    );
    return (
      spoken.some((index) => index >= 0 && mentions(lines[index], tokens)) ||
      (spoken.length > 0 &&
        spoken.every(
          (index) => index >= 0 && isSubjectLabel(speakerAbove(lines, index), tokens, item.content.from === subjectId),
        ))
    );
  }
  const found = matches.filter((index) => index >= 0);
  if (found.length) return found.some((index) => mentions(lineWithParents(lines, index), tokens));
  return !isMeeting && postNamesSubject(item, tokens);
};

const fallbackEvents = (items: RawEvidenceItem[], subjectId: string, subjectNames: string[]): EvidenceEvent[] => {
  const tokens = subjectTokensOf(subjectId, subjectNames);
  return heuristicEvents(
    items.filter(
      (item) =>
        item.provenance.source !== 'granola' &&
        (!isOthersChannelPost(item, subjectId) || postNamesSubject(item, tokens)),
    ),
    subjectId,
  );
};

// A Slack item's participants end with the name of SUBJECT's own workspace, and "to" repeats them when SUBJECT wrote it.
const withoutWorkspace = ({ to, participants }: RawEvidenceItem['content']) => {
  const workspace = participants?.at(-1);
  return {
    to: to?.filter((name) => name !== workspace),
    participants: participants?.filter((name) => name !== workspace),
    subject_workspace: workspace,
  };
};

const extractFromItems = async (
  items: RawEvidenceItem[],
  subjectId: string,
  question: string,
  asker: AskerIdentity | null,
  subjectNames: string[],
  subjectName: string | undefined,
  exclusions: string,
  system: string,
  client: Gemini,
): Promise<EvidenceEvent[]> => {
  const files = items.flatMap((item) => (item.file ? [{ id: item.id, ...item.file }] : []));
  const payload = items.map((i) => ({
    id: i.id,
    ...(i.thread && { thread: i.thread }),
    ...(i.conversation && { conversation: i.conversation }),
    ...(i.file && { file: i.file.name }),
    source: i.provenance.source,
    date: i.content.date,
    from: i.content.from,
    to: i.content.to,
    cc: i.content.cc,
    participants: i.content.participants,
    ...(i.provenance.source === 'slack' && withoutWorkspace(i.content)),
    subject: i.content.subject,
    ...(i.sender && { sender: senderPayloadOf(i.sender) }),
    ...(i.participantDomains && { participant_domains: i.participantDomains }),
    ...(i.notAttended && { subject_in_meeting: false }),
    ...(i.outsideAuthor && { author_from_other_workspace: true }),
    body: i.content.body.slice(0, BODY_MAX_LENGTH),
  }));

  // Usage: PDFs and images count as files; other attachments arrive as text items and count under their email's source
  const read: GeminiDetails = { files: files.length };
  for (const item of items.filter((entry) => !entry.file)) {
    const key = EXTRACTION_READ_DETAIL[item.provenance.source];
    read[key] = (read[key] ?? 0) + 1;
  }

  const text = await client.chat({
    model: GEMINI_MODEL,
    feature: 'extract',
    details: read,
    max_tokens: EXTRACTION_MAX_TOKENS,
    system,
    content: `QUESTION: ${question || '(none given)'}\nSUBJECT: ${subjectId}\nSUBJECT_NAMES: ${subjectNames.join('; ') || 'unknown'}${subjectName ? `\nSUBJECT_NAME: ${subjectName}` : ''}\nASKER: ${asker ? `${asker.name} <${asker.email}>` : 'unknown'}${exclusions ? `\n${excludedLine(exclusions)}` : ''}${files.length ? `\nFILES (attached in this order): ${files.map((file) => file.id).join(', ')}` : ''}\n\nITEMS:\n${JSON.stringify(payload)}`,
    ...(files.length > 0 && { files: files.map(({ mimeType, data }) => ({ mimeType, data })) }),
    json: true,
  });

  if (!text.trim()) throw new Error('extraction returned no content');
  const parsed = JSON.parse(text) as { events?: unknown };
  if (!Array.isArray(parsed.events)) throw new Error('extraction returned no events array');
  const raw = parsed.events as Array<Record<string, unknown>>;
  const byId = new Map(items.map((i) => [i.id, i]));
  const tokens = subjectTokensOf(subjectId, subjectNames);

  return raw.flatMap((r, idx) => {
    const item = byId.get(String(r.item_id));
    if (!item) return [];
    if (exclusions && r.excluded !== false) return [];
    const type = String(r.event_type) as EvidenceEvent['event_type'];
    if (!EVENT_TYPES.includes(type)) return [];
    const quote = r.quote ? String(r.quote) : null;
    const subjectLine = r.subject_line ? String(r.subject_line) : null;
    const outcomeContext = type === 'OUTCOME' && r.bearing === 'context';
    if (!outcomeContext && !isTiedToSubject(item, subjectId, [subjectLine, quote], tokens, subjectName)) return [];
    const counterparty = counterpartyOf(item, subjectId, r.counterparty);
    const isGroup = isOwnGroupMessage(item, subjectId);
    const groupDomains = isGroup ? groupDomainsOf(item) : null;
    const isNamed =
      !isGroup &&
      (Boolean(namedCounterpartyOf(item, subjectId, r.counterparty)) || isSenderNamed(item, r.counterparty));
    const shownBy = r.organization_shown_by ? String(r.organization_shown_by) : null;
    const company = r.counterparty_organization ? String(r.counterparty_organization) : null;
    const isTheirCompany = counterparty?.startsWith(SLACK_PERSON_PREFIX)
      ? company &&
        !isWorkspaceName(item, company) &&
        (isGroup || isNamed || isSlackPersonNamed(item, subjectId, r.counterparty))
      : isNamed || !counterparty;
    return [
      {
        id: sha256(`${item.id}:${idx}:${type}`).slice(0, EVENT_ID_LENGTH),
        subject_id: subjectId,
        counterparty_id: counterparty,
        counterparty_role: r.counterparty_role && isNamed ? String(r.counterparty_role) : null,
        counterparty_organization: groupDomains ?? (isTheirCompany ? company : null),
        organization_shown_by: groupDomains ? GROUP_DOMAINS_SHOWN_BY : shownBy,
        direction: !item.content.from || item.content.from === subjectId ? 'outbound' : 'inbound',
        event_type: type,
        topic: r.topic ? String(r.topic) : null,
        role: r.role ? String(r.role) : null,
        organization: r.organization ? String(r.organization) : null,
        start_date: r.start_date ? String(r.start_date) : null,
        end_date: r.end_date ? String(r.end_date) : null,
        timestamp: item.content.date,
        confidence: Math.max(0, Math.min(1, Number(r.confidence) || DEFAULT_EXTRACTED_CONFIDENCE)),
        rationale: r.rationale ? String(r.rationale) : null,
        source_item: r.source_item ? String(r.source_item) : null,
        quote,
        subject_line: subjectLine,
        originator: isTypedBySubject(item, subjectId) ? 'subject' : originatorOf(r.originator),
        establishes: r.establishes ? String(r.establishes) : null,
        item: r.item ? String(r.item) : null,
        bearing: EVENT_BEARINGS.includes(r.bearing as EventBearing) ? (r.bearing as EventBearing) : 'context',
        sender_address: item.sender?.address ?? null,
        counterparty_is_sender: isSenderNamed(item, r.counterparty),
        ...(item.provenance.source === 'slack' &&
          item.content.body.includes(SLACK_PREVIEW_LABEL) && { shared_link: true }),
        ...(isGroup && { to_group: true }),
        ...(item.outsideAuthor && { outside_author: true }),
        source_commitment: item.provenance.content_hash,
        source: item.provenance.source,
        corroboration_count: 1,
      } satisfies EvidenceEvent,
    ];
  });
};

const isAttachedDocument = (item: RawEvidenceItem): boolean =>
  Boolean(item.file && !item.file.mimeType.startsWith('image/'));

const halvesOf = (items: RawEvidenceItem[]): RawEvidenceItem[][] => {
  const middle = Math.ceil(items.length / 2);
  return [items.slice(0, middle), items.slice(middle)].filter((part) => part.length > 0);
};

const retryPartsOf = (items: RawEvidenceItem[]): RawEvidenceItem[][] => {
  const documents = items.filter(isAttachedDocument);
  const rest = items.filter((item) => !isAttachedDocument(item));
  return [...halvesOf(rest), ...documents.map((document) => [document])];
};

// A failed batch (bad JSON, empty reply, output cut off) is retried in parts rather than lost: each attached PDF on its
// own, and the rest in two halves. A part that fails again does not cost the others their events.
const extractBatch = async (
  items: RawEvidenceItem[],
  subjectId: string,
  question: string,
  asker: AskerIdentity | null,
  subjectNames: string[],
  subjectName: string | undefined,
  exclusions: string,
  system: string,
  client: Gemini,
): Promise<EvidenceEvent[]> => {
  try {
    return await extractFromItems(
      items,
      subjectId,
      question,
      asker,
      subjectNames,
      subjectName,
      exclusions,
      system,
      client,
    );
  } catch (error) {
    if (items.length < 2 || isOutOfUsage(error)) throw error;
    Logger.warn('extraction batch failed, retrying in parts');
    const parts = await Promise.allSettled(
      retryPartsOf(items).map((part) =>
        extractFromItems(part, subjectId, question, asker, subjectNames, subjectName, exclusions, system, client),
      ),
    );
    const kept = parts.flatMap((part) => (part.status === 'fulfilled' ? [part.value] : []));
    if (!kept.length) throw error;
    return kept.flat();
  }
};

const chunksOf = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

const readsAlone = (item: RawEvidenceItem): boolean => Boolean(item.file && item.provenance.source !== 'slack');

const readingSpansOf = (group: RawEvidenceItem[]): RawEvidenceItem[][] => {
  if (!group[0].conversation) return [group];
  const spans: RawEvidenceItem[][] = [];
  for (const item of group.toSorted((a, b) => a.content.date.localeCompare(b.content.date))) {
    const span = spans.at(-1);
    if (span && Date.parse(item.content.date) - Date.parse(span[0].content.date) <= MILLISECONDS_PER_YEAR)
      span.push(item);
    else spans.push([item]);
  }
  return spans;
};

// Items of one thread, meeting or direct-message conversation go into the same batch, so a reply is read with what it
// answers, a meeting as a whole, and a message with the ones that show who its author is.
// Email PDFs and images are read in small batches of their own, as each one is attached to the request; files shared in
// Slack are read with their thread.
const batchesOf = (items: RawEvidenceItem[]): RawEvidenceItem[][] => {
  const groups = new Map<string, RawEvidenceItem[]>();
  for (const item of items.filter((entry) => !readsAlone(entry))) {
    const key = item.conversation ?? item.thread ?? item.id;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }

  const batches: RawEvidenceItem[][] = [];
  let current: RawEvidenceItem[] = [];
  for (const piece of [...groups.values()].flatMap((group) =>
    readingSpansOf(group).flatMap((span) => chunksOf(span, EXTRACTION_GROUP_MAX)),
  )) {
    const [{ conversation }] = piece;
    const sameConversation = Boolean(conversation) && current.some((item) => item.conversation === conversation);
    if (current.length && (sameConversation || current.length + piece.length > EXTRACTION_BATCH_SIZE)) {
      batches.push(current);
      current = [];
    }
    current.push(...piece);
  }
  if (current.length) batches.push(current);

  return [...batches, ...chunksOf(items.filter(readsAlone), EXTRACTION_FILE_BATCH_SIZE)];
};

const isWorthReading = (item: RawEvidenceItem): boolean => Boolean(item.file || (item.content.body ?? '').trim());

export const extractionInputOf = (
  items: RawEvidenceItem[],
  depth?: CheckDepth,
): { chars: number; files: number; repeatedSystemChars: number } => {
  const system = extractionPrompt(depth).length;
  const batches = batchesOf(items.filter(isWorthReading));
  const chars = batches.reduce(
    (sum, batch) =>
      batch.reduce(
        (size, item) =>
          size + JSON.stringify({ ...item.content, body: item.content.body.slice(0, BODY_MAX_LENGTH) }).length,
        sum + system,
      ),
    0,
  );
  return {
    chars,
    files: batches.flat().filter((item) => item.file).length,
    repeatedSystemChars: system * Math.max(0, batches.length - 1),
  };
};

// A long conversation is read in parts, so a company shown in one part is carried to the same person's other messages. The
// proof nearest in time is used, and only within a year, as people change jobs.
const withKnownCompanies = (events: EvidenceEvent[]): EvidenceEvent[] => {
  const proven = events.filter((event) => event.counterparty_organization && event.organization_shown_by);
  return events.map((event) => {
    if (!event.counterparty_id || proven.includes(event)) return event;
    const gapTo = (other: EvidenceEvent): number => Math.abs(Date.parse(other.timestamp) - Date.parse(event.timestamp));
    const [nearest] = proven
      .filter((other) => other.counterparty_id === event.counterparty_id && gapTo(other) <= MILLISECONDS_PER_YEAR)
      .toSorted((a, b) => gapTo(a) - gapTo(b));
    if (!nearest) return event;
    return {
      ...event,
      counterparty_organization: nearest.counterparty_organization,
      organization_shown_by: nearest.organization_shown_by,
    };
  });
};

export const extractEvents = async (
  items: RawEvidenceItem[],
  subjectId: string,
  question = '',
  asker: AskerIdentity | null = null,
  subjectNames: string[] = [],
  exclusions = '',
  depth?: CheckDepth,
  subjectName?: string,
): Promise<ExtractionResult> => {
  try {
    const client = new Gemini();
    const system = extractionPrompt(depth);
    const worthReading = items.filter(isWorthReading);

    const batches = batchesOf(worthReading);
    const settled = await mapWithConcurrency(batches, EXTRACTION_CONCURRENCY, (batch) =>
      extractBatch(batch, subjectId, question, asker, subjectNames, subjectName, exclusions, system, client),
    );
    if (!subjectNames.length)
      Logger.warn('[extract] no names found for the subject; only their own lines count in meetings');

    const failed = settled.filter((result) => result.status === 'rejected');
    const outOfUsage = settled.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected' && isOutOfUsage(result.reason),
    );
    if (outOfUsage) throw outOfUsage.reason;
    if (failed.length) Logger.warn(`${failed.length} extraction batches failed`);

    const events = withKnownCompanies(
      dedupe(settled.flatMap((result) => (result.status === 'fulfilled' ? result.value : []))),
    );

    if (events.length === 0 && items.length > 0 && !exclusions) {
      Logger.warn(`extraction produced no events from ${worthReading.length} items; using heuristics`);
      return {
        events: fallbackEvents(items, subjectId, subjectNames),
        usedFallback: true,
        itemsAnalyzed: items.length,
      };
    }

    return { events, usedFallback: failed.length > 0, itemsAnalyzed: items.length };
  } catch (error) {
    if (isOutOfUsage(error) || exclusions) throw error;
    Logger.warn('extraction failed, using heuristics');
    return { events: fallbackEvents(items, subjectId, subjectNames), usedFallback: true, itemsAnalyzed: items.length };
  }
};

const voiceOf = (event: EvidenceEvent): string =>
  event.direction === 'inbound' && event.originator !== 'subject'
    ? (event.counterparty_id ?? event.source_commitment)
    : 'subject';

// Corroboration counts distinct voices behind the same fact: SUBJECT's own words are one voice, each other person another,
// and someone relaying SUBJECT's own update is still SUBJECT's voice.
// Only the same fact read twice from one item collapses; separate facts and items stay separate, with repeats from one
// person adding no corroboration.
export const dedupe = (events: EvidenceEvent[]): EvidenceEvent[] => {
  const byKey = new Map<string, EvidenceEvent>();
  for (const e of events) {
    const key = hashObject({
      item: e.source_commitment,
      t: e.event_type,
      topic: e.topic,
      fact: e.quote ?? e.rationale,
    });
    if (!byKey.has(key)) byKey.set(key, { ...e, corroboration_count: 1 });
  }

  const merged = [...byKey.values()];
  const voicesByFact = new Map<string, Set<string>>();
  const factOf = (e: EvidenceEvent) =>
    hashObject({ t: e.event_type, topic: e.topic, org: e.organization, dir: e.direction, d: e.start_date });
  for (const e of merged) {
    const fact = factOf(e);
    voicesByFact.set(fact, (voicesByFact.get(fact) ?? new Set()).add(voiceOf(e)));
  }
  for (const e of merged) {
    const voices = voicesByFact.get(factOf(e))?.size ?? 1;
    e.corroboration_count = voices;
    e.confidence = 1 - (1 - e.confidence) * (1 - CORROBORATION_LIFT) ** (voices - 1);
  }
  return merged.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
};
