// The model that screens a question could not be asked, so the question must not be sent.
export class PredicateUnavailableError extends Error {
  constructor() {
    super('The question could not be screened.');
    this.name = 'PredicateUnavailableError';
  }
}
