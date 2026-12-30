import {
  ISO_DATE_LENGTH,
  ISO_MINUTE_LENGTH,
  MILLISECONDS_PER_DAY,
  NEXT_LOCAL_DAY_FROM_UTC_HOUR,
  PREVIOUS_LOCAL_DAY_BEFORE_UTC_HOUR,
} from '@/constants';

const otherLocalDay = (timestamp: string): string | null => {
  const sentAt = new Date(timestamp);
  const hour = sentAt.getUTCHours();
  if (hour >= PREVIOUS_LOCAL_DAY_BEFORE_UTC_HOUR && hour < NEXT_LOCAL_DAY_FROM_UTC_HOUR) return null;
  const shift = hour < PREVIOUS_LOCAL_DAY_BEFORE_UTC_HOUR ? -MILLISECONDS_PER_DAY : MILLISECONDS_PER_DAY;
  return new Date(sentAt.getTime() + shift).toISOString().slice(0, ISO_DATE_LENGTH);
};

export const recordTime = (timestamp: string) => ({
  date: timestamp.slice(0, ISO_DATE_LENGTH),
  time_utc: timestamp.slice(ISO_DATE_LENGTH + 1, ISO_MINUTE_LENGTH),
  other_local_day: otherLocalDay(timestamp),
});
