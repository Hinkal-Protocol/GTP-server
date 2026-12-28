import {
  GRANOLA_AUDIO_LABEL,
  GRANOLA_MEETING_ID,
  GRANOLA_MEETING_SUMMARY_MAX,
  GRANOLA_OTHERS_LABEL,
  GRANOLA_RECORDER_LABEL,
  GRANOLA_SPEAKER_LINE,
  GRANOLA_TRANSCRIPT_TITLE,
} from '../constants';
import { splitText } from './text';
import type {
  EvidenceItem,
  GranolaListPage,
  GranolaMeeting,
  GranolaMeetingNote,
  GranolaParticipant,
  GranolaTool,
  GranolaToolResult,
  GranolaTranscript,
} from '../types';

interface RpcMessage {
  id?: unknown;
  result?: { content?: Array<{ type?: string; text?: string }>; isError?: boolean };
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
const MEETING_BLOCK = /<meeting\s([^>]*)>([\s\S]*?)<\/meeting>/g;
const MEETING_OPENING = /<meeting\s/g;
const SECTION = /<(\w+)>([\s\S]*?)<\/\1>/g;
const SKIPPED_SECTIONS = ['known_participants', 'folders'];

const decode = (text: string): string => text.replace(/&(amp|lt|gt|quot|apos);/g, (entity) => ENTITIES[entity]);

const lower = (email: string): string => email.trim().toLowerCase();

const attributesOf = (source: string): Record<string, string> =>
  Object.fromEntries([...source.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, decode(value)]));

const isoOf = (value: string | undefined): string | null => {
  const time = value ? Date.parse(value) : NaN;
  return Number.isNaN(time) ? null : new Date(time).toISOString();
};

const messagesOf = (body: string): unknown[] => {
  const lines = body
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim());
  return (lines.length ? lines : [body]).flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
};

export const granolaToolCall = (name: GranolaTool, args: Record<string, unknown>): string =>
  JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });

export const granolaToolResult = (body: string): GranolaToolResult | null => {
  const message = messagesOf(body).find(
    (candidate): candidate is RpcMessage =>
      typeof candidate === 'object' && candidate !== null && (candidate as RpcMessage).id === 1,
  );
  if (!message?.result) return null;

  const text = (message.result.content ?? [])
    .filter((part) => part.type === 'text')
    .map((part) => part.text ?? '')
    .join('\n');
  return { text, isError: message.result.isError === true };
};

const participantOf = (entry: string): GranolaParticipant | null => {
  const email = entry.match(/\(([^()\s]+@[^()\s]+)\)\s*$/)?.[1];
  if (!email) return null;
  return {
    name: (entry.split(/\s\(|\sfrom\s/)[0].split(',').pop() ?? '').trim(),
    email: lower(email),
    creator: entry.includes('(note creator)'),
  };
};

const noteOf = ([, attributes, inner]: RegExpMatchArray): GranolaMeetingNote | null => {
  const attrs = attributesOf(attributes);
  const at = isoOf(attrs.meeting_at) ?? isoOf(attrs.created_at);
  if (!attrs.id || !at) return null;

  const people = inner.match(/<known_participants[^>]*>([\s\S]*?)<\/known_participants>/)?.[1] ?? '';
  return {
    id: attrs.id.toLowerCase(),
    title: attrs.title || 'Untitled meeting',
    at,
    url: attrs.url || null,
    organizer: attrs.organizer ? lower(attrs.organizer) : null,
    // Granola lists participants on one line, "Name from Org (email), Name (email)".
    participants: people
      .split(/\n|(?<=\)),\s*/)
      .map(participantOf)
      .filter((participant): participant is GranolaParticipant => participant !== null),
    sections: [...inner.matchAll(SECTION)]
      .filter(([, name]) => !SKIPPED_SECTIONS.includes(name))
      .map(([, name, text]) => ({ name, text: decode(text).trim() }))
      .filter((section) => section.text),
  };
};

export const granolaConnectedEmail = (text: string): string | null => {
  const email = text.match(/<connected_user_email>([^<]*)<\/connected_user_email>/)?.[1];
  return email ? lower(email) : null;
};

export const parseGranolaMeetings = (text: string, requestedIds: string[]): GranolaMeetingNote[] | null => {
  const declared = text.match(/<meetings_data\s[^>]*\bcount="(\d+)"/)?.[1];
  const openings = text.match(MEETING_OPENING)?.length ?? 0;
  if (declared === undefined) return openings === 0 ? [] : null;

  const blocks = [...text.matchAll(MEETING_BLOCK)];
  if (blocks.length !== Number(declared) || openings !== blocks.length) return null;

  const notes = blocks.map(noteOf);
  const requested = new Set(requestedIds.map((id) => id.toLowerCase()));
  const ids = notes.map((note) => note?.id ?? '');
  if (ids.some((id) => !requested.has(id)) || new Set(ids).size !== ids.length) return null;
  return notes as GranolaMeetingNote[];
};

// Granola writes "Microphone: text" and "System audio (Name): text"; this gives each text a speaker line above it.
const withSpeakerLines = (transcript: string): string =>
  transcript.replace(GRANOLA_AUDIO_LABEL, (_label, source: string, name?: string) => {
    if (name) return `${GRANOLA_SPEAKER_LINE.test(`${name}:`) ? `${name}:` : GRANOLA_OTHERS_LABEL}\n`;
    return `${source === 'Microphone' ? GRANOLA_RECORDER_LABEL : GRANOLA_OTHERS_LABEL}\n`;
  });

export const granolaTranscriptOf = (text: string, meetingId: string): string | null => {
  try {
    const transcript = JSON.parse(text) as GranolaTranscript;
    const matches = transcript.id?.toLowerCase() === meetingId.toLowerCase();
    return matches && typeof transcript.transcript === 'string' ? withSpeakerLines(transcript.transcript) : null;
  } catch {
    return null;
  }
};

// Only ids the server accepts in a proven call are kept; one it refuses would fail the whole check.
export const parseGranolaList = (text: string): GranolaListPage => {
  const meetings = [...text.matchAll(/<meeting\s([^>]*)>/g)].flatMap(([, attributes]) => {
    const attrs = attributesOf(attributes);
    const at = isoOf(attrs.meeting_at) ?? isoOf(attrs.created_at);
    return attrs.id && GRANOLA_MEETING_ID.test(attrs.id) && at ? [{ id: attrs.id.toLowerCase(), at }] : [];
  });
  const pagination = attributesOf(text.match(/<pagination\s([^>]*)>/)?.[1] ?? '');
  return { meetings, nextCursor: pagination.has_more === 'true' ? (pagination.next_cursor ?? '') : '' };
};

const notesOf = (note: GranolaMeetingNote): string =>
  note.sections
    .map(({ name, text }) => (name === 'summary' ? text : `${name.replace(/_/g, ' ')}:\n${text}`))
    .join('\n');

const withSpeakers = (pieces: string[]): string[] => {
  let speaker = '';
  return pieces.map((piece) => {
    const lines = piece.split('\n');
    const labelled = speaker && !GRANOLA_SPEAKER_LINE.test(lines[0]) ? `${speaker}\n${piece}` : piece;
    speaker = lines.findLast((line) => GRANOLA_SPEAKER_LINE.test(line)) ?? speaker;
    return labelled;
  });
};

export const granolaMeeting = (note: GranolaMeetingNote): GranolaMeeting => ({
  id: note.id,
  title: note.title,
  date: note.at,
  people: note.participants.map((participant) => participant.email).join(', '),
  summary: notesOf(note).slice(0, GRANOLA_MEETING_SUMMARY_MAX),
});

export const granolaNoteToEvidence = (
  note: GranolaMeetingNote,
  accountEmail: string,
  transcript = '',
): EvidenceItem[] => {
  const account = lower(accountEmail);
  const creators = note.participants.filter((participant) => participant.creator);
  const direction: EvidenceItem['direction'] = creators.some(({ email }) => email === account)
    ? 'authored'
    : 'received';
  const others = note.participants.filter(({ email }) => email !== account);
  const base = {
    provider: 'granola' as const,
    kind: 'meeting' as const,
    direction,
    participants: [
      ...new Set(
        (direction === 'authored' ? others : [...creators, ...others]).map(({ name, email }) =>
          name ? `${name} <${email}>` : email,
        ),
      ),
    ],
    at: note.at,
    url: note.url,
    thread: `granola-${note.id}`,
  };

  return [
    ...splitText(notesOf(note)).map((body, index) => ({
      ...base,
      id: `${note.id}-s${index}`,
      title: `Meeting: ${note.title}`,
      body,
    })),
    ...withSpeakers(splitText(transcript)).map((body, index) => ({
      ...base,
      id: `${note.id}-t${index}`,
      title: `${GRANOLA_TRANSCRIPT_TITLE}: ${note.title}`,
      body,
    })),
  ];
};
