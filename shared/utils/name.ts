import { NAME_SEPARATORS } from '../constants';

const capitalise = (word: string): string =>
  /^\p{Script=Georgian}/u.test(word) ? word : word.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase());

export const firstNameFrom = (name: string | undefined, email = ''): string => {
  const typed = (name ?? '').trim();
  // a typed name keeps its spelling apart from the first letter
  if (typed && !typed.includes('@')) return capitalise(typed.split(/\s+/)[0]);
  const address = typed || email;
  const words = address.split('@')[0].split(NAME_SEPARATORS).filter(Boolean);
  return words.length > 1 ? capitalise(words[0]) : address;
};
