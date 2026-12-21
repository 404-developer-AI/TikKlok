/**
 * Translations for the web app. Every text a user sees comes from a message
 * catalog (`defineMessages` from @tikklok/shared) in English and Dutch; a
 * missing Dutch text is a type error.
 *
 *   const t = useT(messages);
 *   t("title")                       // plain text
 *   t("greeting", { name: "Eva" })   // "{name}" placeholders
 *
 * The language comes from the signed-in user's profile. Before sign-in the
 * last language used in this browser is used, else English.
 */
import { DEFAULT_UI_LANGUAGE, interpolate, isUiLanguage, localeOf, type Messages, type UiLanguage } from "@tikklok/shared";
import { createContext, useContext, useEffect, type ReactNode } from "react";

const STORAGE_KEY = "tikklok.language";

function stored(): UiLanguage {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return isUiLanguage(v) ? v : DEFAULT_UI_LANGUAGE;
  } catch {
    return DEFAULT_UI_LANGUAGE;
  }
}

let current: UiLanguage = stored();

/** The language in use right now, for code outside React (the API client). */
export function currentLanguage(): UiLanguage {
  return current;
}

const LanguageContext = createContext<UiLanguage>(current);

export function LanguageProvider({ language, children }: { language: UiLanguage | null | undefined; children: ReactNode }) {
  const lang = language ?? stored();
  current = lang;
  useEffect(() => {
    document.documentElement.lang = lang;
    if (language) {
      try {
        localStorage.setItem(STORAGE_KEY, language);
      } catch {
        // Private mode: the profile still remembers the language.
      }
    }
  }, [lang, language]);
  return <LanguageContext.Provider value={lang}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): UiLanguage {
  return useContext(LanguageContext);
}

export function useLocale(): string {
  return localeOf(useLanguage());
}

export type Translate<T extends Record<string, string>> = (key: keyof T & string, vars?: Record<string, string | number>) => string;

export function useT<T extends Record<string, string>>(messages: Messages<T>): Translate<T> {
  const lang = useLanguage();
  const dict = messages[lang] as Record<string, string>;
  return (key, vars) => interpolate(dict[key] ?? (messages.en as Record<string, string>)[key] ?? key, vars);
}
