import type { IncomingMessage } from 'node:http';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The API has no global prefix, so its routes live at root paths that overlap
// SPA routes (e.g. /chat is both a page and POST /chat/messages). In dev we
// proxy these prefixes to the API for the session cookie to stay same-origin,
// but let browser navigations (Accept: text/html) fall through to the SPA.
const API_PREFIXES = [
  '/auth',
  '/me',
  '/onboarding',
  '/profile',
  '/home',
  '/chat',
  '/meals',
  '/days',
  '/suggestions',
  '/notifications',
  '/health',
];

const API_TARGET = 'http://localhost:3000';

function bypassNavigations(req: IncomingMessage): string | undefined {
  const accept = req.headers.accept ?? '';
  if (req.method === 'GET' && accept.includes('text/html')) {
    return '/index.html';
  }
  return undefined;
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: Object.fromEntries(
      API_PREFIXES.map((prefix) => [
        prefix,
        { target: API_TARGET, changeOrigin: true, bypass: bypassNavigations },
      ]),
    ),
  },
});
