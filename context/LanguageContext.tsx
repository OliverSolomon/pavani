"use client";

import React, { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from "react";

/**
 * Whole-page translation.
 *
 * The site is written in English. Picking another language translates
 * everything on the page, including listing descriptions, page copy and insights
 * written in the Studio, with Google's website translator, driven by the
 * picker in the navbar with Google's own banner hidden. The translator
 * script loads only once a visitor picks a language other than English, and
 * only the text of the page they are on is sent to Google.
 *
 * The choice lives in Google's own `googtrans` cookie, so it carries across
 * pages and reloads. Prices, the currency picker, the wordmark and the language
 * names carry translate="no" so figures and the brand are never reworded.
 */
export type Language = "en" | "fr" | "es" | "ar" | "zh";

export const LANGUAGES: { code: Language; google: string; label: string; native: string; rtl?: boolean }[] = [
  { code: "en", google: "en", label: "English", native: "English" },
  { code: "fr", google: "fr", label: "French", native: "Français" },
  { code: "es", google: "es", label: "Spanish", native: "Español" },
  { code: "ar", google: "ar", label: "Arabic", native: "العربية", rtl: true },
  { code: "zh", google: "zh-CN", label: "Chinese", native: "中文" },
];

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  /** The English wording for an interface phrase. Google translates it with the rest of the page. */
  t: (key: string) => string;
  /**
   * BCP 47 tag for Intl. Always English: Google translates the words around a
   * figure, so numbers keep one format whatever language is picked.
   */
  locale: string;
  /** True for right to left languages, so components can mirror themselves. */
  isRtl: boolean;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

/** Interface wording. English only; other languages come from the page translator. */
const WORDING: Record<string, string> = {
  search: "SEARCH",
  discover: "DISCOVER",
  properties: "PROPERTIES",
  neighborhoods: "NEIGHBORHOODS",
  about: "ABOUT",
  contact: "CONTACT",
  compare: "COMPARE",
  view_details: "VIEW DETAILS",
  price_on_request: "Price on Request",
  exclusive: "EXCLUSIVE",
};

const LOCALE = "en-US";
const SCRIPT_ID = "google-translate-script";
const MOUNT_ID = "google_translate_element";
/** The workspace, the Studio and the design studio stay in English and never load the translator. */
const UNTRANSLATED_PATHS = /^\/(admin|studio|design-studio)(\/|$)/;

function readLanguage(): Language {
  const match = document.cookie.match(/(?:^|;\s*)googtrans=\/[^/]*\/([^;]+)/);
  const google = match ? decodeURIComponent(match[1]) : "en";
  return LANGUAGES.find((l) => l.google === google)?.code ?? "en";
}

/** Google reads the cookie on the bare host and on the parent domain; set or clear both so the choice always sticks. */
function writeCookie(language: Language) {
  const google = LANGUAGES.find((l) => l.code === language)?.google ?? "en";
  const host = window.location.hostname;
  const parent = host.includes(".") ? "." + host.split(".").slice(-2).join(".") : "";
  for (const domain of ["", host, parent].filter((d, i, all) => all.indexOf(d) === i)) {
    const scope = `;path=/${domain ? `;domain=${domain}` : ""}`;
    document.cookie =
      language === "en"
        ? `googtrans=;expires=Thu, 01 Jan 1970 00:00:00 GMT${scope}`
        : `googtrans=/en/${google}${scope}`;
  }
}

/**
 * Google wraps translated text in <font> elements behind React's back. When
 * React later removes or moves a node it no longer recognises, the browser
 * throws and the page breaks. These guards turn those calls into no-ops instead.
 */
function guardDomForTranslation() {
  const proto = Node.prototype as Node & { __translateGuard?: boolean };
  if (proto.__translateGuard) return;
  proto.__translateGuard = true;
  const removeChild = proto.removeChild;
  proto.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) return child;
    return removeChild.call(this, child) as T;
  };
  const insertBefore = proto.insertBefore;
  proto.insertBefore = function <T extends Node>(this: Node, node: T, ref: Node | null): T {
    if (ref && ref.parentNode !== this) return node;
    return insertBefore.call(this, node, ref) as T;
  };
}

type GoogleWindow = typeof window & {
  googleTranslateElementInit?: () => void;
  google?: { translate: { TranslateElement: new (options: Record<string, unknown>, mount: string) => unknown } };
};

function loadTranslator() {
  if (document.getElementById(SCRIPT_ID)) return;
  guardDomForTranslation();
  if (!document.getElementById(MOUNT_ID)) {
    const mount = document.createElement("div");
    mount.id = MOUNT_ID;
    mount.hidden = true;
    document.body.appendChild(mount);
  }
  const w = window as GoogleWindow;
  w.googleTranslateElementInit = () => {
    if (!w.google) return;
    new w.google.translate.TranslateElement(
      { pageLanguage: "en", includedLanguages: LANGUAGES.map((l) => l.google).join(","), autoDisplay: false },
      MOUNT_ID
    );
  };
  const script = document.createElement("script");
  script.id = SCRIPT_ID;
  script.src = "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";
  script.async = true;
  document.body.appendChild(script);
}

const subscribe = () => () => {};
const getServerSnapshot = (): Language => "en";

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const language = useSyncExternalStore(subscribe, readLanguage, getServerSnapshot);
  const isRtl = !!LANGUAGES.find((l) => l.code === language)?.rtl;

  // Starts the translator when the visitor arrives with a language chosen, and
  // lays Arabic out right to left on <html>, where `rtl:` styles can see it.
  useEffect(() => {
    if (language === "en" || UNTRANSLATED_PATHS.test(window.location.pathname)) return;
    loadTranslator();
    const root = document.documentElement;
    if (isRtl) root.dir = "rtl";
    return () => {
      root.dir = "ltr";
    };
  }, [language, isRtl]);

  const setLanguage = useCallback((next: Language) => {
    writeCookie(next);
    // A fresh load is the one path Google handles reliably in every direction, including back to English.
    window.location.reload();
  }, []);

  const t = useCallback((key: string) => WORDING[key] ?? key, []);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, locale: LOCALE, isRtl }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return context;
}
