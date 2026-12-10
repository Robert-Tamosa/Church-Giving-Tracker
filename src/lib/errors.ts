/** Errors whose message is safe and useful to show to the person using the app. */
export class AppError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AppError'
  }
}

export function fail(message: string): never {
  throw new AppError(message)
}
