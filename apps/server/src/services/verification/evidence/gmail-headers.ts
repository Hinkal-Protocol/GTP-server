import { EVIDENCE_MAX_TEXT, type GmailHeader } from '@gtp/shared';

const GMAIL_HEADER_LIMIT = 1_000;

const text = (value: unknown): string => (typeof value === 'string' ? value.slice(0, EVIDENCE_MAX_TEXT) : '');

// The message headers the browser sends so the server can choose which messages are worth opening.
export const gmailHeadersFrom = (input: unknown): GmailHeader[] =>
  Array.isArray(input)
    ? (input as Partial<GmailHeader>[])
        .filter((header) => header && typeof header === 'object' && typeof header.id === 'string')
        .slice(0, GMAIL_HEADER_LIMIT)
        .map((header) => ({
          id: text(header.id),
          from: text(header.from),
          to: text(header.to),
          subject: text(header.subject),
          date: text(header.date),
          snippet: text(header.snippet),
        }))
    : [];
