// Tiny classname joiner — drops falsy values so conditional classes read cleanly.
// (No clsx dependency; this is all we need.)
export type ClassValue = string | false | null | undefined;

export function cn(...values: ClassValue[]): string {
  return values.filter((value): value is string => Boolean(value)).join(' ');
}
