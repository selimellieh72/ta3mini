// Jest globalSetup for the integration config. The integration specs don't share
// the e2e harness (each builds its own PrismaClient), so they have no other place
// to provision the DB. This runs once, before the whole integration run: load
// .env, resolve the test URL, point DATABASE_URL at it, then create + migrate the
// test database. Idempotent — the per-test-file env override lives in
// test/support/test-env.ts (a setupFile); this only guarantees the DB exists.
import 'dotenv/config';
import { prepareTestDatabase, testDatabaseUrl } from './test-db';

export default async function globalSetup(): Promise<void> {
  process.env.DATABASE_URL = testDatabaseUrl();
  await prepareTestDatabase();
}
