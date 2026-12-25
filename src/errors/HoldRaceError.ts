export class HoldRaceError extends Error {
  constructor() {
    super('Holding usage lost a race');
    this.name = 'HoldRaceError';
  }
}
