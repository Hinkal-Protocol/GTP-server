export class CheckHoldError extends Error {
  constructor(
    message: string,
    readonly neededUsd: number,
  ) {
    super(message);
    this.name = 'CheckHoldError';
  }
}
