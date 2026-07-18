// ESLint config in legacy .eslintrc format (pinned eslint@8.x).
// The overrides below are the machine-enforced architecture boundaries
// (docs/ARCHITECTURE.md §10, rules/00-architecture.md). Never widen an
// exception list to make code compile — restructure the offending import.
//
// IMPORTANT — why this is NOT three independent `no-restricted-imports`
// overrides (as §10's illustrative excerpt shows): ESLint *replaces* a rule's
// config across overrides rather than merging it, so when a generic feature
// file (e.g. src/meals/*) matches all three overrides, only the LAST one wins
// and the other two boundaries silently stop enforcing. Instead we set a BASE
// override with all three restriction groups, then per allowed directory
// re-declare `no-restricted-imports` with only the groups that still apply.
// Because later overrides win, each file ends up with exactly the right subset.

const NO_UNKNOWN = {
  selector: 'TSUnknownKeyword',
  message:
    'The `unknown` keyword is banned (rules/40-workflow.md). Parse untrusted input with a typed zod schema; narrow caught errors with `instanceof`.',
};

const LLM_SEAM = {
  group: ['**/llm/**'],
  message: 'Only chat, suggestions, health may use the LLM seam (rules/00-architecture.md).',
};

const MAIL_SEAM = {
  group: ['nodemailer', '**/mail/**'],
  message: 'Only auth and notifications may send mail (rules/00-architecture.md).',
};

const PRISMA_SEAM = {
  group: ['**/prisma/prisma.service'],
  message: 'Only repositories touch Prisma (rules/00-architecture.md, D21).',
};

const restrict = (patterns) => ['error', { patterns }];

module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
  },
  plugins: ['@typescript-eslint'],
  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended', 'plugin:prettier/recommended'],
  env: {
    node: true,
    jest: true,
  },
  ignorePatterns: ['dist/', 'node_modules/', 'coverage/', '.eslintrc.cjs', '*.config.js', '*.config.mjs'],
  rules: {
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
  },
  overrides: [
    {
      // `any` and `unknown` are banned everywhere we author code (rules/40).
      // Independent rule names, so this never collides with the boundary rules.
      files: ['src/**/*.ts', 'test/**/*.ts'],
      excludedFiles: ['**/*.d.ts'],
      rules: {
        '@typescript-eslint/no-explicit-any': 'error',
        'no-restricted-syntax': ['error', NO_UNKNOWN],
      },
    },

    // --- Import boundaries. Order matters: base first, then per-directory
    // exemptions; later matches win, so the most specific one applies. ---

    {
      // BASE: a generic module may touch none of the three seams.
      files: ['src/**/*.ts'],
      rules: { 'no-restricted-imports': restrict([LLM_SEAM, MAIL_SEAM, PRISMA_SEAM]) },
    },
    {
      // LLM consumers: may import the LLM seam; still walled off from mail + prisma.
      files: ['src/llm/**/*.ts', 'src/chat/**/*.ts', 'src/suggestions/**/*.ts'],
      rules: { 'no-restricted-imports': restrict([MAIL_SEAM, PRISMA_SEAM]) },
    },
    {
      // Mail senders: may import the mail seam; still walled off from llm + prisma.
      files: ['src/mail/**/*.ts', 'src/auth/**/*.ts', 'src/notifications/**/*.ts'],
      rules: { 'no-restricted-imports': restrict([LLM_SEAM, PRISMA_SEAM]) },
    },
    {
      // health: allowed to ping the LLM and the DB directly; only mail is off-limits.
      files: ['src/health/**/*.ts'],
      rules: { 'no-restricted-imports': restrict([MAIL_SEAM]) },
    },
    {
      // Repositories + the prisma module: may inject PrismaService (last, so a
      // repository inside any module keeps its prisma exemption).
      files: ['src/**/*.repository.ts', 'src/prisma/**/*.ts'],
      rules: { 'no-restricted-imports': restrict([LLM_SEAM, MAIL_SEAM]) },
    },
  ],
};
