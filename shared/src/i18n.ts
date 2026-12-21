/**
 * Languages of the user interface. Every text a user can see exists in each
 * of them; English is the default and the source. See docs/BRANDING.md.
 */
export const UI_LANGUAGES = [
  { value: "en", label: "English", locale: "en-GB" },
  { value: "nl", label: "Nederlands", locale: "nl-BE" },
] as const;

export type UiLanguage = (typeof UI_LANGUAGES)[number]["value"];

export const DEFAULT_UI_LANGUAGE: UiLanguage = "en";

export function isUiLanguage(v: unknown): v is UiLanguage {
  return UI_LANGUAGES.some((l) => l.value === v);
}

/** BCP 47 locale for dates and numbers. */
export function localeOf(lang: UiLanguage): string {
  return UI_LANGUAGES.find((l) => l.value === lang)?.locale ?? "en-GB";
}

/**
 * A message catalog in every UI language. The English object is the source;
 * the other languages must have exactly the same keys, so a missing
 * translation is a type error.
 */
export type Messages<T extends Record<string, string>> = { en: T } & { [L in Exclude<UiLanguage, "en">]: { [K in keyof T]: string } };

export function defineMessages<T extends Record<string, string>>(m: Messages<T>): Messages<T> {
  return m;
}

/** Replaces `{name}` placeholders with the values in `vars`. */
export function interpolate(text: string, vars?: Record<string, string | number>): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all));
}
