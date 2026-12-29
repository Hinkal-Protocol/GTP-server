import {
  type ArtifactAccount,
  EVIDENCE_MAX_ITEMS,
  type EvidenceItem,
  type EvidenceSourceId,
  GITHUB_COLLABORATOR_AFFILIATION,
  GITHUB_COMMITS_MAX_PAGES,
  GITHUB_COMMITS_PAGE_SIZE,
  GITHUB_GRAPHQL_PATH,
  GITHUB_OWNED_AFFILIATION,
  GITHUB_OWNED_REPOSITORIES_PATH,
  githubAccountToEvidence,
  githubBusiestRepositories,
  githubCollaborations,
  type GithubCommit,
  type GithubFound,
  githubFoundKey,
  githubInvolvementOf,
  githubItemToEvidence,
  githubOthersReviews,
  type GithubOwnedRepository,
  githubOwnProjects,
  githubPullKey,
  githubPullToFound,
  githubRepoName,
  type GithubRepository,
  type GithubRepositoryRecord,
  githubRepositoryToEvidence,
  githubReviewsBody,
  type GithubReviewsPage,
  githubSameLogin,
  type GithubSearchItem,
  type GithubUser,
  GMAIL_ATTACHMENT_MAX_BYTES,
  GMAIL_FILE_TYPES,
  type GmailAttachment,
  type GmailFilePart,
  gmailFileParts,
  type GmailFileType,
  gmailHeader,
  type GmailMessage,
  gmailMessageToEvidence,
  type GmailProfile,
  GRANOLA_FREE_HISTORY_DAYS,
  GRANOLA_FREE_PLAN,
  GRANOLA_MCP_URL,
  GRANOLA_MEETING_ID,
  GRANOLA_MEETINGS_PER_CALL,
  type GranolaAccount,
  granolaConnectedEmail,
  type GranolaMeetingNote,
  granolaNoteToEvidence,
  granolaToolResult,
  granolaTranscriptOf,
  isSlackChannelLabel,
  isSlackSelfDirect,
  mapWithConcurrency,
  markSubjectMentions,
  parseGranolaMeetings,
  type Proof,
  SLACK_DEFAULT_TEAM_NAME,
  SLACK_FILE_INFO_METHOD,
  SLACK_FILE_MAX_BYTES,
  SLACK_FILE_SEARCH_METHOD,
  SLACK_FILES_BYTES_MAX,
  SLACK_FILES_HOST,
  SLACK_FILES_MAX,
  SLACK_FILES_ORIGIN_HOST,
  SLACK_MEMBERS_METHOD,
  SLACK_PEOPLE_METHOD,
  SLACK_PERSON_PREFIX,
  SLACK_SUBJECT_MENTION,
  SLACK_THREAD_CONTEXT_LABEL,
  SLACK_THREAD_CONTEXT_MAX,
  SLACK_THREAD_LOOKUP_QUERY,
  type SlackAuthTest,
  type SlackConversationsPage,
  type SlackFile,
  slackFileConversations,
  type SlackFileInfo,
  slackFileName,
  slackFileNameMatches,
  type SlackFileSearchPage,
  slackFileShareOf,
  slackFileTypeOf,
  slackFileUrl,
  slackImageTypeOf,
  type SlackMembersPage,
  slackMessageText,
  slackMessageToEvidence,
  slackParticipant,
  type SlackPerson,
  slackPersonId,
  type SlackSearchedFile,
  type SlackSearchMatch,
  type SlackSearchPage,
  type SlackSharedFile,
  slackThreadTs,
  type SlackUser,
  type SlackUserInfo,
  splitText,
  trimSlackFile,
} from '@gtp/shared';
import {
  ATTACHMENT_BYTES_MAX,
  ATTACHMENT_ID_MARK,
  ATTACHMENT_PARSE_CONCURRENCY,
  ATTACHMENT_TEXT_CHUNK,
  ATTACHMENT_TEXT_MAX,
  ATTACHMENTS_MAX,
  EVIDENCE_ERRORS,
  MILLISECONDS_PER_SECOND,
  ROLE_TEXT_MAX,
  SELF_NAME_MAX_LENGTH,
  SELF_NAMES_MAX,
  SLACK_TITLE_LIKE,
} from '@/constants';
import type { SupportedFileType } from 'officeparser';
import { Logger, officeText } from '@/functions/utils';
import type { EvidenceStore, SourceProfile, WorkItem } from '@/types';
import { type VerifiedFetch, verifyProofs } from '../../attestor';
import { domainOf, isPersonalDomain } from './senders';

export const newEvidenceStore = (): EvidenceStore => ({
  seen: new Set(),
  selfNames: new Set(),
  gmail: { mailboxes: new Set(), items: new Map(), messages: new Map(), attachments: [] },
  github: {
    touched: false,
    login: null,
    found: [],
    foundKeys: new Set(),
    repositories: new Map(),
    owned: new Map(),
    collaborations: new Map(),
    commits: new Map(),
    commitsCapped: new Set(),
    reviews: new Map(),
  },
  slack: {
    touched: false,
    userId: null,
    teamId: null,
    teamName: null,
    firstOwnMs: null,
    conversations: new Map(),
    items: new Map(),
    texts: new Map(),
    parentOf: new Map(),
    people: new Map(),
    members: new Map(),
    files: new Map(),
    fileInfos: new Map(),
    searchedFiles: new Map(),
    downloads: [],
  },
  granola: { touched: false, email: null, freePlan: false, meetings: new Map(), transcripts: new Map() },
});

// "Jane Roe <jane@acme.com>" or "\"Roe, Jane\" <jane@acme.com>" gives "Jane Roe" / "Roe, Jane"; a bare address gives nothing.
const displayNameOf = (header: string): string => {
  // indexOf, not a regex: a lazy match over a long run of spaces rescans it (quadratic time).
  const open = header.indexOf('<');
  const name = open < 0 ? '' : header.slice(0, open).trim().replace(/^"|"$/g, '').trim();
  // An RFC 2047 encoded name ("=?UTF-8?B?...?=") is not a readable name.
  return name.includes('@') || name.includes('=?') ? '' : name;
};

// Display names are set by the account owner and reach the model outside the evidence, so only name-like text counts:
// letters, digits and . ' - _ in at most four words, never a sentence or an instruction.
const NAME_LIKE = /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}.'_-]*(?: [\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}.'_-]*){0,3}$/u;

const matching = (text: string | null | undefined, pattern: RegExp, max: number): string | null => {
  const trimmed = text?.trim().replace(/\s+/g, ' ');
  return trimmed && trimmed.length <= max && pattern.test(trimmed) ? trimmed : null;
};

const nameLike = (name: string | null | undefined): string | null => matching(name, NAME_LIKE, SELF_NAME_MAX_LENGTH);

const addSelfName = (store: EvidenceStore, name: string | null | undefined): void => {
  const clean = nameLike(name);
  if (clean && store.selfNames.size < SELF_NAMES_MAX) store.selfNames.add(clean);
};

const PLAIN_EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;

const slackPersonOf = (user: SlackUser): SlackPerson => {
  const trimmed = user.profile?.email?.trim().toLowerCase();
  const email = !user.is_bot && trimmed && PLAIN_EMAIL.test(trimmed) ? trimmed : null;
  return {
    name: nameLike(user.profile?.real_name || user.real_name || user.profile?.display_name),
    email,
    title: email ? matching(user.profile?.title, SLACK_TITLE_LIKE, ROLE_TEXT_MAX) : null,
  };
};

const GMAIL_HOST = 'gmail.googleapis.com';
const GITHUB_HOST = 'api.github.com';
const SLACK_HOST = 'slack.com';
const GRANOLA_HOST = 'mcp.granola.ai';
const GMAIL_PROFILE_PATH = '/gmail/v1/users/me/profile';
const GMAIL_MAILBOX_PATH = /^\/gmail\/v1\/users\/([^/]+)(\/.+)$/;
const GMAIL_MESSAGE_PATH = /^\/messages\/([0-9a-f]{6,32})$/;
const GMAIL_ATTACHMENT_PATH = /^\/messages\/([0-9a-f]{6,32})\/attachments\/([\w-]{8,})$/;
// Base64 starts of "%PDF", a zip archive (every Office Open XML and OpenDocument file) and "{\rtf".
const PDF_BASE64_PREFIX = 'JVBER';
const ZIP_BASE64_PREFIX = 'UEsDB';
const RTF_BASE64_PREFIX = 'e1xydGY';
const ZIPPED_TYPES = new Set<GmailFileType>(['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp']);
const TEXT_TYPES = new Set<GmailFileType>(['csv', 'tsv', 'txt', 'md']);
const GITHUB_REPOSITORY_PATH = /^\/repos\/([\w.-]+)\/([\w.-]+)$/;
const SLACK_METHOD_PATH = /^\/api\/([a-z.]+)$/;
const GITHUB_SEARCH_PARAMS = ['q', 'per_page', 'page', 'sort', 'order'];
const GITHUB_OWNED_PARAMS = ['affiliation', 'sort', 'per_page', 'page'];
const GITHUB_COMMITS_PATH = /^\/repos\/([\w.-]+)\/([\w.-]+)\/commits$/;
const GITHUB_COMMITS_PARAMS = ['author', 'per_page', 'page'];
const SLACK_PARAMS: Record<string, string[]> = {
  'auth.test': [],
  'users.conversations': ['types', 'limit', 'exclude_archived', 'cursor'],
  'search.messages': ['query', 'count', 'page', 'sort', 'sort_dir'],
  [SLACK_PEOPLE_METHOD]: ['user'],
  [SLACK_MEMBERS_METHOD]: ['channel', 'limit'],
  [SLACK_FILE_INFO_METHOD]: ['file'],
  [SLACK_FILE_SEARCH_METHOD]: ['query', 'count', 'page', 'sort', 'sort_dir'],
};

const parse = <T>(body: string, error: string): T => {
  try {
    return JSON.parse(body) as T;
  } catch {
    throw new Error(error);
  }
};

// A repeated parameter is refused: the source may honour a different copy than the one read here.
const onlyParams = (url: URL, allowed: string[], error: string): void => {
  const keys = [...url.searchParams.keys()];
  if (keys.some((key) => !allowed.includes(key)) || new Set(keys).size !== keys.length) {
    throw new Error(error);
  }
};

const decodedMailbox = (segment: string): string | null => {
  try {
    return decodeURIComponent(segment).toLowerCase();
  } catch {
    return null;
  }
};

const ingestGmail = (store: EvidenceStore, url: URL, body: string): void => {
  if (url.pathname === GMAIL_PROFILE_PATH && !url.search) {
    const email = parse<GmailProfile>(body, EVIDENCE_ERRORS.gmailAccountUnreadable).emailAddress;
    if (!email) throw new Error(EVIDENCE_ERRORS.gmailAccountUnreadable);
    store.gmail.mailboxes.add(email.toLowerCase());
    return;
  }

  const [, segment = '', path = ''] = url.pathname.match(GMAIL_MAILBOX_PATH) ?? [];
  const mailbox = decodedMailbox(segment);
  if (!mailbox || !store.gmail.mailboxes.has(mailbox)) throw new Error(EVIDENCE_ERRORS.gmailMailboxNotProven);

  const id = path.match(GMAIL_MESSAGE_PATH)?.[1];
  if (id && url.search === '?format=full') {
    const message = parse<GmailMessage>(body, EVIDENCE_ERRORS.gmailMessageUnreadable);
    if (message.id !== id) throw new Error(EVIDENCE_ERRORS.gmailMessageUnreadable);

    const item = gmailMessageToEvidence(message);
    if (item) {
      store.gmail.items.set(item.id, item);
      store.gmail.messages.set(message.id, { item, files: gmailFileParts(message.payload) });
    }
    if (item?.direction === 'authored') addSelfName(store, displayNameOf(gmailHeader(message, 'From')));
    return;
  }

  const attachment = path.match(GMAIL_ATTACHMENT_PATH);
  if (attachment && !url.search) {
    const { data } = parse<GmailAttachment>(body, EVIDENCE_ERRORS.gmailMessageUnreadable);
    if (typeof data !== 'string') throw new Error(EVIDENCE_ERRORS.gmailMessageUnreadable);
    const bytes = (data.length * 3) / 4;
    const kept = store.gmail.attachments.reduce((sum, file) => sum + (file.data.length * 3) / 4, 0);
    if (bytes <= GMAIL_ATTACHMENT_MAX_BYTES && kept + bytes <= ATTACHMENT_BYTES_MAX) {
      store.gmail.attachments.push({ messageId: attachment[1], attachmentId: attachment[2], data });
    }
    return;
  }

  throw new Error(EVIDENCE_ERRORS.gmailBadResponse);
};

const listedRepository = (repository: GithubOwnedRepository): GithubOwnedRepository => ({
  full_name: repository.full_name,
  owner: { login: repository.owner.login },
  fork: repository.fork,
  private: repository.private,
  description: repository.description,
  language: repository.language,
  topics: repository.topics,
  html_url: repository.html_url,
  stargazers_count: repository.stargazers_count,
  size: repository.size,
  created_at: repository.created_at,
  pushed_at: repository.pushed_at,
});

const addFound = (github: EvidenceStore['github'], found: GithubFound): void => {
  const key = githubFoundKey(found);
  if (github.foundKeys.has(key)) return;
  github.foundKeys.add(key);
  github.found.push(found);
};

const ingestGithubReviews = (github: EvidenceStore['github'], { method, requestBody, body }: VerifiedFetch): void => {
  if (method !== 'POST') throw new Error(EVIDENCE_ERRORS.githubBadResponse);
  if (!github.login) throw new Error(EVIDENCE_ERRORS.githubIdentityFirst);
  const { login } = github;
  const { variables } = parse<{ variables?: { q?: unknown; after?: unknown } }>(
    requestBody,
    EVIDENCE_ERRORS.githubBadResponse,
  );
  const query = variables?.q;
  const after = variables?.after ?? null;
  const own =
    typeof query === 'string' &&
    (after === null || typeof after === 'string') &&
    githubInvolvementOf(query, login) === 'own' &&
    query.includes(' is:pull-request ') &&
    requestBody === githubReviewsBody(query, after);
  if (!own) throw new Error(EVIDENCE_ERRORS.githubSearchNotOwn);

  for (const pull of parse<GithubReviewsPage>(body, EVIDENCE_ERRORS.githubBadResponse).data?.search?.nodes ?? []) {
    if (pull?.number && pull.repository && pull.author && githubSameLogin(pull.author.login, login)) {
      github.reviews.set(githubPullKey(pull.repository.nameWithOwner, pull.number), githubOthersReviews(pull, login));
      const found = githubPullToFound(pull);
      if (found) addFound(github, found);
    }
  }
};

const ingestGithub = (store: EvidenceStore, fetched: VerifiedFetch): void => {
  const { github } = store;
  const { url, body } = fetched;
  github.touched = true;

  if (url.pathname === GITHUB_GRAPHQL_PATH && !url.search) {
    ingestGithubReviews(github, fetched);
    return;
  }

  if (url.pathname === '/user' && !url.search) {
    const { login } = parse<GithubUser>(body, EVIDENCE_ERRORS.githubAccountUnreadable);
    if (!login) throw new Error(EVIDENCE_ERRORS.githubAccountUnreadable);
    github.login = login;
    return;
  }

  if (url.pathname === '/search/issues') {
    onlyParams(url, GITHUB_SEARCH_PARAMS, EVIDENCE_ERRORS.githubBadResponse);
    if (!github.login) throw new Error(EVIDENCE_ERRORS.githubIdentityFirst);

    // The search names whose activity is read. It must be exactly the proven account's, never someone else's.
    const involvement = githubInvolvementOf(url.searchParams.get('q') ?? '', github.login);
    if (!involvement) throw new Error(EVIDENCE_ERRORS.githubSearchNotOwn);

    for (const item of parse<{ items?: GithubSearchItem[] }>(body, EVIDENCE_ERRORS.githubBadResponse).items ?? []) {
      addFound(github, { item, involvement });
    }
    return;
  }

  if (url.pathname === GITHUB_OWNED_REPOSITORIES_PATH) {
    onlyParams(url, GITHUB_OWNED_PARAMS, EVIDENCE_ERRORS.githubBadResponse);
    if (!github.login) throw new Error(EVIDENCE_ERRORS.githubIdentityFirst);
    const affiliation = url.searchParams.get('affiliation');
    if (affiliation !== GITHUB_OWNED_AFFILIATION && affiliation !== GITHUB_COLLABORATOR_AFFILIATION) {
      throw new Error(EVIDENCE_ERRORS.githubRepositoriesNotOwn);
    }

    const repositories = parse<GithubOwnedRepository[]>(body, EVIDENCE_ERRORS.githubBadResponse);
    if (!Array.isArray(repositories)) throw new Error(EVIDENCE_ERRORS.githubBadResponse);
    if (affiliation === GITHUB_OWNED_AFFILIATION) {
      for (const owned of githubOwnProjects(repositories, github.login)) {
        github.owned.set(owned.full_name.toLowerCase(), listedRepository(owned));
      }
      return;
    }
    for (const collaboration of githubCollaborations(repositories, github.login)) {
      github.collaborations.set(collaboration.full_name.toLowerCase(), listedRepository(collaboration));
    }
    return;
  }

  const commits = url.pathname.match(GITHUB_COMMITS_PATH);
  if (commits) {
    onlyParams(url, GITHUB_COMMITS_PARAMS, EVIDENCE_ERRORS.githubBadResponse);
    if (!github.login) throw new Error(EVIDENCE_ERRORS.githubIdentityFirst);
    const { login } = github;
    const key = `${commits[1]}/${commits[2]}`.toLowerCase();
    const listed = github.owned.has(key) || github.collaborations.has(key);
    if (!listed || !githubSameLogin(url.searchParams.get('author') ?? '', login)) {
      throw new Error(EVIDENCE_ERRORS.githubCommitsNotOwn);
    }

    const page = parse<GithubCommit[]>(body, EVIDENCE_ERRORS.githubBadResponse);
    if (!Array.isArray(page)) throw new Error(EVIDENCE_ERRORS.githubBadResponse);
    const own = page
      .filter(
        (commit) => commit.author && githubSameLogin(commit.author.login, login) && (commit.parents?.length ?? 0) <= 1,
      )
      .map(({ sha, html_url: htmlUrl, author, commit }) => ({
        sha,
        html_url: htmlUrl,
        author: author ? { login: author.login } : null,
        commit: { message: commit.message, author: commit.author ? { date: commit.author.date } : null },
      }));
    const merged = new Map([...(github.commits.get(key) ?? []), ...own].map((commit) => [commit.sha, commit]));
    github.commits.set(key, [...merged.values()]);
    if (page.length >= GITHUB_COMMITS_PAGE_SIZE && Number(url.searchParams.get('page')) >= GITHUB_COMMITS_MAX_PAGES) {
      github.commitsCapped.add(key);
    }
    return;
  }

  const repository = url.pathname.match(GITHUB_REPOSITORY_PATH);
  if (repository && !url.search) {
    github.repositories.set(
      `${repository[1]}/${repository[2]}`.toLowerCase(),
      parse<GithubRepository>(body, EVIDENCE_ERRORS.githubBadResponse),
    );
    return;
  }

  throw new Error(EVIDENCE_ERRORS.githubBadResponse);
};

const addSharedFiles = (
  slack: EvidenceStore['slack'],
  conversationId: string,
  { ts, user, text, subtype, bot_id: botId, files = [], permalink }: Omit<SlackSearchMatch, 'channel'>,
): void => {
  const threadTs = slackThreadTs(permalink) ?? ts;
  if (!ts || !threadTs) return;
  const trimmed = files.map(trimSlackFile);
  const message = { ts, user, text: text?.slice(0, SLACK_THREAD_CONTEXT_MAX), subtype, bot_id: botId, files: trimmed };
  for (const file of trimmed) {
    if (file.id && !slack.files.has(file.id)) slack.files.set(file.id, { file, conversationId, message, threadTs });
  }
};

const addSearchedFile = (slack: EvidenceStore['slack'], file: SlackFile, query: string): void => {
  const conversation = slackFileConversations(file)
    .map((id) => slack.conversations.get(id))
    .find(Boolean);
  if (!file.id || !conversation || slack.searchedFiles.has(file.id) || !slackFileNameMatches(file, [query])) return;
  const team = file.user_team ?? file.source_team;
  const sharedWithTeam = Boolean(conversation.is_ext_shared && conversation.context_team_id === slack.teamId);
  const ownTeam = team ? team === slack.teamId : !conversation.is_ext_shared;
  if (ownTeam || sharedWithTeam) {
    slack.searchedFiles.set(file.id, { file: trimSlackFile(file), conversationId: conversation.id });
  }
};

const ingestSlack = (store: EvidenceStore, url: URL, body: string): void => {
  const { slack } = store;
  slack.touched = true;

  const method = url.pathname.match(SLACK_METHOD_PATH)?.[1];
  const page = parse<{ ok?: boolean }>(body, EVIDENCE_ERRORS.slackBadResponse);
  if (!method || !Object.hasOwn(SLACK_PARAMS, method)) throw new Error(EVIDENCE_ERRORS.slackBadResponse);
  if (!page.ok) throw new Error(EVIDENCE_ERRORS.slackRequestFailed);
  onlyParams(url, SLACK_PARAMS[method], EVIDENCE_ERRORS.slackBadResponse);

  if (method === 'auth.test') {
    const {
      user_id: userId,
      user,
      team,
      team_id: teamId,
    } = parse<SlackAuthTest>(body, EVIDENCE_ERRORS.slackAccountUnreadable);
    if (!userId || !teamId) throw new Error(EVIDENCE_ERRORS.slackAccountUnreadable);
    if (slack.userId && (slack.userId !== userId || slack.teamId !== teamId)) {
      throw new Error(EVIDENCE_ERRORS.slackAccountChanged);
    }
    addSelfName(store, user);
    slack.userId = userId;
    slack.teamId = teamId;
    slack.teamName = team ?? SLACK_DEFAULT_TEAM_NAME;
    return;
  }

  if (!slack.userId || !slack.teamId) throw new Error(EVIDENCE_ERRORS.slackIdentityFirst);

  if (method === 'users.conversations') {
    for (const conversation of parse<SlackConversationsPage>(body, EVIDENCE_ERRORS.slackBadResponse).channels ?? []) {
      if (!isSlackSelfDirect(conversation, slack.userId)) slack.conversations.set(conversation.id, conversation);
    }
    return;
  }

  if (method === SLACK_PEOPLE_METHOD) {
    const { user } = parse<SlackUserInfo>(body, EVIDENCE_ERRORS.slackBadResponse);
    if (!user?.id || user.id !== url.searchParams.get('user')) throw new Error(EVIDENCE_ERRORS.slackBadResponse);
    slack.people.set(user.id, slackPersonOf(user));
    return;
  }

  if (method === SLACK_MEMBERS_METHOD) {
    const { members = [] } = parse<SlackMembersPage>(body, EVIDENCE_ERRORS.slackBadResponse);
    const conversation = slack.conversations.get(url.searchParams.get('channel') ?? '');
    if (conversation?.is_mpim) slack.members.set(`slack-${conversation.id}`, members);
    return;
  }

  if (method === SLACK_FILE_INFO_METHOD) {
    const { file } = parse<SlackFileInfo>(body, EVIDENCE_ERRORS.slackBadResponse);
    if (!file?.id || file.id !== url.searchParams.get('file')) throw new Error(EVIDENCE_ERRORS.slackBadResponse);
    slack.fileInfos.set(file.id, trimSlackFile(file));
    return;
  }

  if (method === SLACK_FILE_SEARCH_METHOD) {
    for (const file of parse<SlackFileSearchPage>(body, EVIDENCE_ERRORS.slackBadResponse).files?.matches ?? []) {
      addSearchedFile(slack, file, url.searchParams.get('query') ?? '');
    }
    return;
  }

  const threadLookup = SLACK_THREAD_LOOKUP_QUERY.test(url.searchParams.get('query') ?? '');
  const { userId, teamId } = slack;
  const ingestMatch = ({ channel, ...message }: SlackSearchMatch): void => {
    const conversation = channel?.id ? slack.conversations.get(channel.id) : undefined;
    // In Slack Connect channels a message carries its author's workspace, so other companies' posts are kept only when
    // the channel was listed from the subject's own workspace.
    const sharedWithTeam = Boolean(conversation?.is_ext_shared && conversation.context_team_id === teamId);
    if (message.team !== teamId && !sharedWithTeam) return;
    const ownMs = message.user === userId ? Number(message.ts) * MILLISECONDS_PER_SECOND : 0;
    if (ownMs > 0) slack.firstOwnMs = Math.min(slack.firstOwnMs ?? ownMs, ownMs);

    if (!conversation) return;
    const text = slackMessageText(message);
    if (message.ts && text) slack.texts.set(`${conversation.id}-${message.ts}`, { text, user: message.user });
    addSharedFiles(slack, conversation.id, message);
    if (threadLookup) return;
    const item = slackMessageToEvidence(message, conversation, slack.teamName ?? SLACK_DEFAULT_TEAM_NAME, userId);
    if (!item) return;
    const threadTs = slackThreadTs(message.permalink) ?? message.ts;
    const isOutsideAuthor = sharedWithTeam && Boolean(message.team) && message.team !== teamId;
    slack.items.set(item.id, {
      ...item,
      thread: `slack-${conversation.id}-${threadTs}`,
      ...(isOutsideAuthor && { outsideAuthor: true }),
    });
    if (threadTs && threadTs !== message.ts) slack.parentOf.set(item.id, `${conversation.id}-${threadTs}`);
  };
  for (const match of parse<SlackSearchPage>(body, EVIDENCE_ERRORS.slackBadResponse).messages?.matches ?? []) {
    ingestMatch(match);
  }
};

const base64Bytes = (data: string): number => (data.length * 3) / 4;

const ingestSlackFile = ({ slack }: EvidenceStore, url: URL, body: string): void => {
  const bytes = base64Bytes(body);
  const kept = slack.downloads.reduce((sum, download) => sum + base64Bytes(download.data), 0);
  const fits = bytes > 0 && bytes <= SLACK_FILE_MAX_BYTES && kept + bytes <= SLACK_FILES_BYTES_MAX;
  const known = slack.downloads.some((download) => download.url === url.href);
  if (fits && !known && slack.downloads.length < SLACK_FILES_MAX) slack.downloads.push({ url: url.href, data: body });
};

interface GranolaCall {
  name: 'get_account_info' | 'get_meetings' | 'get_meeting_transcript';
  meetingIds: string[];
}

const hasExactKeys = (value: object, keys: string[]): boolean => {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => own.includes(key));
};

const isMeetingId = (value: unknown): value is string => typeof value === 'string' && GRANOLA_MEETING_ID.test(value);

const granolaCallOf = (requestBody: string): GranolaCall => {
  const call = parse<{ jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown }>(
    requestBody,
    EVIDENCE_ERRORS.granolaBadResponse,
  );
  const params = call.params as { name?: unknown; arguments?: unknown } | undefined;
  const args = params?.arguments as Record<string, unknown> | undefined;
  const wellFormed =
    typeof call === 'object' &&
    call !== null &&
    hasExactKeys(call, ['jsonrpc', 'id', 'method', 'params']) &&
    call.jsonrpc === '2.0' &&
    call.id === 1 &&
    call.method === 'tools/call' &&
    typeof params === 'object' &&
    params !== null &&
    hasExactKeys(params, ['name', 'arguments']) &&
    typeof args === 'object' &&
    args !== null &&
    !Array.isArray(args);
  if (!wellFormed) throw new Error(EVIDENCE_ERRORS.granolaBadResponse);

  if (params.name === 'get_account_info' && hasExactKeys(args, [])) return { name: params.name, meetingIds: [] };

  const ids = args.meeting_ids;
  if (
    params.name === 'get_meetings' &&
    hasExactKeys(args, ['meeting_ids']) &&
    Array.isArray(ids) &&
    ids.length > 0 &&
    ids.length <= GRANOLA_MEETINGS_PER_CALL &&
    ids.every(isMeetingId)
  ) {
    return { name: params.name, meetingIds: ids.map((id) => id.toLowerCase()) };
  }

  if (params.name === 'get_meeting_transcript' && hasExactKeys(args, ['meeting_id']) && isMeetingId(args.meeting_id)) {
    return { name: params.name, meetingIds: [args.meeting_id.toLowerCase()] };
  }

  throw new Error(EVIDENCE_ERRORS.granolaBadResponse);
};

const ingestGranola = (store: EvidenceStore, { url, method, requestBody, body }: VerifiedFetch): void => {
  const { granola } = store;
  if (method !== 'POST' || url.href !== GRANOLA_MCP_URL) throw new Error(EVIDENCE_ERRORS.granolaBadResponse);

  const call = granolaCallOf(requestBody);
  const result = granolaToolResult(body);
  if (!result || result.isError) throw new Error(EVIDENCE_ERRORS.granolaRequestFailed);
  granola.touched = true;

  if (call.name === 'get_account_info') {
    const account = parse<GranolaAccount>(result.text, EVIDENCE_ERRORS.granolaAccountUnreadable);
    const email = account.email?.trim().toLowerCase();
    if (!email) throw new Error(EVIDENCE_ERRORS.granolaAccountUnreadable);
    granola.email = email;
    granola.freePlan = account.mcp_plan === GRANOLA_FREE_PLAN;
    return;
  }

  if (!granola.email) throw new Error(EVIDENCE_ERRORS.granolaIdentityFirst);

  if (call.name === 'get_meetings') {
    const connected = granolaConnectedEmail(result.text);
    const meetings = parseGranolaMeetings(result.text, call.meetingIds);
    if (!meetings) throw new Error(EVIDENCE_ERRORS.granolaMeetingsUnreadable);
    if (connected && connected !== granola.email) throw new Error(EVIDENCE_ERRORS.granolaAccountMismatch);
    for (const meeting of meetings) granola.meetings.set(meeting.id, meeting);
    return;
  }

  const transcript = granolaTranscriptOf(result.text, call.meetingIds[0]);
  if (transcript === null) throw new Error(EVIDENCE_ERRORS.granolaTranscriptUnreadable);
  granola.transcripts.set(call.meetingIds[0], transcript);
};

// Takes one proven response and adds what it says to the store. Anything GTP did not ask for is refused.
export const ingestFetch = (store: EvidenceStore, fetched: VerifiedFetch): void => {
  if (store.seen.has(fetched.identifier)) return;

  const { url, body } = fetched;
  if (url.protocol !== 'https:' || url.port || url.username || url.password)
    throw new Error(EVIDENCE_ERRORS.badResponse);

  if (url.hostname === GMAIL_HOST) ingestGmail(store, url, body);
  else if (url.hostname === GITHUB_HOST) ingestGithub(store, fetched);
  else if (url.hostname === SLACK_HOST) ingestSlack(store, url, body);
  else if (url.hostname === SLACK_FILES_HOST) ingestSlackFile(store, url, body);
  else if (url.hostname === SLACK_FILES_ORIGIN_HOST)
    ingestSlackFile(store, new URL(`${url.pathname}${url.search}`, `https://${SLACK_FILES_HOST}`), body);
  else if (url.hostname === GRANOLA_HOST) ingestGranola(store, fetched);
  else throw new Error(EVIDENCE_ERRORS.badResponse);

  store.seen.add(fetched.identifier);
};

const PROVIDERS: Record<EvidenceItem['provider'], WorkItem['provider']> = {
  gmail: 'google',
  github: 'github',
  slack: 'slack',
  granola: 'granola',
};

const toWorkItem = (item: EvidenceItem): WorkItem => ({
  ...item,
  provider: PROVIDERS[item.provider],
});

interface ProvenEvidence {
  items: WorkItem[];
  ownEmails: string[];
  subjectNames: string[];
  accounts: ArtifactAccount[];
  searched: EvidenceSourceId[];
  withItems: EvidenceSourceId[];
  sources: SourceProfile[];
  granolaHistoryDays: number | null;
}

const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

const slackProfile = ({ slack }: EvidenceStore): SourceProfile[] => {
  if (!slack.touched) return [];
  const conversations = [...slack.conversations.values()];
  const opened = conversations.map((conversation) => conversation.created ?? 0).filter((seconds) => seconds > 0);
  const messages = [...slack.texts].map(([key, { user }]) => ({
    ms: Number(key.slice(key.lastIndexOf('-') + 1)) * MILLISECONDS_PER_SECOND,
    user,
  }));
  const times = messages.map(({ ms }) => ms).filter((ms) => ms > 0);
  const direct = conversations.filter((conversation) => conversation.is_im || conversation.is_mpim).length;
  return [
    {
      source: 'slack',
      workspace: slack.teamName ?? SLACK_DEFAULT_TEAM_NAME,
      oldest_conversation_opened: opened.length ? isoDay(Math.min(...opened) * MILLISECONDS_PER_SECOND) : null,
      channels: conversations.length - direct,
      direct_messages: direct,
      people_in_messages: new Set(messages.map(({ user }) => user).filter(Boolean)).size,
      messages_from: times.length ? isoDay(Math.min(...times)) : null,
      messages_to: times.length ? isoDay(Math.max(...times)) : null,
    },
  ];
};

// A workspace or folder share lets the account read notes of meetings its owner was never in.
const isInMeeting = (meeting: GranolaMeetingNote, own: Set<string | null>): boolean =>
  (!meeting.organizer && !meeting.participants.length) ||
  own.has(meeting.organizer) ||
  meeting.participants.some((participant) => own.has(participant.email));

const granolaProfile = ({ gmail, granola }: EvidenceStore): SourceProfile[] => {
  if (!granola.touched) return [];
  const own = new Set([...gmail.mailboxes, granola.email].filter(Boolean));
  const meetings = [...granola.meetings.values()];
  const dates = meetings.map((meeting) => meeting.at).sort();
  const recorded = meetings.filter((meeting) =>
    meeting.participants.some((participant) => participant.creator && own.has(participant.email)),
  ).length;
  const others = [
    ...new Set(meetings.flatMap((meeting) => meeting.participants.map((participant) => participant.email))),
  ].filter((email) => !own.has(email));
  const domains = others.map(domainOf);
  return [
    {
      source: 'granola',
      meetings_read: meetings.length,
      first_meeting: dates.length ? dates[0].slice(0, 10) : null,
      last_meeting: dates.length ? dates[dates.length - 1].slice(0, 10) : null,
      recorded_by_subject: recorded,
      shared_with_subject: meetings.length - recorded,
      subject_not_in_meeting: meetings.filter((meeting) => !isInMeeting(meeting, own)).length,
      other_people: others.length,
      other_people_on_personal_addresses: domains.filter(isPersonalDomain).length,
      other_organisation_domains: new Set(domains.filter((domain) => !isPersonalDomain(domain))).size,
    },
  ];
};

const provenAccounts = ({ gmail, github, slack, granola }: EvidenceStore): ArtifactAccount[] => [
  ...[...gmail.mailboxes].map((name): ArtifactAccount => ({ source: 'gmail', name })),
  ...(slack.teamName && slack.teamName !== SLACK_DEFAULT_TEAM_NAME
    ? [{ source: 'slack' as const, name: slack.teamName }]
    : []),
  ...(github.login ? [{ source: 'github' as const, name: github.login }] : []),
  ...(granola.email ? [{ source: 'granola' as const, name: granola.email }] : []),
];

// Before the subject's first proven Slack message, someone else's channel post is workspace history, not about the
// subject, unless it mentions them.
const predatesSubject = (item: EvidenceItem, firstOwnMs: number | null): boolean =>
  firstOwnMs !== null &&
  item.direction === 'received' &&
  isSlackChannelLabel(item.title) &&
  !item.body.includes(SLACK_SUBJECT_MENTION) &&
  Date.parse(item.at) < firstOwnMs;

const standardBase64 = (data: string): string => {
  const unpadded = data.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  return unpadded.padEnd(Math.ceil(unpadded.length / 4) * 4, '=');
};

// Excel saves "Unicode text" as UTF-16 with a byte-order mark; a NUL left after decoding means the file is not text.
const plainText = (bytes: Buffer): string | null => {
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
  const text = utf16 ? bytes.subarray(2).toString('utf16le') : bytes.toString('utf8');
  return text.includes('\u0000') ? null : text;
};

// Each file is checked to be what its name says before it is parsed; anything else is dropped.
const attachmentText = async (type: GmailFileType, base64: string): Promise<string | null> => {
  const bytes = Buffer.from(base64, 'base64');
  if (TEXT_TYPES.has(type)) return plainText(bytes);
  if (ZIPPED_TYPES.has(type) && base64.startsWith(ZIP_BASE64_PREFIX))
    return officeText(bytes, type as SupportedFileType);
  if (type === 'rtf' && base64.startsWith(RTF_BASE64_PREFIX)) return officeText(bytes, 'rtf');
  return null;
};

interface ProvenAttachment {
  item: EvidenceItem;
  file: GmailFilePart;
  index: number;
  base64: string;
}

// A PDF or image goes to the model as a file; other documents are turned into text, in parts when long. Either way they
// sit next to their email, in its thread. The same email read from two mailboxes gives its attachments once.
const toAttachmentItems = async ({ item, file, index, base64 }: ProvenAttachment): Promise<EvidenceItem[]> => {
  const title = `Attachment "${file.filename}" to the email "${item.title}"`;
  if (file.type === 'image' || file.type === 'pdf') {
    const mimeType = file.type === 'image' ? slackImageTypeOf(base64) : GMAIL_FILE_TYPES.pdf;
    if (!mimeType || (file.type === 'pdf' && !base64.startsWith(PDF_BASE64_PREFIX))) return [];
    const kind = file.type === 'image' ? 'Image' : 'PDF document';
    return [
      {
        ...item,
        id: `${item.id}${ATTACHMENT_ID_MARK}${index}`,
        title,
        body: `${kind} "${file.filename}", attached to the email "${item.title}". Its full content is in the attached file.`,
        file: { name: file.filename, mimeType, data: base64 },
      },
    ];
  }

  try {
    const text = (await attachmentText(file.type, base64))?.trim().slice(0, ATTACHMENT_TEXT_MAX);
    if (!text) return [];
    const parts = splitText(text, ATTACHMENT_TEXT_CHUNK);
    return parts.map((part, number) => ({
      ...item,
      id: `${item.id}${ATTACHMENT_ID_MARK}${index}-${number}`,
      title: parts.length > 1 ? `${title}, part ${number + 1} of ${parts.length}` : title,
      body: `Text of the ${file.type.toUpperCase()} document "${file.filename}", attached to the email "${item.title}":\n${part}`,
    }));
  } catch {
    Logger.warn(`an attached ${file.type} file could not be read`);
    return [];
  }
};

const attachmentItems = async ({ gmail }: EvidenceStore): Promise<EvidenceItem[]> => {
  const proven = new Map<string, ProvenAttachment>();
  for (const { messageId, attachmentId, data } of gmail.attachments) {
    const message = gmail.messages.get(messageId);
    const index = message?.files.findIndex((file) => file.attachmentId === attachmentId) ?? -1;
    if (message && index >= 0) {
      const key = `${message.item.id}#${index}`;
      if (!proven.has(key)) {
        proven.set(key, { item: message.item, file: message.files[index], index, base64: standardBase64(data) });
      }
    }
  }

  const settled = await mapWithConcurrency(
    [...proven.values()].slice(0, ATTACHMENTS_MAX),
    ATTACHMENT_PARSE_CONCURRENCY,
    toAttachmentItems,
  );
  return settled.flatMap((result) => (result.status === 'fulfilled' ? result.value : []));
};

const withThreadStart = (item: EvidenceItem, { slack }: EvidenceStore, kept: Set<string>): EvidenceItem => {
  const parentKey = slack.parentOf.get(item.id);
  // A parent that is itself evidence is read in the same batch already, except in a direct-message conversation, which is
  // read by date and may be split between the two.
  const parent = parentKey && (item.conversation || !kept.has(parentKey)) ? slack.texts.get(parentKey) : undefined;
  if (!parent || !slack.userId) return item;
  const named = parent.user ? slack.people.get(parent.user)?.name : null;
  const author =
    parent.user === slack.userId
      ? SLACK_SUBJECT_MENTION
      : (named ?? `${SLACK_PERSON_PREFIX}${parent.user ?? 'unknown'}`);
  const text = markSubjectMentions(parent.text, slack.userId).trim().slice(0, SLACK_THREAD_CONTEXT_MAX);
  return { ...item, body: `${item.body}\n\n${SLACK_THREAD_CONTEXT_LABEL}, written by ${author}:\n${text}` };
};

const withSlackPeople = (item: EvidenceItem, { slack }: EvidenceStore): EvidenceItem => {
  const [first, ...rest] = item.participants;
  const id = slackPersonId(first);
  const groupMembers = (slack.members.get(item.conversation ?? '') ?? [])
    .filter((member) => member !== slack.userId && member !== id)
    .map((member) => slackParticipant(member, slack.people.get(member)));
  return {
    ...item,
    ...(id && { participants: [slackParticipant(id, slack.people.get(id)), ...rest] }),
    ...(groupMembers.length > 0 && { groupMembers }),
  };
};

interface SlackFileSource {
  file: SlackFile;
  item: EvidenceItem;
  sharedIn: string;
  after: string;
}

interface ProvenSlackFile extends SlackFileSource {
  data: string;
}

const sharedMessageItem = (
  store: EvidenceStore,
  { conversationId, message, threadTs }: SlackSharedFile,
  items: Map<string, EvidenceItem>,
  threadStarts: Set<string>,
): EvidenceItem | null => {
  const { slack } = store;
  const id = `${conversationId}-${message.ts}`;
  const known = items.get(id);
  if (known) return known;

  const conversation = slack.conversations.get(conversationId);
  if (!conversation || !slack.userId || !threadStarts.has(id)) return null;
  const item = slackMessageToEvidence(message, conversation, slack.teamName ?? SLACK_DEFAULT_TEAM_NAME, slack.userId);
  if (!item) return null;
  return withSlackPeople({ ...item, thread: `slack-${conversationId}-${threadTs}` }, store);
};

const searchedFileItem = (store: EvidenceStore, { file, conversationId }: SlackSearchedFile): EvidenceItem | null => {
  const { slack } = store;
  const conversation = slack.conversations.get(conversationId);
  if (!conversation || !slack.userId) return null;
  const share = slackFileShareOf(file, conversationId);
  const ts = share?.ts ?? (file.created ? String(file.created) : undefined);
  const message = { ts, user: file.user, files: [file] };
  const item = slackMessageToEvidence(message, conversation, slack.teamName ?? SLACK_DEFAULT_TEAM_NAME, slack.userId);
  if (!item || predatesSubject(item, slack.firstOwnMs)) return null;
  const threadTs = share?.thread_ts ?? share?.ts;
  return withSlackPeople(threadTs ? { ...item, thread: `slack-${conversationId}-${threadTs}` } : item, store);
};

const toSlackFileItems = async ({
  file,
  item: source,
  sharedIn,
  after,
  data,
}: ProvenSlackFile): Promise<EvidenceItem[]> => {
  const name = slackFileName(file);
  const type = slackFileTypeOf(file);
  const item = { ...source, id: `${source.id}${ATTACHMENT_ID_MARK}${file.id}` };

  if (type === 'image' || type === 'pdf') {
    const mimeType = type === 'image' ? slackImageTypeOf(data) : GMAIL_FILE_TYPES.pdf;
    if (!mimeType || (type === 'pdf' && !data.startsWith(PDF_BASE64_PREFIX))) return [];
    const kind = type === 'image' ? 'Image' : 'PDF document';
    return [
      {
        ...item,
        body: `${kind} "${name}", ${sharedIn}. Its full content is in the attached file.${after}`,
        file: { name, mimeType, data },
      },
    ];
  }
  if (!type) return [];

  try {
    const text = (await attachmentText(type, data))?.trim().slice(0, ATTACHMENT_TEXT_MAX);
    if (!text) return [];
    const parts = splitText(text, ATTACHMENT_TEXT_CHUNK);
    return parts.map((part, number) => ({
      ...item,
      id: `${item.id}-${number}`,
      body: `Text of the ${type.toUpperCase()} document "${name}", ${sharedIn}${parts.length > 1 ? `, part ${number + 1} of ${parts.length}` : ''}:\n${part}`,
    }));
  } catch {
    Logger.warn(`a ${type} file shared in Slack could not be read`);
    return [];
  }
};

const slackFileItems = async (store: EvidenceStore, items: Map<string, EvidenceItem>): Promise<EvidenceItem[]> => {
  const { slack } = store;
  const byUrl = new Map<string, SlackSharedFile>();
  for (const shared of slack.files.values()) {
    const file = (shared.file.id && slack.fileInfos.get(shared.file.id)) || shared.file;
    const url = slackFileUrl(file);
    if (url && !byUrl.has(url)) byUrl.set(url, { ...shared, file });
  }

  const searchedByUrl = new Map<string, { searched: SlackSearchedFile; file: SlackFile }>();
  for (const searched of slack.searchedFiles.values()) {
    const file = (searched.file.id && slack.fileInfos.get(searched.file.id)) || searched.file;
    const url = slackFileUrl(file);
    if (url && !searchedByUrl.has(url)) searchedByUrl.set(url, { searched, file });
  }

  const threadStarts = new Set([...items.keys()].flatMap((id) => slack.parentOf.get(id) ?? []));
  const sourceOf = (url: string): SlackFileSource | null => {
    const shared = byUrl.get(url);
    const message = shared ? sharedMessageItem(store, shared, items, threadStarts) : null;
    if (shared && message) {
      const sharedIn = `shared in the Slack message ${message.id}`;
      return { file: shared.file, item: message, sharedIn, after: ` That message:\n${message.body}` };
    }
    const found = searchedByUrl.get(url);
    const item = found ? searchedFileItem(store, found.searched) : null;
    if (!found || !item) return null;
    const sharedIn = `shared in the Slack conversation ${item.title}, found by its name; the message it was shared with was not read`;
    return { file: found.file, item, sharedIn, after: '' };
  };

  const read = new Set<string>();
  const proven = slack.downloads.flatMap(({ url, data }): ProvenSlackFile[] => {
    const source = sourceOf(url);
    const id = source?.file.id;
    if (!source || !id || read.has(id)) return [];
    read.add(id);
    return [{ ...source, data }];
  });

  const settled = await mapWithConcurrency(proven, ATTACHMENT_PARSE_CONCURRENCY, toSlackFileItems);
  return settled.flatMap((result) => (result.status === 'fulfilled' ? result.value : []));
};

const githubRepositoryRecords = (github: EvidenceStore['github']): GithubRepositoryRecord[] => {
  const activityByKey = new Map(
    githubBusiestRepositories(github.found).map(([name, activity]) => [name.toLowerCase(), { name, activity }]),
  );
  const committedCollaborations = [...github.collaborations.keys()].filter((key) => github.commits.get(key)?.length);
  const keys = new Set([...activityByKey.keys(), ...github.owned.keys(), ...committedCollaborations]);

  return [...keys].map((key) => {
    const owned = github.owned.get(key);
    const collaboration = github.collaborations.get(key);
    const listed = owned ?? collaboration;
    return {
      fullName: listed?.full_name ?? activityByKey.get(key)?.name ?? key,
      activity: activityByKey.get(key)?.activity ?? [],
      repository: listed ?? github.repositories.get(key) ?? null,
      owned: Boolean(owned),
      collaborator: !owned && Boolean(collaboration),
      commits: github.commits.get(key) ?? [],
      commitsCapped: github.commitsCapped.has(key),
      reviews: github.reviews,
    };
  });
};

export const buildEvidence = async (store: EvidenceStore, accountName?: string): Promise<ProvenEvidence> => {
  const { gmail, github, slack, granola } = store;
  const { mailboxes } = gmail;
  const gmailUsed = mailboxes.size > 0 || gmail.items.size > 0;

  if (!gmailUsed && !github.touched && !slack.touched && !granola.touched) throw new Error(EVIDENCE_ERRORS.noSources);

  const evidence: EvidenceItem[] = [...gmail.items.values(), ...(await attachmentItems(store))];

  if (github.touched) {
    evidence.push(
      ...github.found.map((found) =>
        githubItemToEvidence(
          found,
          github.reviews.get(githubPullKey(githubRepoName(found.item.repository_url), found.item.number)),
        ),
      ),
    );
    evidence.push(...githubRepositoryRecords(github).map(githubRepositoryToEvidence));
    if (github.login) evidence.push(githubAccountToEvidence(github.found, github.login));
  }
  if (slack.touched) {
    const kept = [...slack.items.values()].filter((item) => !predatesSubject(item, slack.firstOwnMs));
    const keptIds = new Set(kept.map((item) => item.id));
    const messages = kept.map((item) => withSlackPeople(withThreadStart(item, store, keptIds), store));
    evidence.push(...messages, ...(await slackFileItems(store, new Map(messages.map((item) => [item.id, item])))));
  }
  const own = new Set([...mailboxes, granola.email].filter(Boolean));
  for (const meeting of granola.meetings.values()) {
    const items = granolaNoteToEvidence(meeting, granola.email ?? '', granola.transcripts.get(meeting.id));
    evidence.push(...(isInMeeting(meeting, own) ? items : items.map((item) => ({ ...item, notAttended: true }))));
  }

  for (const meeting of granola.meetings.values()) {
    for (const { name, email } of meeting.participants) if (own.has(email.toLowerCase())) addSelfName(store, name);
  }
  addSelfName(store, github.login);
  const accountSelfName = nameLike(accountName);

  const newest = evidence.sort((a, b) => b.at.localeCompare(a.at)).slice(0, EVIDENCE_MAX_ITEMS);
  return {
    items: newest.map(toWorkItem),
    ownEmails: [...mailboxes],
    subjectNames: [...new Set([...(accountSelfName ? [accountSelfName] : []), ...store.selfNames])],
    accounts: provenAccounts(store),
    searched: [
      ...(gmailUsed ? ['gmail' as const] : []),
      ...(github.touched ? ['github' as const] : []),
      ...(slack.touched ? ['slack' as const] : []),
      ...(granola.touched ? ['granola' as const] : []),
    ],
    withItems: [...new Set(evidence.map((item) => item.provider))],
    sources: [...slackProfile(store), ...granolaProfile(store)],
    granolaHistoryDays: granola.freePlan ? GRANOLA_FREE_HISTORY_DAYS : null,
  };
};

// Verifies one chunk of proofs, all made for this user, and adds them to the store.
export const ingestProofs = (store: EvidenceStore, proofs: Proof[], googleSub: string): void => {
  for (const verified of verifyProofs(proofs, googleSub)) ingestFetch(store, verified);
};
