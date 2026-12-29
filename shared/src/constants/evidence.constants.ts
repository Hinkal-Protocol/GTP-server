import { DEPLOYMENT_MODE, DEPLOYMENT_MODES, type DeploymentMode } from './deployment.constants';

export const EVIDENCE_MAX_TEXT = 1500;
export const EVIDENCE_MAX_ITEMS = 15_000;
export const EMAIL_MAX_TEXT = 6000;
export const EMAIL_QUOTED_MAX = 600;
export const EMAIL_QUOTED_LABEL =
  '[Earlier message this email quotes; not part of its new text. Its author is named below when shown]';
export const GMAIL_ATTACHMENT_MAX_BYTES = 1_000_000;
export const GMAIL_ATTACHMENTS_PER_MAILBOX = 20;
export const GMAIL_ATTACHMENT_BYTES_PER_MAILBOX = 5_000_000;
export const GMAIL_INLINE_IMAGE_MIN_BYTES = 20_000; // 20 KB
export const GMAIL_IMAGE_NAME = /\.(png|jpe?g|webp)$/i;
export const GMAIL_FILE_TYPES = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  rtf: 'application/rtf',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  txt: 'text/plain',
  md: 'text/markdown',
} as const;

export const GMAIL_SENT_LABEL = 'SENT';
export const GMAIL_DRAFT_LABEL = 'DRAFT';
export const GMAIL_THREAD_URL = 'https://mail.google.com/mail/u/0/#all/';
// Spaces within one line only: "\s*" across blank lines made each newline rescan the rest (quadratic time).
export const GMAIL_QUOTED_REPLY_PATTERN = /\n[^\S\n]*(On .+ wrote:|-{2,}[^\S\n]*Original Message|_{5,}|>+\s)/;
export const GMAIL_FORWARD_SUBJECT_PATTERN = /^\s*fwd?\s*:/i;

export const SLACK_THREAD_BROADCAST = 'thread_broadcast';
export const SLACK_DEFAULT_TEAM_NAME = 'Slack';
export const SLACK_THREAD_CONTEXT_MAX = 600;
export const SLACK_THREAD_CONTEXT_LABEL = '[Start of the thread this message replies to]';
export const SLACK_THREAD_LOOKUP_QUERY = /^in:#\S+ after:\d{4}-\d{2}-\d{2} before:\d{4}-\d{2}-\d{2}$/;
export const SLACK_SUBJECT_MENTION = '@SUBJECT';
export const SLACK_PERSON_PREFIX = 'slack:';
export const SLACK_PARTICIPANT_TITLE = /^[^()<>]+ \(([^()<>]+)\) <[^<>]+>$/;
export const SLACK_PEOPLE_METHOD = 'users.info';
export const SLACK_MEMBERS_METHOD = 'conversations.members';
export const SLACK_GROUP_LABEL = 'group-dm';
export const SLACK_PREVIEW_LABEL = '[Link preview in this message:';
export const SLACK_PREVIEWS_MAX = 3;
export const SLACK_PREVIEW_TEXT_MAX = 500;
export const SLACK_FILE_INFO_METHOD = 'files.info';
export const SLACK_FILE_SEARCH_METHOD = 'search.files';
export const SLACK_FILE_SHARE = 'file_share';
export const SLACK_FILE_CHECK_INFO = 'check_file_info';
export const SLACK_FILES_HOST = 'files.slack.com';
export const SLACK_FILES_ORIGIN_HOST = 'files-origin.slack.com';
export const SLACK_FILE_LABEL = '[File shared in this message:';
export const SLACK_FILE_EXTENSION = /\.([a-z][a-z0-9]{1,4})$/i;
export const SLACK_FILE_WORD_PREFIX_MIN = 3;
export const SLACK_FILE_IMAGE_THUMBS = [
  'thumb_1024',
  'thumb_960',
  'thumb_800',
  'thumb_720',
  'thumb_480',
  'thumb_360',
] as const;
export const SLACK_FILE_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const SLACK_FILE_MAX_BYTES = 1_000_000; // 1 MB
export const SLACK_FILES_BYTES_MAX = 4_000_000; // 4 MB
export const SLACK_FILES_MAX = 10;
export const SLACK_FILE_FIELDS = [
  'id',
  'name',
  'title',
  'mimetype',
  'filetype',
  'pretty_type',
  'size',
  'mode',
  'is_external',
  'file_access',
  'is_hidden_by_limit',
  'url_private',
  'url_private_download',
  'user',
  'created',
  'channels',
  'groups',
  'ims',
  'user_team',
  'source_team',
  ...SLACK_FILE_IMAGE_THUMBS,
] as const;

export const GITHUB_MAX_REPOSITORIES = 30;
export const GITHUB_OWNED_REPOSITORIES_PATH = '/user/repos';
export const GITHUB_OWNED_AFFILIATION = 'owner';
export const GITHUB_COLLABORATOR_AFFILIATION = 'collaborator';
export const GITHUB_OWNED_PAGE_SIZE = 100;
export const GITHUB_OWNED_MAX_PAGES = 3;
export const GITHUB_MAX_PROJECTS = 30;
export const GITHUB_MAX_COLLABORATIONS = 20;
export const GITHUB_COMMITS_PAGE_SIZE = 100;
export const GITHUB_COMMITS_MAX_PAGES = 3;
export const GITHUB_PROJECT_SAMPLE_COMMITS = 30;
export const GITHUB_COMMIT_MESSAGE_MAX = 160;
export const GITHUB_REPO_SAMPLE_TITLES = 50;
export const GITHUB_WORK_DATES_LABEL = 'Dates of their own work:';
export const GITHUB_REVIEW_DATES_LABEL = 'Dates of what they reviewed or commented on:';
export const DATE_SPAN_MIN_DAYS = 15;
export const DATE_SPAN_MIN_MONTHS = 3;
export const DATE_SPAN_MIN_SHARE = 0.8; // 80% of the months
export const GITHUB_GRAPHQL_PATH = '/graphql';
export const GITHUB_GRAPHQL_URL = `https://api.github.com${GITHUB_GRAPHQL_PATH}`;
export const GITHUB_REPOS_API_URL = 'https://api.github.com/repos/';
export const GITHUB_REVIEWS_PAGE_SIZE = 50;
export const GITHUB_REVIEWS_PER_PULL = 100;
export const GITHUB_REVIEW_TEXTS_PER_PULL = 20;
export const GITHUB_REVIEW_COMMENTS = 3;
export const GITHUB_REVIEW_TEXT_MAX = 300;
export const GITHUB_PULL_COMMENTS_READ = 10;
export const GITHUB_PULL_COMMENTS = 5;
export const GITHUB_PULL_DISCUSSION_TEXT_MAX = 5000;
export const GITHUB_REVIEWS_QUERY = `query($q: String!, $after: String) { search(query: $q, type: ISSUE, first: ${GITHUB_REVIEWS_PAGE_SIZE}, after: $after) { pageInfo { hasNextPage endCursor } nodes { ... on PullRequest { databaseId number title body url createdAt state mergedAt closedAt isDraft authorAssociation author { login } repository { nameWithOwner } reviews(first: ${GITHUB_REVIEWS_PER_PULL}) { totalCount nodes { id state submittedAt isCopilotCodeReview authorAssociation author { __typename login } } } reviewTexts: reviews(first: ${GITHUB_REVIEW_TEXTS_PER_PULL}) { nodes { id body comments(first: ${GITHUB_REVIEW_COMMENTS}) { nodes { body } } } } comments(last: ${GITHUB_PULL_COMMENTS_READ}) { totalCount nodes { createdAt authorAssociation author { __typename login } body } } mergedBy { login } closedBy: timelineItems(itemTypes: [CLOSED_EVENT], last: 1) { nodes { ... on ClosedEvent { actor { login } } } } } } } }`;
export const GITHUB_REVIEW_STATE_WORDS: Record<string, string> = {
  APPROVED: 'approved',
  CHANGES_REQUESTED: 'asked for changes',
  COMMENTED: 'commented without approving or asking for changes',
  DISMISSED: 'review later dismissed',
};

export const GRANOLA_MCP_URL = 'https://mcp.granola.ai/mcp';
export const GRANOLA_AUTH_URL = 'https://mcp-auth.granola.ai/oauth2';
// Granola reads GTP's client details from this URL (OAuth Client ID Metadata Document). Local dev uses the staging one.
const GRANOLA_CLIENT_IDS: Record<DeploymentMode, string> = {
  [DEPLOYMENT_MODES.development]: 'https://staging.askgtp.com/oauth/granola-client-staging.json',
  [DEPLOYMENT_MODES.staging]: 'https://staging.askgtp.com/oauth/granola-client-staging.json',
  [DEPLOYMENT_MODES.production]: 'https://askgtp.com/oauth/granola-client.json',
};
export const GRANOLA_CLIENT_ID = GRANOLA_CLIENT_IDS[DEPLOYMENT_MODE];
export const GRANOLA_CALLBACK_PATH = '/granola/callback';
export const GRANOLA_FREE_PLAN = 'free';
export const GRANOLA_FREE_HISTORY_DAYS = 30;
export const GRANOLA_TRANSCRIPT_TITLE = 'Meeting transcript';
export const GRANOLA_RECORDER_LABEL = 'Me:';
export const GRANOLA_OTHERS_LABEL = 'Them:';
export const GRANOLA_AUDIO_LABEL = /^(Microphone|System audio)(?: \((.+?)\))?: ?/gmu;
export const GRANOLA_SPEAKER_LINE = /^[^\s:][^:]{0,59}:$/u;
export const GRANOLA_MEETING_ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|not_[0-9a-z]+)$/i;
export const GRANOLA_MEETINGS_PER_CALL = 10;
export const GRANOLA_MEETING_SUMMARY_MAX = 600;
export const GRANOLA_OVERVIEW_LIMIT = 1_000;
