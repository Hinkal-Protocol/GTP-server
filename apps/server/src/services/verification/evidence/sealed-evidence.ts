import { createHmac, timingSafeEqual } from 'crypto';
import { promisify } from 'util';
import { gunzip as gunzipCallback, gzip as gzipCallback } from 'zlib';
import {
  type EvidenceItem,
  type GithubCommit,
  type GithubFound,
  githubFoundKey,
  type GithubOwnedRepository,
  type GithubPullReviews,
  type GithubRepository,
  type GmailFilePart,
  type GranolaMeetingNote,
  type SealedEvidence,
  type SlackConversation,
  type SlackFile,
  type SlackPerson,
  type SlackSearchedFile,
  type SlackSharedFile,
} from '@gtp/shared';
import {
  EVIDENCE_SECRET,
  MILLISECONDS_PER_SECOND,
  PROOF_CLOCK_SKEW_S,
  PROOF_ERRORS,
  PROOF_MAX_AGE_MS,
} from '@/constants';
import type { EvidenceStore, SlackDownload } from '@/types';

const SEAL_PURPOSE = 'gtp-sealed-evidence';
// Seals reach tens of MB; zlib's async form compresses off the event loop.
const gzip = promisify(gzipCallback);
const gunzip = promisify(gunzipCallback);

interface SealBinding {
  googleSub: string;
  requestId: string;
  questionId: string;
}

interface StoredEvidence {
  seen: string[];
  selfNames: string[];
  gmail: {
    mailboxes: string[];
    items: EvidenceItem[];
    messages: Array<[string, { item: EvidenceItem; files: GmailFilePart[] }]>;
    attachments: Array<{ messageId: string; attachmentId: string; data: string }>;
  };
  github: {
    touched: boolean;
    login: string | null;
    found: GithubFound[];
    repositories: Array<[string, GithubRepository]>;
    owned?: Array<[string, GithubOwnedRepository]>;
    collaborations?: Array<[string, GithubOwnedRepository]>;
    commits?: Array<[string, GithubCommit[]]>;
    commitsCapped?: string[];
    reviews?: Array<[string, GithubPullReviews]>;
  };
  slack: {
    touched: boolean;
    userId: string | null;
    teamId: string | null;
    teamName: string | null;
    firstOwnMs: number | null;
    conversations: SlackConversation[];
    items: EvidenceItem[];
    texts: Array<[string, { text: string; user?: string }]>;
    parentOf: Array<[string, string]>;
    people?: Array<[string, SlackPerson]>;
    members?: Array<[string, string[]]>;
    files?: Array<[string, SlackSharedFile]>;
    fileInfos?: Array<[string, SlackFile]>;
    searchedFiles?: Array<[string, SlackSearchedFile]>;
    downloads?: SlackDownload[];
  };
  granola: {
    touched: boolean;
    email: string | null;
    freePlan?: boolean;
    meetings: GranolaMeetingNote[];
    transcripts: Array<[string, string]>;
  };
}

const toStored = ({ seen, selfNames, gmail, github, slack, granola }: EvidenceStore): StoredEvidence => ({
  seen: [...seen],
  selfNames: [...selfNames],
  gmail: {
    mailboxes: [...gmail.mailboxes],
    items: [...gmail.items.values()],
    // Messages are only read to place attachments, so ones without files are left out.
    messages: [...gmail.messages].filter(([, message]) => message.files.length > 0),
    attachments: gmail.attachments,
  },
  github: {
    touched: github.touched,
    login: github.login,
    found: github.found,
    repositories: [...github.repositories],
    owned: [...github.owned],
    collaborations: [...github.collaborations],
    commits: [...github.commits],
    commitsCapped: [...github.commitsCapped],
    reviews: [...github.reviews],
  },
  slack: {
    touched: slack.touched,
    userId: slack.userId,
    teamId: slack.teamId,
    teamName: slack.teamName,
    firstOwnMs: slack.firstOwnMs,
    conversations: [...slack.conversations.values()],
    items: [...slack.items.values()],
    texts: [...slack.texts],
    parentOf: [...slack.parentOf],
    people: [...slack.people],
    members: [...slack.members],
    files: [...slack.files],
    fileInfos: [...slack.fileInfos],
    searchedFiles: [...slack.searchedFiles],
    downloads: slack.downloads,
  },
  granola: {
    touched: granola.touched,
    email: granola.email,
    freePlan: granola.freePlan,
    meetings: [...granola.meetings.values()],
    transcripts: [...granola.transcripts],
  },
});

const fromStored = ({ seen, selfNames, gmail, github, slack, granola }: StoredEvidence): EvidenceStore => ({
  seen: new Set(seen),
  selfNames: new Set(selfNames),
  gmail: {
    mailboxes: new Set(gmail.mailboxes),
    items: new Map(gmail.items.map((item) => [item.id, item])),
    messages: new Map(gmail.messages),
    attachments: gmail.attachments,
  },
  github: {
    touched: github.touched,
    login: github.login,
    found: github.found,
    foundKeys: new Set(github.found.map(githubFoundKey)),
    repositories: new Map(github.repositories),
    owned: new Map(github.owned ?? []),
    collaborations: new Map(github.collaborations ?? []),
    commits: new Map(github.commits ?? []),
    commitsCapped: new Set(github.commitsCapped ?? []),
    reviews: new Map(github.reviews ?? []),
  },
  slack: {
    touched: slack.touched,
    userId: slack.userId,
    teamId: slack.teamId ?? null,
    teamName: slack.teamName,
    firstOwnMs: slack.firstOwnMs,
    conversations: new Map(slack.conversations.map((conversation) => [conversation.id, conversation])),
    items: new Map(slack.items.map((item) => [item.id, item])),
    texts: new Map(slack.texts),
    parentOf: new Map(slack.parentOf),
    people: new Map(slack.people ?? []),
    members: new Map(slack.members ?? []),
    files: new Map(slack.files ?? []),
    fileInfos: new Map(slack.fileInfos ?? []),
    searchedFiles: new Map(slack.searchedFiles ?? []),
    downloads: slack.downloads ?? [],
  },
  granola: {
    touched: granola.touched,
    email: granola.email,
    freePlan: granola.freePlan ?? false,
    meetings: new Map(granola.meetings.map((meeting) => [meeting.id, meeting])),
    transcripts: new Map(granola.transcripts),
  },
});

const signatureOf = ({ googleSub, requestId, questionId }: SealBinding, sealedAtS: number, data: string): string =>
  createHmac('sha256', EVIDENCE_SECRET)
    .update(`${SEAL_PURPOSE}.${googleSub}.${requestId}.${questionId}.${sealedAtS}.${data}`)
    .digest('base64url');

export const sealEvidence = async (store: EvidenceStore, binding: SealBinding): Promise<SealedEvidence> => {
  const data = (await gzip(JSON.stringify(toStored(store)))).toString('base64');
  const sealedAtS = Math.floor(Date.now() / MILLISECONDS_PER_SECOND);
  return { sealedAtS, data, signature: signatureOf(binding, sealedAtS, data) };
};

const isSealed = (sealed: Partial<SealedEvidence> | null | undefined): sealed is SealedEvidence =>
  typeof sealed?.sealedAtS === 'number' && typeof sealed.data === 'string' && typeof sealed.signature === 'string';

// Only evidence this server sealed for the same user and question, and not too long ago, is opened. The shape is checked
// too, since it arrives from the browser.
export const openSealed = async (sealed: SealedEvidence, binding: SealBinding): Promise<EvidenceStore> => {
  if (!isSealed(sealed)) throw new Error(PROOF_ERRORS.sealBroken);
  const { sealedAtS, data, signature } = sealed;

  const expected = Buffer.from(signatureOf(binding, sealedAtS, data));
  const offered = Buffer.from(signature);
  if (expected.length !== offered.length || !timingSafeEqual(expected, offered)) {
    throw new Error(PROOF_ERRORS.sealBroken);
  }
  const nowS = Math.floor(Date.now() / MILLISECONDS_PER_SECOND);
  if (nowS - sealedAtS > PROOF_MAX_AGE_MS / MILLISECONDS_PER_SECOND || sealedAtS > nowS + PROOF_CLOCK_SKEW_S) {
    throw new Error(PROOF_ERRORS.stale);
  }

  const stored = JSON.parse((await gunzip(Buffer.from(data, 'base64'))).toString('utf8')) as StoredEvidence;
  return fromStored(stored);
};
