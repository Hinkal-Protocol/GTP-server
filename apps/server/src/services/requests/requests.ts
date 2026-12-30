import { randomBytes, randomUUID } from 'node:crypto';
import { ANSWER_SHARE_STATE, type CharacterLook, CHECK_STATE, REQUEST_STATUS, TERMINAL_STATUSES } from '@gtp/shared';
import { trusted } from 'mongoose';
import {
  CHECK_STALE_MS,
  QUESTION_ID_LENGTH,
  QUESTION_ID_PREFIX,
  REQUEST_ERRORS,
  REQUEST_ID_LENGTH,
  REQUEST_ID_PREFIX,
  REQUEST_RECIPIENT_CAP,
  REQUEST_SENDER_CAPS,
  SHARE_CODE_BYTES,
} from '@/constants';
import { lookupHash } from '@/functions/crypto/encryption';
import { nameFromEmail } from '@/functions/utils';
import { AccountModel, RequestModel } from '@/models';
import { memberOf, teamFacesOf } from '@/services/teams/teams';
import type { AccountDocument, QuestionRecord, RequestDocument } from '@/types';

const shortId = (prefix: string, length: number): string =>
  `${prefix}${randomUUID().replace(/-/g, '').slice(0, length)}`;

export const newRequestId = (): string => shortId(REQUEST_ID_PREFIX, REQUEST_ID_LENGTH);

export const newQuestionId = (): string => shortId(QUESTION_ID_PREFIX, QUESTION_ID_LENGTH);

export const newShareCode = (): string => randomBytes(SHARE_CODE_BYTES).toString('base64url');

export const findRequest = (requestId: string | string[]) => RequestModel.findOne({ requestId: String(requestId) });

export const findQuestion = <T extends { questions: QuestionRecord[] }>(
  request: T,
  questionId: string | string[],
): QuestionRecord | undefined => request.questions.find((question) => question.questionId === String(questionId));

const latestCheckTimeout = async (filter: Record<string, unknown>): Promise<number> => {
  const timedOut = {
    'check.state': CHECK_STATE.running,
    'check.aliveAt': { $lt: new Date(Date.now() - CHECK_STALE_MS) },
  };
  const [row] = await RequestModel.aggregate<{ latest: Date }>([
    { $match: { $and: [filter, { questions: { $elemMatch: timedOut } }] } },
    { $unwind: '$questions' },
    { $replaceWith: '$questions' },
    { $match: timedOut },
    { $group: { _id: null, latest: { $max: '$check.aliveAt' } } },
  ]);
  return row ? row.latest.getTime() + CHECK_STALE_MS : 0;
};

export const latestActivity = async (filter: Record<string, unknown>): Promise<string | null> => {
  const [row, checkTimeout] = await Promise.all([
    RequestModel.findOne(filter, { activityAt: 1 }).sort({ activityAt: -1 }).lean(),
    latestCheckTimeout(filter),
  ]);
  const latest = Math.max(row?.activityAt.getTime() ?? 0, checkTimeout);
  return latest ? new Date(latest).toISOString() : null;
};

type InboxOwner = Pick<AccountDocument, 'email' | 'googleSub'>;

interface RequestsPage {
  rows: RequestDocument[];
  nextCursor: string | null;
}

export const inboxFilter = (session: InboxOwner) => ({
  subjectHiddenAt: null,
  $or: [
    { subjectEmailHash: lookupHash(session.email), subjectGoogleSub: null },
    { subjectGoogleSub: session.googleSub },
  ],
});

export interface ChatOwner {
  requesterEmail: string;
  teamId?: string | null;
}

// A team's chat with someone is shared by everyone on it; a personal one is the asker's alone.
export const askerScope = ({ requesterEmail, teamId }: ChatOwner) =>
  teamId ? { teamId } : { requesterEmailHash: lookupHash(requesterEmail), teamId: null };

export const sentFilter = (owner: ChatOwner) => ({ ...askerScope(owner), askerHiddenAt: null });

export const isAskerOf = async (
  session: Pick<AccountDocument, 'email' | 'googleSub'>,
  found: Pick<RequestDocument, 'requesterEmail' | 'teamId'>,
): Promise<boolean> =>
  found.teamId
    ? Boolean(await memberOf(found.teamId, session.googleSub))
    : session.email.toLowerCase() === found.requesterEmail.toLowerCase();

interface PageCursor {
  at: string;
  key: string;
}

const encodeCursor = (cursor: PageCursor): string => Buffer.from(JSON.stringify(cursor)).toString('base64url');

const decodeCursor = (cursor: string | undefined): PageCursor | null => {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString()) as Partial<PageCursor>;
    return typeof parsed.at === 'string' && !Number.isNaN(Date.parse(parsed.at)) && typeof parsed.key === 'string'
      ? { at: parsed.at, key: parsed.key }
      : null;
  } catch {
    return null;
  }
};

interface Contact {
  key: string | Record<string, unknown>;
  match: (keys: string[]) => Record<string, unknown>;
}

const SUBJECT_CONTACT: Contact = {
  key: '$subjectEmailHash',
  match: (keys) => ({ subjectEmailHash: trusted({ $in: keys }) }),
};

// The subject's chat with a team holds every teammate's rounds; a personal asker is their own contact.
const SENDER_CONTACT: Contact = {
  key: { $ifNull: ['$teamId', '$requesterEmailHash'] },
  match: (keys) => ({
    $or: [{ teamId: trusted({ $in: keys }) }, { teamId: null, requesterEmailHash: trusted({ $in: keys }) }],
  }),
};

const senderKeyOf = (found: Pick<RequestDocument, 'requesterEmail' | 'teamId'>): string =>
  found.teamId || lookupHash(found.requesterEmail);

// Pages by contact, most recently active conversation first, returning every request of each contact on the page.
const pageByContact = async (
  filter: Record<string, unknown>,
  contact: Contact,
  limit: number,
  cursor: string | undefined,
): Promise<RequestsPage> => {
  const after = decodeCursor(cursor);
  const contacts = await RequestModel.aggregate<{ _id: string; latest: Date }>([
    { $match: filter },
    { $group: { _id: contact.key, latest: { $max: '$activityAt' } } },
    ...(after
      ? [
          {
            $match: {
              $or: [{ latest: { $lt: new Date(after.at) } }, { latest: new Date(after.at), _id: { $gt: after.key } }],
            },
          },
        ]
      : []),
    { $sort: { latest: -1, _id: 1 } },
    { $limit: limit + 1 },
  ]);

  const page = contacts.slice(0, limit);
  const last = page.at(-1);
  const keys = page.map(({ _id }) => _id);
  const rows = await RequestModel.find({ $and: [filter, contact.match(keys)] }).sort({ createdAt: -1 });
  return {
    rows,
    nextCursor: contacts.length > limit && last ? encodeCursor({ at: last.latest.toISOString(), key: last._id }) : null,
  };
};

// Mirrors checkStatusOf: a question is running while it has a non-failed check alive within CHECK_STALE_MS.
const runningQuestion = () => ({
  artifact: null,
  'check.state': { $ne: CHECK_STATE.failed },
  'check.aliveAt': { $gte: new Date(Date.now() - CHECK_STALE_MS) },
});

// How many contacts pageByContact lists before this one, so the client knows which page holds it.
const contactPosition = async (filter: Record<string, unknown>, contact: Contact, key: string): Promise<number> => {
  const newest = await RequestModel.findOne({ $and: [filter, contact.match([key])] }, { activityAt: 1 })
    .sort({ activityAt: -1 })
    .lean();
  if (!newest) return 0;
  const [ahead] = await RequestModel.aggregate<{ count: number }>([
    { $match: filter },
    { $group: { _id: contact.key, latest: { $max: '$activityAt' } } },
    { $match: { $or: [{ latest: { $gt: newest.activityAt } }, { latest: newest.activityAt, _id: { $lt: key } }] } },
    { $count: 'count' },
  ]);
  return ahead?.count ?? 0;
};

export const sentPosition = (owner: ChatOwner, subjectEmail: string) =>
  contactPosition(sentFilter(owner), SUBJECT_CONTACT, lookupHash(subjectEmail));

export const receivedPosition = (session: InboxOwner, found: Pick<RequestDocument, 'requesterEmail' | 'teamId'>) =>
  contactPosition(inboxFilter(session), SENDER_CONTACT, senderKeyOf(found));

const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const searchPattern = (search: string): RegExp => new RegExp(escapeRegex(search), 'i');

const withSearch = (
  filter: Record<string, unknown>,
  search: string,
  fields: string[],
  also: Record<string, unknown>[] = [],
): Record<string, unknown> => {
  if (!search) return filter;
  const pattern = searchPattern(search);
  return { $and: [filter, { $or: [...fields.map((field) => ({ [field]: pattern })), ...also] }] };
};

// Names and emails are stored encrypted, so they are matched here rather than in the query.
const rowsMatching = async (
  filter: Record<string, unknown>,
  fields: ('subjectEmail' | 'requesterEmail' | 'requesterName')[],
  search: string,
): Promise<Record<string, unknown>[]> => {
  if (!search) return [];
  const rows = await RequestModel.find(filter, ['requestId', ...fields]).lean();
  const pattern = searchPattern(search);
  const matching = rows.filter((row) => fields.some((field) => pattern.test(row[field])));
  return matching.length ? [{ requestId: trusted({ $in: matching.map(({ requestId }) => requestId) }) }] : [];
};

// Subjects show under their Google name, so search finds them by it too.
const subjectsNamed = async (owner: ChatOwner, search: string): Promise<Record<string, unknown>[]> => {
  if (!search) return [];
  const [subs, emailHashes] = await Promise.all([
    RequestModel.distinct('subjectGoogleSub', {
      ...sentFilter(owner),
      subjectGoogleSub: trusted({ $ne: null }),
    }),
    RequestModel.distinct('subjectEmailHash', sentFilter(owner)),
  ]);
  const accounts = await AccountModel.find(
    {
      $or: [{ googleSub: trusted({ $in: subs }) }, { emailHash: trusted({ $in: emailHashes }) }],
      displayName: searchPattern(search),
    },
    { googleSub: 1, emailHash: 1 },
  );
  if (!accounts.length) return [];
  return [
    { subjectGoogleSub: trusted({ $in: accounts.map((account) => account.googleSub) }) },
    { subjectEmailHash: trusted({ $in: accounts.map((account) => account.emailHash) }) },
  ];
};

export const sentRequestsPage = async (
  owner: ChatOwner,
  limit: number,
  cursor: string | undefined,
  search: string,
): Promise<RequestsPage> => {
  const also = await Promise.all([
    subjectsNamed(owner, search),
    rowsMatching(sentFilter(owner), ['subjectEmail'], search),
  ]);
  return pageByContact(
    withSearch(sentFilter(owner), search, ['askerTitle'], also.flat()),
    SUBJECT_CONTACT,
    limit,
    cursor,
  );
};

// Team names are stored encrypted, so they are matched here rather than in the query.
const teamsNamed = async (session: InboxOwner, search: string): Promise<Record<string, unknown>[]> => {
  if (!search) return [];
  const teamIds = await RequestModel.distinct('teamId', { ...inboxFilter(session), teamId: trusted({ $ne: null }) });
  const pattern = searchPattern(search);
  const named = [...(await teamFacesOf(teamIds))]
    .filter(([, team]) => pattern.test(team.name))
    .map(([teamId]) => teamId);
  return named.length ? [{ teamId: trusted({ $in: named }) }] : [];
};

export const receivedRequestsPage = async (
  session: InboxOwner,
  limit: number,
  cursor: string | undefined,
  search: string,
): Promise<RequestsPage> => {
  const also = await Promise.all([
    teamsNamed(session, search),
    rowsMatching(inboxFilter(session), ['requesterName', 'requesterEmail'], search),
  ]);
  return pageByContact(
    withSearch(inboxFilter(session), search, ['subjectTitle'], also.flat()),
    SENDER_CONTACT,
    limit,
    cursor,
  );
};

const pendingFilter = () => ({
  status: trusted({ $nin: TERMINAL_STATUSES }),
  questions: trusted({ $not: { $elemMatch: runningQuestion() } }),
});

const contactCount = async (filter: Record<string, unknown>, key: Contact['key']): Promise<number> => {
  const [counted] = await RequestModel.aggregate<{ count: number }>([
    { $match: filter },
    { $group: { _id: key } },
    { $count: 'count' },
  ]);
  return counted?.count ?? 0;
};

export const waitingContactCount = (session: InboxOwner): Promise<number> =>
  contactCount(
    {
      $and: [
        inboxFilter(session),
        { $or: [pendingFilter(), { 'questions.shares.state': ANSWER_SHARE_STATE.waiting }] },
      ],
    },
    SENDER_CONTACT.key,
  );

export const unseenAnswerContactCount = (owner: ChatOwner): Promise<number> =>
  contactCount(
    {
      ...sentFilter(owner),
      answerUnseen: true,
      ...(owner.teamId ? { answerSeenBy: trusted({ $ne: lookupHash(owner.requesterEmail) }) } : {}),
    },
    SUBJECT_CONTACT.key,
  );

export const pendingRequestsPage = async (
  session: InboxOwner,
  limit: number,
  cursor: string | undefined,
): Promise<RequestsPage> => {
  const after = decodeCursor(cursor);
  const rows = await RequestModel.find({
    $and: [
      inboxFilter(session),
      pendingFilter(),
      ...(after
        ? [
            {
              $or: [
                { createdAt: trusted({ $lt: new Date(after.at) }) },
                { createdAt: new Date(after.at), requestId: trusted({ $gt: after.key }) },
              ],
            },
          ]
        : []),
    ],
  })
    .sort({ createdAt: -1, requestId: 1 })
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    rows: page,
    nextCursor:
      rows.length > limit && last ? encodeCursor({ at: last.createdAt.toISOString(), key: last.requestId }) : null,
  };
};

export const chatFilter = (owner: ChatOwner, subjectEmail: string) => ({
  ...askerScope(owner),
  subjectEmailHash: lookupHash(subjectEmail),
});

export const hasChat = async (owner: ChatOwner, subjectEmail: string): Promise<boolean> =>
  Boolean(await RequestModel.exists({ ...chatFilter(owner, subjectEmail), subjectHiddenAt: null }));

export const waitingInChat = async (owner: ChatOwner, subjectEmail: string): Promise<string | null> => {
  const row = await RequestModel.findOne(
    {
      ...chatFilter(owner, subjectEmail),
      askerHiddenAt: null,
      status: trusted({ $ne: REQUEST_STATUS.completed }),
    },
    { requestId: 1 },
  ).sort({ createdAt: -1 });
  return row?.requestId ?? null;
};

const requestsSince = (filter: { requesterEmailHash: string } | { subjectEmailHash: string }, windowMs: number) =>
  RequestModel.countDocuments({ ...filter, createdAt: trusted({ $gte: new Date(Date.now() - windowMs) }) });

// Why a new request is refused when its sender or recipient already got too many, else null.
export const requestCapError = async (requesterEmail: string, subjectEmail: string): Promise<string | null> => {
  const requesterEmailHash = lookupHash(requesterEmail);
  const subjectEmailHash = lookupHash(subjectEmail);
  const [toRecipient, ...bySender] = await Promise.all([
    requestsSince({ subjectEmailHash }, REQUEST_RECIPIENT_CAP.windowMs),
    ...REQUEST_SENDER_CAPS.map(({ windowMs }) => requestsSince({ requesterEmailHash }, windowMs)),
  ]);
  if (REQUEST_SENDER_CAPS.some(({ limit }, index) => bySender[index] >= limit)) return REQUEST_ERRORS.senderTooMany;
  if (toRecipient >= REQUEST_RECIPIENT_CAP.limit) return REQUEST_ERRORS.recipientTooMany;
  return null;
};

// The Google name of the account that accepted, else of the account on the subject's email, else one made from the email.
type NamedSubject = Pick<RequestDocument, 'subjectEmail' | 'subjectGoogleSub'>;

export const firstAskedIds = async (requests: RequestDocument[]): Promise<Set<string>> => {
  if (!requests.length) return new Set();
  const firsts = await RequestModel.aggregate<{ requestId: string }>([
    {
      $match: {
        $or: [
          {
            requesterEmailHash: { $in: [...new Set(requests.map(({ requesterEmail }) => lookupHash(requesterEmail)))] },
          },
          { teamId: { $in: [...new Set(requests.flatMap(({ teamId }) => (teamId ? [teamId] : [])))] } },
        ],
        subjectEmailHash: { $in: [...new Set(requests.map(({ subjectEmail }) => lookupHash(subjectEmail)))] },
      },
    },
    { $sort: { createdAt: 1 } },
    {
      $group: {
        _id: { owner: { $ifNull: ['$teamId', '$requesterEmailHash'] }, subject: '$subjectEmailHash' },
        requestId: { $first: '$requestId' },
      },
    },
  ]);
  return new Set(firsts.map(({ requestId }) => requestId));
};

export const subjectNames = async (requests: NamedSubject[]): Promise<string[]> => {
  if (!requests.length) return [];
  const subs = [...new Set(requests.flatMap(({ subjectGoogleSub }) => (subjectGoogleSub ? [subjectGoogleSub] : [])))];
  const emailHashes = [...new Set(requests.map(({ subjectEmail }) => lookupHash(subjectEmail)))];
  const accounts = await AccountModel.find(
    { $or: [{ googleSub: trusted({ $in: subs }) }, { emailHash: trusted({ $in: emailHashes }) }] },
    { googleSub: 1, email: 1, displayName: 1 },
  );
  const bySub = new Map(accounts.map((account) => [account.googleSub, account.displayName.trim()]));
  const byEmail = new Map(accounts.map((account) => [account.email, account.displayName.trim()]));
  return requests.map(
    (request) =>
      (request.subjectGoogleSub ? bySub.get(request.subjectGoogleSub) : byEmail.get(request.subjectEmail)) ||
      nameFromEmail(request.subjectEmail),
  );
};

export const subjectNameOf = async (request: NamedSubject): Promise<string> => (await subjectNames([request]))[0];

export const subjectCharacterOf = async ({
  subjectEmail,
  subjectGoogleSub,
}: NamedSubject): Promise<CharacterLook | null> => {
  const account = await AccountModel.findOne(
    subjectGoogleSub ? { googleSub: subjectGoogleSub } : { emailHash: lookupHash(subjectEmail) },
    { _id: 0, character: 1 },
  ).lean();
  return account?.character ?? null;
};

// `question` is restated to the subject ("Are you…"); the asker should see
// their own words back, which the compiled predicate keeps as `subject`.
export const askerWording = ({ predicate }: Pick<QuestionRecord, 'predicate'>): string =>
  predicate.subject.trim() || predicate.question;

export const isSubjectOf = (
  session: Pick<AccountDocument, 'email' | 'googleSub'>,
  found: { subjectEmail: string; subjectGoogleSub?: string | null },
): boolean =>
  found.subjectGoogleSub ? found.subjectGoogleSub === session.googleSub : session.email === found.subjectEmail;
