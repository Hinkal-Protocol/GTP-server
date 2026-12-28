export enum BlogKind {
  CustomerStories = 'Customer stories',
  Explainers = 'Explainers',
  Guides = 'Guides',
}

export enum BlogLogo {
  FleetMule = 'fleetmule',
  Take2 = 'take2',
  Alma = 'alma',
  Draper = 'draper',
  Salt = 'salt',
  Ngc = 'ngc',
  Gtp = 'gtp',
}

export enum BlogBlockKind {
  Lead = 'lead',
  Text = 'text',
  Heading = 'heading',
  Bullets = 'bullets',
  Steps = 'steps',
  Quote = 'quote',
  Ask = 'ask',
  Example = 'example',
  Split = 'split',
  Compare = 'compare',
  Columns = 'columns',
  Waffle = 'waffle',
}

export interface BlogBar {
  label: string;
  value: string;
  share: number;
}

export interface BlogCompareBar extends BlogBar {
  gtp: boolean;
  inside: boolean;
}

export interface BlogSplitGroup {
  label: string;
  total: string;
  gtp: boolean;
  rows: BlogBar[];
}

export type BlogWaffleTone = 'on' | 'mid' | 'off';

export interface BlogWaffleItem {
  label: string;
  count: number;
  tone: BlogWaffleTone;
}

export interface BlogAskRow {
  finding: string;
  source: string;
}

interface BlogFigure {
  big: string;
  title: string;
  note: string;
}

export type BlogBlock =
  | { kind: BlogBlockKind.Lead; strong: string; text: string }
  | { kind: BlogBlockKind.Text; text: string }
  | { kind: BlogBlockKind.Heading; text: string }
  | { kind: BlogBlockKind.Bullets; items: string[] }
  | { kind: BlogBlockKind.Steps; items: string[] }
  | { kind: BlogBlockKind.Quote; text: string; by: string; logo: boolean }
  | { kind: BlogBlockKind.Ask; question: string; answer: string; rows: BlogAskRow[]; checked: string }
  | { kind: BlogBlockKind.Example; weak: string; strong: string }
  | { kind: BlogBlockKind.Split; title: string; note: string; groups: BlogSplitGroup[] }
  | (BlogFigure & { kind: BlogBlockKind.Compare; grid: number; rows: BlogCompareBar[]; ticks: string[] })
  | (BlogFigure & { kind: BlogBlockKind.Columns; bars: BlogBar[] })
  | (BlogFigure & { kind: BlogBlockKind.Waffle; legend: BlogWaffleItem[] });

export interface BlogFaqItem {
  q: string;
  a: string;
}

export interface BlogSection {
  title: string;
  summary?: string[];
  faq?: BlogFaqItem[];
  blocks?: BlogBlock[];
}

export interface BlogImage {
  image: string;
  alt: string;
}

export interface BlogPhoto extends BlogImage {
  caption: string;
  after: number;
}

export interface BlogResult {
  value: string;
  text: string;
}

export interface BlogPostSummary {
  slug: string;
  title: string;
  summary: string;
  kind: BlogKind;
  publishedAt: string;
  updatedAt: string;
  cover: BlogImage;
  logo: BlogLogo | null;
}

export interface BlogPostContent {
  crumb: string;
  dek: string;
  team: string | null;
  result: BlogResult | null;
  photo: BlogPhoto | null;
  sections: BlogSection[];
}

export interface BlogPost extends BlogPostSummary, BlogPostContent {
  more: BlogPostSummary[];
}

export interface BlogTextPart {
  text: string;
  to?: string;
  href?: string;
}

export interface BlogPostInput extends Omit<BlogPostSummary, 'publishedAt' | 'updatedAt'>, BlogPostContent {
  publishedAt: string;
  published: boolean;
}

export interface BlogPostAdmin extends BlogPostInput {
  id: string;
  updatedAt: string;
}

export interface BlogPreviewLink {
  url: string;
  expiresAt: string;
}
