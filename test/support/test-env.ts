// Jest setupFile — registered in the e2e + integration configs AFTER
// `dotenv/config`, so it wins over whatever DATABASE_URL the developer's .env
// carries. It forces every test process onto the dedicated test database
// (`ta3mini_test` by default) so a suite's resetDb TRUNCATE can NEVER touch dev
// data (F1). The e2e harness (test/support/e2e-app.ts) and every integration
// spec build their PrismaClient with no explicit URL, so they read
// process.env.DATABASE_URL at construction — overwriting it here, before any
// client or Nest app exists, routes them all to the test DB.
import { testDatabaseUrl } from './test-db';

process.env.DATABASE_URL = testDatabaseUrl();
