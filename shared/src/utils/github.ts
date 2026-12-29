import {
  DATE_SPAN_MIN_DAYS,
  DATE_SPAN_MIN_MONTHS,
  DATE_SPAN_MIN_SHARE,
  GITHUB_COMMIT_MESSAGE_MAX,
  GITHUB_COMMITS_PAGE_SIZE,
  GITHUB_MAX_REPOSITORIES,
  GITHUB_OWNED_PAGE_SIZE,
  GITHUB_OWNED_REPOSITORIES_PATH,
  GITHUB_PROJECT_SAMPLE_COMMITS,
  GITHUB_PULL_COMMENTS,
  GITHUB_PULL_DISCUSSION_TEXT_MAX,
  GITHUB_REPO_SAMPLE_TITLES,
  GITHUB_REPOS_API_URL,
  GITHUB_REVIEW_DATES_LABEL,
  GITHUB_REVIEW_STATE_WORDS,
  GITHUB_REVIEW_TEXT_MAX,
  GITHUB_REVIEWS_PER_PULL,
  GITHUB_REVIEWS_QUERY,
  GITHUB_WORK_DATES_LABEL,
} from '../constants';
import { isoDate, normalizeBody } from './text';
import type {
  EvidenceItem,
  GithubAffiliation,
  GithubCommit,
  GithubFound,
  GithubInvolvement,
  GithubOwnedRepository,
  GithubPullActor,
  GithubPullComment,
  GithubPullReviews,
  GithubRepository,
  GithubReview,
  GithubReviewedPull,
  GithubSearchItem,
} from '../types';

// The part of a search that names whose activity is read, and how. The browser builds its searches from this and the
// server accepts nothing else, so a search cannot be widened with extra or repeated qualifiers.
export const githubInvolvementTerms = (involvement: GithubInvolvement, login: string): string => {
  if (involvement === 'own') return `author:${login}`;
  if (involvement === 'review') return `reviewed-by:${login} -author:${login}`;
  return `commenter:${login} -author:${login} -reviewed-by:${login}`;
};

export const GITHUB_INVOLVEMENTS: GithubInvolvement[] = ['own', 'review', 'comment'];
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Matches the whole search, `<terms> is:<issue|pull-request> created:<date>..<date>`, and returns how it involves `login`.
export const githubInvolvementOf = (query: string, login: string): GithubInvolvement | null =>
  GITHUB_INVOLVEMENTS.find((involvement) =>
    new RegExp(
      `^${escapeRegExp(githubInvolvementTerms(involvement, login))} is:(issue|pull-request) created:\\d{4}-\\d{2}-\\d{2}\\.\\.\\d{4}-\\d{2}-\\d{2}$`,
      'i',
    ).test(query),
  ) ?? null;

export const githubRepoName = (repositoryUrl: string): string => repositoryUrl.split('/repos/')[1] ?? repositoryUrl;

export const githubSameLogin = (first: string, second: string): boolean => first.toLowerCase() === second.toLowerCase();

export const githubReviewsBody = (query: string, after: string | null): string =>
  JSON.stringify({ query: GITHUB_REVIEWS_QUERY, variables: { q: query, after } });

export const githubPullKey = (fullName: string, number: number): string => `${fullName.toLowerCase()}#${number}`;

export const githubFoundKey = ({ item }: GithubFound): string =>
  item.pull_request ? githubPullKey(githubRepoName(item.repository_url), item.number) : `issue:${item.id}`;

export const githubPullToFound = (pull: GithubReviewedPull): GithubFound | null => {
  if (!pull.databaseId || !pull.number || !pull.repository || !pull.createdAt) return null;
  return {
    involvement: 'own',
    item: {
      id: pull.databaseId,
      number: pull.number,
      title: pull.title ?? '',
      body: pull.body ?? null,
      html_url: pull.url ?? '',
      created_at: pull.createdAt,
      repository_url: `${GITHUB_REPOS_API_URL}${pull.repository.nameWithOwner}`,
      pull_request: { merged_at: pull.mergedAt ?? null },
      author_association: pull.authorAssociation,
      state: pull.state === 'OPEN' ? 'open' : 'closed',
      closed_at: pull.closedAt ?? null,
      draft: pull.isDraft,
    },
  };
};

const reviewText = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, GITHUB_REVIEW_TEXT_MAX);

const isAutomatedReview = (review: GithubReview): boolean =>
  review.author?.__typename === 'Bot' || Boolean(review.isCopilotCodeReview);

const pullActor = (actor: { login: string } | null | undefined, login: string): GithubPullActor => ({
  login: actor?.login ?? null,
  byAuthor: Boolean(actor && githubSameLogin(actor.login, login)),
});

export const githubOthersReviews = (pull: GithubReviewedPull, login: string): GithubPullReviews => {
  const listed = pull.reviews?.nodes ?? [];
  const texts = new Map((pull.reviewTexts?.nodes ?? []).flatMap((text) => (text?.id ? [[text.id, text]] : [])));
  const reviews = listed
    .filter((review): review is GithubReview => Boolean(review) && review?.state !== 'PENDING')
    .filter((review) => !review.author || !githubSameLogin(review.author.login, login))
    .map((review) => {
      const text = !isAutomatedReview(review) && review.id ? texts.get(review.id) : undefined;
      return {
        state: review.state,
        submittedAt: review.submittedAt,
        isCopilotCodeReview: review.isCopilotCodeReview,
        authorAssociation: review.authorAssociation,
        author: review.author && { __typename: review.author.__typename, login: review.author.login },
        body: text?.body ? reviewText(text.body) : null,
        comments: {
          nodes: (text?.comments?.nodes ?? [])
            .filter((comment) => comment?.body)
            .map((comment) => ({ body: reviewText(comment?.body ?? '') })),
        },
      };
    })
    .sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''));
  const fetched = (pull.comments?.nodes ?? []).filter((comment): comment is GithubPullComment => Boolean(comment));
  const byPeople = fetched.filter((comment) => comment.body && comment.author?.__typename !== 'Bot');
  const comments = byPeople.slice(-GITHUB_PULL_COMMENTS).map((comment) => ({
    createdAt: comment.createdAt,
    authorAssociation: comment.authorAssociation,
    author: comment.author && { __typename: comment.author.__typename, login: comment.author.login },
    body: reviewText(comment.body ?? ''),
    byAuthor: Boolean(comment.author && githubSameLogin(comment.author.login, login)),
  }));
  return {
    reviews,
    unread: Math.max(0, (pull.reviews?.totalCount ?? listed.length) - listed.length),
    comments,
    earlierComments:
      Math.max(0, (pull.comments?.totalCount ?? fetched.length) - fetched.length) + byPeople.length - comments.length,
    ...(pull.mergedBy !== undefined && { mergedBy: pullActor(pull.mergedBy, login) }),
    ...(pull.closedBy?.nodes?.length && { closedBy: pullActor(pull.closedBy.nodes.at(-1)?.actor, login) }),
  };
};

export const githubOwnedRepositoriesPath = (affiliation: GithubAffiliation, page: number): string =>
  `${GITHUB_OWNED_REPOSITORIES_PATH}?affiliation=${affiliation}&sort=pushed&per_page=${GITHUB_OWNED_PAGE_SIZE}&page=${page}`;

export const githubCommitsPath = (fullName: string, login: string, page: number): string =>
  `/repos/${fullName}/commits?author=${encodeURIComponent(login)}&per_page=${GITHUB_COMMITS_PAGE_SIZE}&page=${page}`;

export const githubOwnProjects = (repositories: GithubOwnedRepository[], login: string): GithubOwnedRepository[] =>
  repositories.filter((repository) => !repository.fork && githubSameLogin(repository.owner.login, login));

export const githubCollaborations = (repositories: GithubOwnedRepository[], login: string): GithubOwnedRepository[] =>
  repositories.filter((repository) => !repository.fork && !githubSameLogin(repository.owner.login, login));

const activeSpanMs = ({ created_at: createdAt, pushed_at: pushedAt }: GithubOwnedRepository): number =>
  Math.max(0, Date.parse(pushedAt ?? '') - Date.parse(createdAt ?? '')) || 0;

export const githubLongestRunningProjects = (
  projects: GithubOwnedRepository[],
  limit: number,
): GithubOwnedRepository[] => [...projects].sort((a, b) => activeSpanMs(b) - activeSpanMs(a)).slice(0, limit);

const associationLine = ({ item, involvement }: GithubFound): string =>
  involvement === 'own' && item.author_association
    ? `Their association with the repository, as GitHub records it: ${item.author_association}\n`
    : '';

const actorOf = (actor: GithubPullActor | undefined): string => {
  if (!actor) return '';
  if (actor.byAuthor) return ' by them, the author';
  return ` by ${actor.login ?? 'a deleted account'}`;
};

const closedAs = (item: GithubSearchItem): string => {
  if (item.pull_request) return 'closed without merging';
  return item.state_reason ? `closed as ${item.state_reason.replace(/_/g, ' ')}` : 'closed';
};

const itemState = (item: GithubSearchItem, pull?: GithubPullReviews): string => {
  if (item.pull_request?.merged_at) {
    return `merged ${isoDate(new Date(item.pull_request.merged_at))}${actorOf(pull?.mergedBy)}`;
  }
  if (item.state === 'closed') {
    const date = item.closed_at ? ` ${isoDate(new Date(item.closed_at))}` : '';
    return `${closedAs(item)}${date}${actorOf(pull?.closedBy)}`;
  }
  return item.draft ? `${item.state ?? 'open'} (draft)` : (item.state ?? '');
};

const roleLine = ({ item, involvement }: GithubFound): string => {
  const kind = item.pull_request ? 'pull request' : 'issue';
  if (involvement === 'own') return `They opened this ${kind}.\n`;
  const part = involvement === 'review' ? 'reviewed it' : 'only commented on it';
  return `Someone else opened this ${kind}; they ${part}. The description below is the author's account of the author's own work, not theirs.\n`;
};

const statusLine = ({ item }: GithubFound, pull?: GithubPullReviews): string => {
  const state = itemState(item, pull);
  return state ? `Status: ${state}\n` : '';
};

const spreadOverTime = <T>(items: T[], dateOf: (item: T) => string, limit: number): T[] => {
  const byDate = [...items].sort((a, b) => dateOf(a).localeCompare(dateOf(b)));
  if (byDate.length <= limit) return byDate;
  return Array.from({ length: limit }, (_, index) => byDate[Math.floor((index * byDate.length) / limit)]);
};

const reviewerOf = (review: GithubReview): string => {
  const login = review.author?.login ?? 'a deleted account';
  if (isAutomatedReview(review)) return `an automated reviewer (bot) ${login}`;
  return review.authorAssociation ? `${login} (${review.authorAssociation})` : login;
};

const reviewLine = (review: GithubReview, withText: boolean): string => {
  const date = review.submittedAt ? `${isoDate(new Date(review.submittedAt))} ` : '';
  const state = GITHUB_REVIEW_STATE_WORDS[review.state] ?? review.state.toLowerCase();
  const said = withText
    ? [review.body, ...(review.comments?.nodes ?? []).map((comment) => comment?.body)].filter(Boolean)
    : [];
  return `- ${date}${state}, by ${reviewerOf(review)}${said.length ? `: ${said.join(' | ')}` : ''}`;
};

const unreadNote = (unread: number): string =>
  unread ? ` (only the first ${GITHUB_REVIEWS_PER_PULL} reviews were read; ${unread} later ones were not)` : '';

const reviewsLines = ({ reviews, unread }: GithubPullReviews, budget: number): string => {
  if (!reviews.length) return `Reviews by other people: none${unreadNote(unread)}\n`;
  const lines: string[] = [];
  let length = 0;
  for (const review of reviews) {
    const full = reviewLine(review, true);
    const line = length + full.length > budget ? reviewLine(review, false) : full;
    if (length + line.length > budget) break;
    lines.push(line);
    length += line.length + 1;
  }
  const rest = reviews.length - lines.length;
  if (rest) lines.push(`- ${rest} later reviews not listed here`);
  return `Reviews by other people, oldest first${unreadNote(unread)}:\n${lines.join('\n')}\n`;
};

const commenterOf = (comment: GithubPullComment): string => {
  if (comment.byAuthor) return 'them, the author';
  const login = comment.author?.login ?? 'a deleted account';
  return comment.authorAssociation ? `${login} (${comment.authorAssociation})` : login;
};

const commentLine = (comment: GithubPullComment): string => {
  const date = comment.createdAt ? `${isoDate(new Date(comment.createdAt))} ` : '';
  return `- ${date}by ${commenterOf(comment)}: ${comment.body}`;
};

const commentsLines = ({ comments, earlierComments }: GithubPullReviews): string => {
  const earlier = earlierComments ? ` (only the latest are read; ${earlierComments} earlier ones were not)` : '';
  if (!comments.length) return `Comments by people in its conversation: none${earlier}\n`;
  const lines = comments.map(commentLine).join('\n');
  return `Latest comments by people in its conversation, oldest first${earlier}:\n${lines}\n`;
};

const discussionLines = (discussion: GithubPullReviews): string => {
  const comments = commentsLines(discussion);
  return `${comments}${reviewsLines(discussion, GITHUB_PULL_DISCUSSION_TEXT_MAX - comments.length)}`;
};

const descriptionOf = (found: GithubFound): string => normalizeBody(found.item.body ?? '') || '(no description)';

export const githubItemToEvidence = (found: GithubFound, reviews?: GithubPullReviews): EvidenceItem => ({
  id: `${found.involvement}-${found.item.pull_request ? 'pr-' : ''}${found.item.id}`,
  provider: 'github',
  kind: 'issue',
  direction: found.involvement === 'own' ? 'authored' : 'received',
  title: `${found.item.pull_request ? 'PR' : 'Issue'} ${githubRepoName(found.item.repository_url)}#${found.item.number}: ${found.item.title}`,
  body: `${roleLine(found)}${associationLine(found)}${statusLine(found, reviews)}${reviews ? `Description:\n${descriptionOf(found)}\n${discussionLines(reviews)}` : descriptionOf(found)}`,
  participants: [githubRepoName(found.item.repository_url)],
  at: found.item.created_at,
  url: found.item.html_url,
});

// The repositories with the most activity, which are the ones worth summarising.
export const githubBusiestRepositories = (found: GithubFound[]): Array<[string, GithubFound[]]> => {
  const byRepo = new Map<string, GithubFound[]>();
  for (const entry of found) {
    const name = githubRepoName(entry.item.repository_url);
    byRepo.set(name, [...(byRepo.get(name) ?? []), entry]);
  }

  return [...byRepo.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, GITHUB_MAX_REPOSITORIES);
};

export interface GithubRepositoryRecord {
  fullName: string;
  activity: GithubFound[];
  repository: GithubRepository | GithubOwnedRepository | null;
  owned: boolean;
  collaborator: boolean;
  commits: GithubCommit[];
  commitsCapped: boolean;
  reviews: Map<string, GithubPullReviews>;
}

const commitDate = (commit: GithubCommit): string => commit.commit.author?.date ?? '';

const monthNumber = (day: string): number => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7));

const isSteady = (days: string[]): boolean => {
  const months = new Set(days.map(monthNumber)).size;
  const spanned = monthNumber(days[days.length - 1]) - monthNumber(days[0]) + 1;
  return days.length >= DATE_SPAN_MIN_DAYS && months >= DATE_SPAN_MIN_MONTHS && months / spanned >= DATE_SPAN_MIN_SHARE;
};

const middleDay = (days: string[]): string => {
  const middle = (Date.parse(days[0]) + Date.parse(days[days.length - 1])) / 2;
  const distance = (day: string): number => Math.abs(Date.parse(day) - middle);
  return days.slice(1, -1).reduce((best, day) => (distance(day) < distance(best) ? day : best));
};

const shownDates = (days: string[]): string => {
  const [first] = days;
  const last = days[days.length - 1];
  if (days.length === 1) return first.slice(0, 7);
  if (isSteady(days)) return `${first.slice(0, 7)} to ${last.slice(0, 7)}`;
  return days.length > 3 ? [first, middleDay(days), last].join(', ') : days.join(', ');
};

const datesLine = (label: string, dates: string[]): string => {
  const days = [...new Set(dates.filter(Boolean).map((date) => isoDate(new Date(date))))].sort();
  return days.length ? `${label} ${shownDates(days)}` : '';
};

const repositoryDatesLines = (activity: GithubFound[], commits: GithubCommit[], createdAt?: string): string[] => {
  const datesOf = (own: boolean): string[] =>
    activity.filter((entry) => (entry.involvement === 'own') === own).map((entry) => entry.item.created_at);
  const commitDates = commits.map(commitDate).filter((date) => !createdAt || Date.parse(date) >= Date.parse(createdAt));
  return [
    datesLine(GITHUB_WORK_DATES_LABEL, [...datesOf(true), ...commitDates]),
    datesLine(GITHUB_REVIEW_DATES_LABEL, datesOf(false)),
  ];
};

const commitLines = (commits: GithubCommit[], capped: boolean): string[] => {
  if (commits.length === 0) return [];
  const dates = commits.map(commitDate).filter(Boolean).sort();
  const count = capped ? `at least ${commits.length}` : `${commits.length}`;
  const sample = spreadOverTime(commits, commitDate, GITHUB_PROJECT_SAMPLE_COMMITS);
  const messages = sample.map(
    (commit) =>
      `- ${commitDate(commit) && isoDate(new Date(commitDate(commit)))} ${normalizeBody(commit.commit.message.split('\n')[0] ?? '', GITHUB_COMMIT_MESSAGE_MAX)}`,
  );
  const heading =
    sample.length < commits.length
      ? `${sample.length} of their commit messages, spread evenly over the period, oldest first:`
      : 'Their commit messages, oldest first:';
  return [
    `Their commits to its default branch, merge commits left out: ${count}`,
    ...(dates.length > 0
      ? [`Committing: ${isoDate(new Date(dates[0]))} → ${isoDate(new Date(dates[dates.length - 1]))}`]
      : []),
    `${heading}\n${messages.join('\n')}`,
  ];
};

const listedLines = (repository: GithubRepository | GithubOwnedRepository | null, owned: boolean): string[] => {
  const relation = owned ? 'They own this repository' : 'They were added to this repository as a collaborator';
  if (!repository || !('full_name' in repository)) return [relation];
  return [
    relation,
    owned ? '' : `Owner: ${repository.owner.login}`,
    repository.private ? 'Private repository' : 'Public repository',
    repository.stargazers_count ? `Stars: ${repository.stargazers_count}` : '',
    repository.created_at ? `Created: ${isoDate(new Date(repository.created_at))}` : '',
    repository.pushed_at ? `Last pushed: ${isoDate(new Date(repository.pushed_at))}` : '',
  ].filter(Boolean);
};

const reviewCountLine = (own: GithubSearchItem[], reviews: Map<string, GithubPullReviews>): string => {
  const pulls = own.filter((item) => item.pull_request);
  const found = pulls
    .map((item) => reviews.get(githubPullKey(githubRepoName(item.repository_url), item.number)))
    .filter((entry): entry is GithubPullReviews => Boolean(entry));
  if (!found.length) return '';
  const read = found.map((entry) => entry.reviews);
  const capped = found.filter((entry) => entry.unread > 0).length;
  const byPeople = read
    .map((list) => list.filter((review) => !isAutomatedReview(review)))
    .filter((list) => list.length > 0);
  const firstWas = (state: string): number => byPeople.filter((list) => list[0].state === state).length;
  const sentBack = byPeople.filter((list) => list.some((review) => review.state === 'CHANGES_REQUESTED')).length;
  const automated = read.filter((list) => list.some(isAutomatedReview)).length;
  return [
    `Reviews of their pull requests by other people, read for ${read.length} of their ${pulls.length} pull requests here: ${byPeople.length} were reviewed by a person and ${read.length - byPeople.length} were not`,
    `of the ${byPeople.length} reviewed by a person, the first review approved ${firstWas('APPROVED')}, asked for changes on ${firstWas('CHANGES_REQUESTED')}, only commented on ${firstWas('COMMENTED')} and was later dismissed on ${firstWas('DISMISSED')}, and a person asked for changes at some point on ${sentBack}`,
    `${automated} also had automated (bot) reviews`,
    capped
      ? `${capped} had more than ${GITHUB_REVIEWS_PER_PULL} reviews and are counted from their first ${GITHUB_REVIEWS_PER_PULL} only`
      : '',
  ]
    .filter(Boolean)
    .join('; ');
};

const ownCountsLine = (own: GithubSearchItem[]): string => {
  const pulls = own.filter((item) => item.pull_request);
  const merged = pulls.filter((item) => item.pull_request?.merged_at).length;
  const closed = pulls.filter((item) => !item.pull_request?.merged_at && item.state === 'closed').length;
  const issues = own.length - pulls.length;
  return `Their pull requests: ${pulls.length} opened (${merged} merged, ${closed} closed without merging, ${pulls.length - merged - closed} open)${issues ? `; their issues: ${issues} opened` : ''}`;
};

const activityLines = (activity: GithubFound[], reviews: Map<string, GithubPullReviews>): string[] => {
  if (activity.length === 0) return [];
  const own = activity.filter((entry) => entry.involvement === 'own').map((entry) => entry.item);
  const reviewed = activity.filter((entry) => entry.involvement === 'review').length;
  const commented = activity.filter((entry) => entry.involvement === 'comment').length;
  const dates = activity.map((entry) => entry.item.created_at).sort();
  const sample = spreadOverTime(own, (item) => item.created_at, GITHUB_REPO_SAMPLE_TITLES);
  const titles = sample.map((item) => {
    const state = itemState(item, reviews.get(githubPullKey(githubRepoName(item.repository_url), item.number)));
    return `- #${item.number} ${isoDate(new Date(item.created_at))} ${item.title}${state ? ` (${state})` : ''}`;
  });
  const titlesHeading =
    sample.length < own.length
      ? `${sample.length} of the ${own.length} pull requests and issues they opened, spread evenly over the period, oldest first:`
      : 'Pull requests and issues they opened, oldest first:';
  const associations = [...new Set(own.map((item) => item.author_association).filter(Boolean))];

  return [
    `${ownCountsLine(own)}; pull requests and issues by other people: ${reviewed} reviewed, ${commented} commented on`,
    reviewCountLine(own, reviews),
    associations.length > 0 ? `Their association with it, as GitHub records it: ${associations.join(', ')}` : '',
    `Active on it: ${isoDate(new Date(dates[0]))} → ${isoDate(new Date(dates[dates.length - 1]))}`,
    titles.length > 0 ? `${titlesHeading}\n${titles.join('\n')}` : '',
  ].filter(Boolean);
};

const describeRepository = ({
  fullName,
  activity,
  repository,
  owned,
  collaborator,
  commits,
  commitsCapped,
  reviews,
}: GithubRepositoryRecord): string =>
  [
    `GithubRepository: ${fullName}`,
    repository?.description ? `About: ${repository.description}` : '',
    repository?.language ? `Primary language: ${repository.language}` : '',
    repository?.topics?.length ? `Topics: ${repository.topics.join(', ')}` : '',
    ...(owned || collaborator ? listedLines(repository, owned) : []),
    ...repositoryDatesLines(
      activity,
      commits,
      repository && 'created_at' in repository ? repository.created_at : undefined,
    ),
    ...activityLines(activity, reviews),
    ...commitLines(commits, commitsCapped),
  ]
    .filter(Boolean)
    .join('\n');

const latestDate = ({ activity, repository, owned, commits }: GithubRepositoryRecord): string | undefined =>
  [
    ...activity.map((entry) => entry.item.created_at),
    ...commits.map(commitDate),
    ...(owned && repository && 'pushed_at' in repository && repository.pushed_at ? [repository.pushed_at] : []),
  ]
    .filter(Boolean)
    .sort()
    .pop();

export const githubRepositoryToEvidence = (record: GithubRepositoryRecord): EvidenceItem => ({
  id: `repo-${record.fullName}`,
  provider: 'github',
  kind: 'repository',
  direction: 'authored',
  title: `GithubRepository ${record.fullName}`,
  body: describeRepository(record),
  participants: [record.fullName],
  at: latestDate(record) ?? new Date().toISOString(),
  url: record.repository?.html_url ?? null,
});

export const githubAccountToEvidence = (found: GithubFound[], login: string): EvidenceItem => {
  const own = found.filter((entry) => entry.involvement === 'own').map((entry) => entry.item);
  const repositories = new Set(
    own.filter((item) => item.pull_request).map((item) => githubRepoName(item.repository_url)),
  ).size;
  return {
    id: `account-${login}`,
    provider: 'github',
    kind: 'repository',
    direction: 'authored',
    title: `GithubAccount ${login}`,
    body: `GithubAccount: ${login}\nTotals for the whole account, over the ${repositories} repositories they opened pull requests in:\n${ownCountsLine(own)}\n${datesLine(
      GITHUB_WORK_DATES_LABEL,
      own.map((item) => item.created_at),
    )}`,
    participants: [login],
    at:
      own
        .map((item) => item.created_at)
        .sort()
        .pop() ?? new Date().toISOString(),
    url: null,
  };
};
