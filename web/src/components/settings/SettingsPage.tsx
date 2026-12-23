import { useState } from "react";
import { ArrowLeft, Palette, ScrollText, SlidersHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AppearanceTab } from "./AppearanceTab";
import { GeneralTab } from "./GeneralTab";
import { LogsTab } from "./LogsTab";

type SettingsTabId = "appearance" | "logs" | "general";

export function SettingsPage({
  onBack,
  onInspectSource
}: {
  onBack: () => void;
  onInspectSource: (sourceSlug: string) => void;
}) {
  const { t } = useTranslation(["settings", "common"]);
  const [tab, setTab] = useState<SettingsTabId>("appearance");

  const tabs: Array<{ id: SettingsTabId; icon: typeof Palette }> = [
    { id: "appearance", icon: Palette },
    { id: "logs", icon: ScrollText },
    { id: "general", icon: SlidersHorizontal }
  ];

  return (
    <div className="mx-auto w-full max-w-[1280px] space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="ga-font-display text-xl font-semibold">
            {t("settings:settingsPage.title")}
          </h2>
          <p className="text-xs" style={{ color: "var(--ga-text-secondary)" }}>
            {t("settings:settingsPage.subtitle")}
          </p>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
          style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-primary)" }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("common:backToDashboard")}
        </button>
      </div>

      <nav className="flex flex-wrap gap-2 border-b pb-3" style={{ borderColor: "var(--ga-card-border)" }}>
        {tabs.map(({ id, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors"
              style={
                active
                  ? {
                      borderColor: "var(--ga-accent-primary)",
                      backgroundColor: "color-mix(in srgb, var(--ga-accent-primary) 14%, transparent)",
                      color: "var(--ga-text-primary)"
                    }
                  : {
                      borderColor: "var(--ga-card-border)",
                      color: "var(--ga-text-secondary)"
                    }
              }
            >
              <Icon className="h-3.5 w-3.5" />
              {t(`settings:settingsPage.tabs.${id}`)}
            </button>
          );
        })}
      </nav>

      {tab === "appearance" && <AppearanceTab />}
      {tab === "logs" && <LogsTab onInspectSource={onInspectSource} />}
      {tab === "general" && <GeneralTab />}
    </div>
  );
}
