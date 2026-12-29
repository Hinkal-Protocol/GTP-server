import type { ChatTurn } from '@gtp/shared';
import { CHAT_TURN_MAX_LENGTH } from '@/constants';

// The newest well-formed turns that fit in maxChars, oldest first.
export const chatTurns = (value: unknown, maxChars: number): ChatTurn[] => {
  const turns = (Array.isArray(value) ? (value as (Partial<ChatTurn> | null)[]) : []).flatMap((turn) => {
    const { from, text } = turn ?? {};
    const said = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, CHAT_TURN_MAX_LENGTH) : '';
    return (from === 'asker' || from === 'gtp') && said ? [{ from, text: said }] : [];
  });
  let left = maxChars;
  const start =
    turns.findLastIndex((turn) => {
      left -= turn.text.length;
      return left < 0;
    }) + 1;
  return turns.slice(start);
};
