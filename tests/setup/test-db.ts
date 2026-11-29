// Single source of truth for the test database (never the dev/production DATABASE_URL).
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres@127.0.0.1:5432/sushra_test";
