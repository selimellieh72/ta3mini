import { execSync } from 'node:child_process';
import { Prisma, PrismaClient } from '@prisma/client';

interface TableRow {
  tablename: string;
}

// Default test DB: the SAME Postgres container as dev, a DIFFERENT database
// (`ta3mini_test`). Overridable via TEST_DATABASE_URL (tests-only — deliberately
// NOT a required var in env.schema.ts). Never point this at the dev database:
// resetDb TRUNCATEs everything, and the guard below refuses any DB not ending in
// `_test` precisely so a misconfiguration can't erase dev data (F1).
const DEFAULT_TEST_DATABASE_URL = 'postgresql://ta3mini:ta3mini@localhost:5432/ta3mini_test';

/** The resolved test database URL: TEST_DATABASE_URL or the same-container default. */
export function testDatabaseUrl(): string {
  return process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;
}

/** The database name from a connection URL (e.g. `ta3mini_test`). */
function databaseName(url: string): string {
  return new URL(url).pathname.replace(/^\//, '');
}

/** The same connection with the database swapped to the base `ta3mini` DB, which
 * always exists (compose POSTGRES_DB) — used to CREATE the test DB. */
function adminDatabaseUrl(url: string): string {
  const parsed = new URL(url);
  parsed.pathname = '/ta3mini';
  return parsed.toString();
}

let prepared = false;

/**
 * Once per process: ensure the dedicated test database exists and is migrated.
 * First `CREATE DATABASE <test>` via a short-lived client on the base `ta3mini`
 * URL (ignoring "already exists"), then `prisma migrate deploy` against the test
 * URL. Both steps are idempotent, so repeat calls are cheap no-ops.
 */
export async function prepareTestDatabase(): Promise<void> {
  if (prepared) {
    return;
  }

  const testUrl = testDatabaseUrl();
  const admin = new PrismaClient({ datasourceUrl: adminDatabaseUrl(testUrl) });
  try {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${databaseName(testUrl)}"`);
  } catch (error) {
    // 42P04 duplicate_database — the test DB is already there, which is fine.
    // Anything else (auth, connectivity) is a real failure: rethrow it.
    const alreadyExists =
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.message.includes('already exists');
    if (!alreadyExists) {
      throw error;
    }
  } finally {
    await admin.$disconnect();
  }

  execSync('npx prisma migrate deploy', {
    stdio: 'ignore',
    env: { ...process.env, DATABASE_URL: testUrl },
  });
  prepared = true;
}

/**
 * Truncates every application table in the public schema (Prisma's migration
 * bookkeeping is left intact) and resets identity sequences. Used by the
 * integration/e2e suites to get a clean DB between tests.
 *
 * Hard guard (F1): refuses to run unless the CONNECTED database name ends with
 * `_test`. This is the last line of defence against a misconfigured
 * DATABASE_URL/TEST_DATABASE_URL erasing real data — it holds even if the env
 * override in test/support/test-env.ts is bypassed.
 */
export async function resetDb(prisma: PrismaClient): Promise<void> {
  const dbRows = await prisma.$queryRaw<{ current_database: string }[]>`
    SELECT current_database()
  `;
  const dbName = dbRows[0]?.current_database;
  if (dbName === undefined || !dbName.endsWith('_test')) {
    throw new Error(
      `resetDb refused: connected database "${dbName ?? '(unknown)'}" is not a test ` +
        `database (its name must end with "_test"). Refusing to TRUNCATE. Check ` +
        `TEST_DATABASE_URL / DATABASE_URL — this guard exists so tests can never erase dev data.`,
    );
  }

  const rows = await prisma.$queryRaw<TableRow[]>`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename NOT LIKE '_prisma%'
  `;

  if (rows.length === 0) {
    return;
  }

  const tables = rows.map((row) => `"public"."${row.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE;`);
}
