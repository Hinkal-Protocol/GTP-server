import {
  BLOG_IMAGE_ID_PATTERN,
  BLOG_SLUG_PATTERN,
  type BlogBlock,
  BlogBlockKind,
  type BlogImage,
  BlogKind,
  BlogLogo,
  type BlogPhoto,
  type BlogPostInput,
  type BlogResult,
  type BlogSection,
  type BlogWaffleTone,
} from '@gtp/shared';
import { BLOG_LIMITS } from '@/constants';
import { BlogInputError } from '@/errors';

type Fields = Record<string, unknown>;

const WAFFLE_TONES: readonly BlogWaffleTone[] = ['on', 'mid', 'off'];

const record = (value: unknown, field: string): Fields => {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new BlogInputError(`${field} is missing`);
  return value as Fields;
};

const text = (value: unknown, field: string, max: number = BLOG_LIMITS.line, optional = false): string => {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed && !optional) throw new BlogInputError(`${field} is empty`);
  if (trimmed.length > max) throw new BlogInputError(`${field} is longer than ${max} characters`);
  return trimmed;
};

const optionalText = (value: unknown, field: string): string | null =>
  text(value, field, BLOG_LIMITS.line, true) || null;

const list = <T>(value: unknown, field: string, max: number, read: (item: unknown, at: string) => T): T[] => {
  if (!Array.isArray(value) || value.length === 0) throw new BlogInputError(`${field} needs at least one item`);
  if (value.length > max) throw new BlogInputError(`${field} has more than ${max} items`);
  return value.map((item, index) => read(item, `${field} ${index + 1}`));
};

const share = (value: unknown, field: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1)
    throw new BlogInputError(`${field} share must be between 0 and 1`);
  return value;
};

const whole = (value: unknown, field: string, max: number): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max)
    throw new BlogInputError(`${field} must be a whole number from 1 to ${max}`);
  return value;
};

const imageId = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !BLOG_IMAGE_ID_PATTERN.test(value)) throw new BlogInputError(`${field} is missing`);
  return value;
};

const image = (value: unknown, field: string): BlogImage => {
  const fields = record(value, field);
  return { image: imageId(fields.image, `${field} image`), alt: text(fields.alt, `${field} alt text`) };
};

const lines = (value: unknown, field: string): string[] =>
  list(value, field, BLOG_LIMITS.items, (item, at) => text(item, at, BLOG_LIMITS.text));

const bar = (value: unknown, field: string) => {
  const fields = record(value, field);
  return {
    label: text(fields.label, `${field} label`),
    value: text(fields.value, `${field} value`),
    share: share(fields.share, field),
  };
};

const figure = (fields: Fields, field: string) => ({
  big: text(fields.big, `${field} headline`),
  title: text(fields.title, `${field} title`),
  note: text(fields.note, `${field} note`),
});

const axisLabels = (value: unknown, field: string, grid: number): string[] => {
  const labels = list(value, field, BLOG_LIMITS.grid + 1, (label, at) => text(label, at));
  if (labels.length !== grid + 1)
    throw new BlogInputError(`${field} needs ${grid + 1} labels, one more than the grid columns`);
  return labels;
};

const compare = (fields: Fields, field: string): BlogBlock => {
  const grid = whole(fields.grid, `${field} grid`, BLOG_LIMITS.grid);
  return {
    kind: BlogBlockKind.Compare,
    ...figure(fields, field),
    grid,
    rows: list(fields.rows, `${field} bars`, BLOG_LIMITS.items, (row, at) => ({
      ...bar(row, at),
      gtp: record(row, at).gtp === true,
      inside: record(row, at).inside === true,
    })),
    ticks: axisLabels(fields.ticks, `${field} axis labels`, grid),
  };
};

const block = (value: unknown, field: string): BlogBlock => {
  const fields = record(value, field);
  switch (fields.kind) {
    case BlogBlockKind.Lead:
      return {
        kind: BlogBlockKind.Lead,
        strong: text(fields.strong, `${field} bold opening`, BLOG_LIMITS.text),
        text: text(fields.text, `${field} text`, BLOG_LIMITS.text, true),
      };
    case BlogBlockKind.Text:
    case BlogBlockKind.Heading:
      return { kind: fields.kind, text: text(fields.text, `${field} text`, BLOG_LIMITS.text) };
    case BlogBlockKind.Bullets:
    case BlogBlockKind.Steps:
      return { kind: fields.kind, items: lines(fields.items, `${field} items`) };
    case BlogBlockKind.Quote:
      return {
        kind: BlogBlockKind.Quote,
        text: text(fields.text, `${field} quote`, BLOG_LIMITS.text),
        by: text(fields.by, `${field} speaker`),
        logo: fields.logo === true,
      };
    case BlogBlockKind.Ask:
      return {
        kind: BlogBlockKind.Ask,
        question: text(fields.question, `${field} question`, BLOG_LIMITS.text),
        answer: text(fields.answer, `${field} answer`, BLOG_LIMITS.text),
        rows: list(fields.rows, `${field} findings`, BLOG_LIMITS.items, (row, at) => {
          const item = record(row, at);
          return { finding: text(item.finding, `${at} finding`), source: text(item.source, `${at} source`) };
        }),
        checked: text(fields.checked, `${field} footnote`),
      };
    case BlogBlockKind.Example:
      return {
        kind: BlogBlockKind.Example,
        weak: text(fields.weak, `${field} weaker question`),
        strong: text(fields.strong, `${field} better question`),
      };
    case BlogBlockKind.Split:
      return {
        kind: BlogBlockKind.Split,
        title: text(fields.title, `${field} title`),
        note: text(fields.note, `${field} note`),
        groups: list(fields.groups, `${field} groups`, BLOG_LIMITS.items, (group, at) => {
          const item = record(group, at);
          return {
            label: text(item.label, `${at} label`),
            total: text(item.total, `${at} total`),
            gtp: item.gtp === true,
            rows: list(item.rows, `${at} rows`, BLOG_LIMITS.items, bar),
          };
        }),
      };
    case BlogBlockKind.Compare:
      return compare(fields, field);
    case BlogBlockKind.Columns:
      return {
        kind: BlogBlockKind.Columns,
        ...figure(fields, field),
        bars: list(fields.bars, `${field} columns`, BLOG_LIMITS.items, bar),
      };
    case BlogBlockKind.Waffle:
      return {
        kind: BlogBlockKind.Waffle,
        ...figure(fields, field),
        legend: list(fields.legend, `${field} groups`, BLOG_LIMITS.items, (entry, at) => {
          const item = record(entry, at);
          if (!WAFFLE_TONES.includes(item.tone as BlogWaffleTone)) throw new BlogInputError(`${at} shade is missing`);
          return {
            label: text(item.label, `${at} label`),
            count: whole(item.count, `${at} count`, BLOG_LIMITS.waffle),
            tone: item.tone as BlogWaffleTone,
          };
        }),
      };
    default:
      throw new BlogInputError(`${field} has an unknown type`);
  }
};

const section = (value: unknown, field: string): BlogSection => {
  const fields = record(value, field);
  const title = text(fields.title, `${field} title`);
  if (fields.summary !== undefined) return { title, summary: lines(fields.summary, `${field} points`) };
  if (fields.faq !== undefined)
    return {
      title,
      faq: list(fields.faq, `${field} questions`, BLOG_LIMITS.items, (entry, at) => {
        const item = record(entry, at);
        return { q: text(item.q, `${at} question`), a: text(item.a, `${at} answer`, BLOG_LIMITS.text) };
      }),
    };
  return { title, blocks: list(fields.blocks, `${field} blocks`, BLOG_LIMITS.blocks, block) };
};

const result = (value: unknown): BlogResult | null => {
  if (value === null || value === undefined) return null;
  const fields = record(value, 'Result');
  return { value: text(fields.value, 'Result figure'), text: text(fields.text, 'Result text') };
};

const photo = (value: unknown, sections: number): BlogPhoto | null => {
  if (value === null || value === undefined) return null;
  const fields = record(value, 'Photo');
  return {
    ...image(fields, 'Photo'),
    caption: text(fields.caption, 'Photo caption', BLOG_LIMITS.line, true),
    after: whole(fields.after, 'Photo position', sections),
  };
};

const oneOf = <T extends string>(value: unknown, options: Record<string, T>, field: string): T => {
  const found = Object.values(options).find((option) => option === value);
  if (!found) throw new BlogInputError(`${field} is missing`);
  return found;
};

const slugOf = (value: unknown): string => {
  const slug = text(value, 'Slug');
  if (!BLOG_SLUG_PATTERN.test(slug)) throw new BlogInputError('Slug may only use lowercase letters, digits and dashes');
  return slug;
};

const publishDate = (value: unknown): string => {
  const date = typeof value === 'string' ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) throw new BlogInputError('Date is missing');
  return date.toISOString();
};

export const readBlogPostInput = (body: unknown): BlogPostInput => {
  const fields = record(body, 'Post');
  const post = {
    title: text(fields.title, 'Title'),
    slug: slugOf(fields.slug),
    crumb: text(fields.crumb, 'Short name'),
    kind: oneOf(fields.kind, BlogKind, 'Type'),
    publishedAt: publishDate(fields.publishedAt),
    published: fields.published === true,
    summary: text(fields.summary, 'Summary', BLOG_LIMITS.text),
    dek: text(fields.dek, 'Intro', BLOG_LIMITS.text),
    cover: image(fields.cover, 'Cover'),
    logo: fields.logo === null || fields.logo === undefined ? null : oneOf(fields.logo, BlogLogo, 'Logo'),
    team: optionalText(fields.team, 'Team'),
    result: result(fields.result),
    sections: list(fields.sections, 'Section', BLOG_LIMITS.sections, section),
  };

  return { ...post, photo: photo(fields.photo, post.sections.length) };
};
