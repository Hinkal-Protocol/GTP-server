/* eslint-disable no-console */

const stamp = (): string => new Date().toISOString();

export const Logger = {
  log: (...args: unknown[]): void => console.log(stamp(), ...args),
  error: (...args: unknown[]): void => console.error(stamp(), ...args),
  warn: (...args: unknown[]): void => console.warn(stamp(), ...args),
};
