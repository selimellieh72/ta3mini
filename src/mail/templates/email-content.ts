// Rendered email payload handed to Nodemailer. Templates are plain typed TS
// functions (no template engine) — see the sibling *.template.ts files.
export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

/** Minimal HTML-entity escape for dynamic text interpolated into a template. */
export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
