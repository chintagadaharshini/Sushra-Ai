// Single source of truth for the test database (never the dev/production DATABASE_URL).
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres@127.0.0.1:5432/sushra_test";

// Fixed key for synthetic test data only, so tests never need (or touch) a real DATA_ENCRYPTION_KEY.
export const TEST_ENCRYPTION_KEY = Buffer.alloc(32, "sushra-test-key").toString("base64");

/** The whole schema is dropped before every run: refuse anything that is not clearly a test database. */
export function assertTestDatabase(url: string) {
  const name = new URL(url).pathname.slice(1);
  if (!/(^|_)(test|regression)$/.test(name)) throw new Error(`Refusing to run tests against database "${name}": its name must end in _test.`);
}
