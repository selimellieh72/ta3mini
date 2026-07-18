/** Canonical form used for token issuance, lookup, and the mail `to`. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
