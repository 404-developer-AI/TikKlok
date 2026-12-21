/** Relative time ("2 min ago") up to 24 hours, then an absolute date. See docs/BRANDING.md. */
export function formatWhen(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  const diff = Date.now() - date.getTime();
  const min = Math.round(diff / 60_000);
  if (diff >= 0 && diff < 24 * 3600_000) {
    if (min < 1) return "just now";
    if (min < 60) return `${min} min ago`;
    return `${Math.floor(min / 60)} h ago`;
  }
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
