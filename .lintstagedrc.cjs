// Fast pre-commit gate (rules/40-workflow.md). Lint-only — no typecheck here;
// the full gates (typecheck + tests + web build) still run separately.
module.exports = {
  // Backend + web sources: lint the staged files, auto-fix, block on any warning.
  '*.{ts,tsx}': 'eslint --fix --max-warnings 0',
  // Prisma schema: cheap format pass. A function entry runs the command once
  // without appended filenames (prisma format rewrites the whole schema).
  '*.prisma': () => 'npx prisma format',
};
