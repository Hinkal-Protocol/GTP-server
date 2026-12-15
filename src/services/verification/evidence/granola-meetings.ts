import { EVIDENCE_MAX_TEXT, GRANOLA_OVERVIEW_LIMIT, type GranolaMeeting } from '@gtp/shared';

const text = (value: unknown): string => (typeof value === 'string' ? value.slice(0, EVIDENCE_MAX_TEXT) : '');

export const granolaMeetingsFrom = (input: unknown): GranolaMeeting[] =>
  Array.isArray(input)
    ? (input as Partial<GranolaMeeting>[])
        .filter((meeting) => meeting && typeof meeting === 'object' && typeof meeting.id === 'string')
        .slice(0, GRANOLA_OVERVIEW_LIMIT)
        .map((meeting) => ({
          id: text(meeting.id),
          title: text(meeting.title),
          date: text(meeting.date),
          people: text(meeting.people),
          summary: text(meeting.summary),
        }))
    : [];
