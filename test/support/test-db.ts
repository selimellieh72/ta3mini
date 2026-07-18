import { PrismaClient } from '@prisma/client';

interface TableRow {
  tablename: string;
}

/**
 * Truncates every application table in the public schema (Prisma's migration
 * bookkeeping is left intact) and resets identity sequences. Used by the
 * integration/e2e suites to get a clean DB between tests.
 */
export async function resetDb(prisma: PrismaClient): Promise<void> {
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
