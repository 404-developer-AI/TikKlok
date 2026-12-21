/**
 * Case-insensitive glob matching for scanner paths: `*` is any characters,
 * everything else is literal. Plain string matching, no regular expressions:
 * a long admin-edited list can never be slow or throw.
 */
export type Glob = readonly string[];

/** Parses a comma-separated list once; matching then only compares strings. */
export function compileGlobs(list: string): Glob[] {
  return list
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean)
    .map((p) => p.split("*"));
}

export function matchGlob(parts: Glob, value: string): boolean {
  if (parts.length === 1) return value === parts[0];
  const first = parts[0]!;
  const last = parts[parts.length - 1]!;
  if (value.length < first.length + last.length) return false;
  if (!value.startsWith(first) || !value.endsWith(last)) return false;
  let pos = first.length;
  const end = value.length - last.length;
  for (let i = 1; i < parts.length - 1; i++) {
    const piece = parts[i]!;
    if (!piece) continue;
    const at = value.indexOf(piece, pos);
    if (at < 0 || at + piece.length > end) return false;
    pos = at + piece.length;
  }
  return true;
}

export function matchesAny(globs: readonly Glob[], value: string): boolean {
  const v = value.toLowerCase();
  return globs.some((g) => matchGlob(g, v));
}
