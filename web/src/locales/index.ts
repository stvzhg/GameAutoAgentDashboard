import { useSyncExternalStore } from "react";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import enCommon from "./en/common.json";
import enDashboard from "./en/dashboard.json";
import enAdapters from "./en/adapters.json";
import enSettings from "./en/settings.json";
import zhCommon from "./zh-CN/common.json";
import zhDashboard from "./zh-CN/dashboard.json";
import zhAdapters from "./zh-CN/adapters.json";
import zhSettings from "./zh-CN/settings.json";

export const SUPPORTED_LOCALES = ["en", "zh-CN"] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
export const LOCALE_STORAGE_KEY = "dashboard.locale";
export const TIMEZONE_STORAGE_KEY = "dashboard.timezone";

const timezoneListeners = new Set<() => void>();

function detectInitialTimezone(): string {
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage?.getItem(TIMEZONE_STORAGE_KEY);
      if (saved && saved.trim().length > 0) return saved.trim();
    } catch {
      // ignore storage access issues
    }
  }
  return "auto";
}

let currentAppTimezone = detectInitialTimezone();

export function getAppTimezone(): string {
  return currentAppTimezone;
}

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function setAppTimezone(timezone: string): void {
  const next = timezone && timezone.trim().length > 0 ? timezone.trim() : "auto";
  if (next === currentAppTimezone) return;
  currentAppTimezone = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage?.setItem(TIMEZONE_STORAGE_KEY, next);
    } catch {
      // ignore storage access issues
    }
  }
  for (const listener of timezoneListeners) {
    listener();
  }
}

export function subscribeAppTimezone(listener: () => void): () => void {
  timezoneListeners.add(listener);
  return () => {
    timezoneListeners.delete(listener);
  };
}

export function useAppTimezone(): string {
  return useSyncExternalStore(subscribeAppTimezone, getAppTimezone, getAppTimezone);
}

function detectInitialLocale(): SupportedLocale {
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage?.getItem(LOCALE_STORAGE_KEY);
      if (saved === "en" || saved === "zh-CN") return saved;
    } catch {
      // ignore storage access issues
    }
    const nav = window.navigator?.language?.toLowerCase() ?? "";
    if (nav.startsWith("zh")) return "zh-CN";
  }
  return "en";
}

export const resources = {
  en: {
    common: enCommon,
    dashboard: enDashboard,
    adapters: enAdapters,
    settings: enSettings
  },
  "zh-CN": {
    common: zhCommon,
    dashboard: zhDashboard,
    adapters: zhAdapters,
    settings: zhSettings
  }
} as const;

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources,
    lng: detectInitialLocale(),
    fallbackLng: "en",
    defaultNS: "common",
    ns: ["common", "dashboard", "adapters", "settings"],
    interpolation: {
      escapeValue: false
    }
  });
}

export function setAppLocale(locale: SupportedLocale): void {
  void i18n.changeLanguage(locale);
  if (typeof window !== "undefined") {
    try {
      window.localStorage?.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // ignore storage access issues
    }
    document.documentElement.lang = locale;
  }
}

export function formatDuration(seconds: number | null | undefined, locale: string): string {
  if (seconds === null || seconds === undefined || seconds < 0) return "—";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  if (locale === "zh-CN") {
    if (mins === 0) return `${secs}秒`;
    return secs > 0 ? `${mins}分${secs}秒` : `${mins}分钟`;
  }
  if (mins === 0) return `${secs}s`;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export function formatRelativeTime(iso: string | null | undefined, locale: string): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "—";
  const diffSec = Math.round((ms - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

  if (Math.abs(diffSec) < 60) return rtf.format(diffSec, "second");
  const diffMin = Math.round(diffSec / 60);
  if (Math.abs(diffMin) < 60) return rtf.format(diffMin, "minute");
  const diffHour = Math.round(diffMin / 60);
  if (Math.abs(diffHour) < 24) return rtf.format(diffHour, "hour");
  const diffDay = Math.round(diffHour / 24);
  return rtf.format(diffDay, "day");
}

export function formatRunTimestamp(
  iso: string | null | undefined,
  locale: string,
  timeZone?: string
): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const effectiveTz = timeZone ?? currentAppTimezone;
  const options: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  };
  if (effectiveTz && effectiveTz !== "auto") {
    try {
      return new Intl.DateTimeFormat(locale, { ...options, timeZone: effectiveTz }).format(date);
    } catch {
      // Fall back to browser local timezone if stored timezone is unrecognized
    }
  }
  return new Intl.DateTimeFormat(locale, options).format(date);
}

export function formatWeekdayShort(gameDay: string, locale: string): string {
  const date = new Date(`${gameDay}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return gameDay.slice(-2);
  return new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(date);
}

export default i18n;
