export const firstNameFromNames = (names: string[]): string | undefined =>
  names.find((name) => /^\p{L}+(?:[\s'-]\p{L}+)+$/u.test(name))?.split(/\s+/)[0];

export const addressOf = (participant: string): string =>
  (participant.match(/<([^<>]+)>/)?.[1] ?? participant).trim().toLowerCase();

export const nameFromEmail = (email: string): string => {
  const words = email
    .split('@')[0]
    .split(/[._-]+/)
    .filter((word) => /\D/.test(word));
  return words.length > 1 ? words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ') : email;
};

export const firstNameOf = (name: string): string => name.trim().split(/\s+/)[0] || name;

const parses = (text: string): boolean => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

export const isJsonReply = (text: string): boolean =>
  parses(text) || parses(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));

export const tallyOf = (values: string[]): string =>
  [...new Set(values)]
    .sort()
    .map((value) => `${value}:${values.filter((entry) => entry === value).length}`)
    .join(',') || 'none';
