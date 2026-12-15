export type GithubInvolvement = 'own' | 'review' | 'comment';

export type GithubAffiliation = 'owner' | 'collaborator';

export interface GithubSearchItem {
  id: number;
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  created_at: string;
  repository_url: string;
  pull_request?: { url?: string; merged_at?: string | null };
  author_association?: string;
  state?: string;
  state_reason?: string | null;
  closed_at?: string | null;
  draft?: boolean;
}

export interface GithubRepository {
  description: string | null;
  language: string | null;
  topics?: string[];
  html_url: string;
}

export interface GithubOwnedRepository extends GithubRepository {
  full_name: string;
  owner: { login: string };
  fork: boolean;
  private?: boolean;
  stargazers_count?: number;
  size?: number;
  created_at?: string;
  pushed_at?: string | null;
}

export interface GithubCommit {
  sha: string;
  html_url: string;
  author: { login: string } | null;
  commit: { message: string; author: { date: string } | null };
  parents?: Array<{ sha: string }>;
}

export interface GithubFound {
  item: GithubSearchItem;
  involvement: GithubInvolvement;
}

export interface GithubReview {
  id?: string;
  state: string;
  submittedAt: string | null;
  isCopilotCodeReview?: boolean;
  authorAssociation?: string;
  author: { __typename?: string; login: string } | null;
  body?: string | null;
  comments?: { nodes?: Array<{ body: string | null } | null> };
}

export interface GithubPullComment {
  createdAt: string | null;
  authorAssociation?: string;
  author: { __typename?: string; login: string } | null;
  body: string | null;
  byAuthor?: boolean;
}

export interface GithubPullActor {
  login: string | null;
  byAuthor: boolean;
}

export interface GithubPullReviews {
  reviews: GithubReview[];
  unread: number;
  comments: GithubPullComment[];
  earlierComments: number;
  mergedBy?: GithubPullActor;
  closedBy?: GithubPullActor;
}

export interface GithubReviewedPull {
  databaseId?: number;
  number?: number;
  title?: string;
  body?: string | null;
  url?: string;
  createdAt?: string;
  state?: string;
  mergedAt?: string | null;
  closedAt?: string | null;
  isDraft?: boolean;
  authorAssociation?: string;
  author?: { login: string } | null;
  repository?: { nameWithOwner: string } | null;
  reviews?: { totalCount?: number; nodes?: Array<GithubReview | null> };
  reviewTexts?: { nodes?: Array<Pick<GithubReview, 'id' | 'body' | 'comments'> | null> };
  comments?: { totalCount?: number; nodes?: Array<GithubPullComment | null> };
  mergedBy?: { login: string } | null;
  closedBy?: { nodes?: Array<{ actor?: { login: string } | null } | null> };
}

export interface GithubReviewsPage {
  data?: {
    search?: {
      pageInfo?: { hasNextPage?: boolean; endCursor?: string | null };
      nodes?: Array<GithubReviewedPull | null>;
    } | null;
  } | null;
}

export interface GithubUser {
  login?: string;
  avatar_url?: string;
  created_at?: string;
}
