/** Kept in its own module so http.ts and rate-limit.ts can both use it without a circular import. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "ERROR"
  ) {
    super(message);
  }
}
