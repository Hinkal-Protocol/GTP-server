export class BlogInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BlogInputError';
  }
}
