"use client";

import { useEffect, useSyncExternalStore } from "react";
import { translate, type MessageKey } from "@/services/messages";

const key = "agrivision.language";
const changed = "agrivision:language";

/** Carries a language saved under the app's earlier storage key over to the current one. */
function keepSavedLanguage() {
  try {
    const earlier = Object.keys(window.localStorage).find((name) => name !== key && name.endsWith(".language"));
    if (!earlier) return;
    if (!window.localStorage.getItem(key)) window.localStorage.setItem(key, window.localStorage.getItem(earlier)!);
    window.localStorage.removeItem(earlier);
  } catch {
    /* Storage can be disabled. */
  }
}
if (typeof window !== "undefined") keepSavedLanguage();

const read = (): "ta" | "en" => (window.localStorage.getItem(key) === "ta" ? "ta" : "en");
const serverLanguage = () => "en" as const;

function subscribe(refresh: () => void) {
  window.addEventListener("storage", refresh);
  window.addEventListener(changed, refresh);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener(changed, refresh);
  };
}

export function useLanguage() {
  const language = useSyncExternalStore(subscribe, read, serverLanguage);
  return {
    language,
    t: (key: MessageKey) => translate(language, key),
    text: (english: string, tamil: string) => (language === "ta" ? tamil : english),
  };
}

export default function LanguageControl() {
  const { language, t } = useLanguage();
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  return (
    <select
      aria-label={t("language")}
      className="vision-language max-w-24"
      value={language}
      onChange={(event) => {
        window.localStorage.setItem(key, event.target.value);
        window.dispatchEvent(new Event(changed));
      }}
    >
      <option value="en" lang="en">
        English
      </option>
      <option value="ta" lang="ta">
        தமிழ்
      </option>
    </select>
  );
}
