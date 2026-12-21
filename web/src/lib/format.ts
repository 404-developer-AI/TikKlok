import { common } from "../i18n/common";
import { useLocale, useT } from "../i18n";

/**
 * Dates and numbers in the user's language. Relative time ("2 min ago") up to
 * 24 hours, then an absolute date. See docs/BRANDING.md.
 */
export function useFormat() {
  const locale = useLocale();
  const t = useT(common);
  return {
    when(iso: string | null | undefined): string {
      if (!iso) return "—";
      const date = new Date(iso);
      const diff = Date.now() - date.getTime();
      const min = Math.round(diff / 60_000);
      if (diff >= 0 && diff < 24 * 3600_000) {
        if (min < 1) return t("justNow");
        if (min < 60) return t("minutesAgo", { n: min });
        return t("hoursAgo", { n: Math.floor(min / 60) });
      }
      return date.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
    },
    /** A calendar date ("2026-03-01") as 01/03/2026 or 1 Mar 2026 depending on the language. */
    date(isoDate: string | null | undefined): string {
      if (!isoDate) return "";
      const [y, m, d] = isoDate.split("-").map(Number);
      return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString(locale, { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });
    },
    number(n: number, decimals?: number): string {
      return n.toLocaleString(locale, decimals === undefined ? undefined : { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    },
  };
}
