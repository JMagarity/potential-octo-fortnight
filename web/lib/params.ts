import { notFound } from "next/navigation";

/** Decode a route param without throwing on malformed escapes. */
export function safeDecode(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

/** Parse a week route param (integer 1..25) or render the 404 page. */
export function parseWeek(v: string): number {
  const w = Number(v);
  if (!Number.isInteger(w) || w < 1 || w > 25) notFound();
  return w;
}
