import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { setAppLocale, type SupportedLocale } from "../../locales";

export function LanguageToggle() {
  const { i18n, t } = useTranslation("common");
  const current: SupportedLocale = i18n.language === "zh-CN" ? "zh-CN" : "en";

  const handleSelect = (locale: SupportedLocale) => {
    if (locale === current) return;
    setAppLocale(locale);
    void api.patchSettings({ locale }).catch(() => {
      // Best-effort server persistence; localStorage already updated
    });
  };

  return (
    <div
      role="group"
      aria-label={t("language.switchAria")}
      className="inline-flex items-center rounded-lg border p-0.5 text-xs font-medium"
      style={{
        borderColor: "var(--ga-card-border)",
        backgroundColor: "var(--ga-input-bg)"
      }}
    >
      <button
        type="button"
        onClick={() => handleSelect("en")}
        className="rounded-md px-2 py-1 transition-colors"
        style={
          current === "en"
            ? { backgroundColor: "var(--ga-accent-primary)", color: "var(--ga-button-text)" }
            : { color: "var(--ga-text-secondary)" }
        }
      >
        {t("language.en")}
      </button>
      <button
        type="button"
        onClick={() => handleSelect("zh-CN")}
        className="rounded-md px-2 py-1 transition-colors"
        style={
          current === "zh-CN"
            ? { backgroundColor: "var(--ga-accent-primary)", color: "var(--ga-button-text)" }
            : { color: "var(--ga-text-secondary)" }
        }
      >
        {t("language.zhCN")}
      </button>
    </div>
  );
}
