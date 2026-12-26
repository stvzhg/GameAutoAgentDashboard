import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { DashboardCardDto } from "@game-dashboard/shared";
import { api, useEventStream } from "./api/client";
import { setAppTimezone, useAppTimezone } from "./locales";
import { GameCardGrid } from "./components/cards/GameCardGrid";
import { GameDetailDrawer, type DrawerTab } from "./components/drawer/GameDetailDrawer";
import { TopNavBar, type CardFilter } from "./components/layout/TopNavBar";
import { AddAgentModal } from "./components/modals/AddAgentModal";
import { ScreenshotLightbox } from "./components/modals/ScreenshotLightbox";
import { SettingsPage } from "./components/settings/SettingsPage";
import { BackgroundLayer } from "./theme/BackgroundLayer";
import { useTheme } from "./theme/ThemeProvider";

export function DashboardApp() {
  const { t } = useTranslation(["dashboard", "common"]);
  const { theme } = useTheme();
  const { connected } = useEventStream();
  useAppTimezone();

  const { data: settingsData } = useQuery({
    queryKey: ["app-settings"],
    queryFn: api.getSettings
  });

  useEffect(() => {
    if (settingsData?.settings.timezone) {
      setAppTimezone(settingsData.settings.timezone);
    }
  }, [settingsData?.settings.timezone]);

  const [view, setView] = useState<"dashboard" | "settings">("dashboard");
  const [filter, setFilter] = useState<CardFilter>("all");
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("history");
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["dashboard"],
    queryFn: api.getDashboard
  });

  const allCards = data?.cards ?? [];
  const filteredCards = useMemo(() => {
    if (filter === "errors") {
      return allCards.filter((c) => c.displayStatus === "failed" || c.displayStatus === "partial");
    }
    if (filter === "running") {
      return allCards.filter((c) => c.displayStatus === "running");
    }
    if (filter === "pending") {
      return allCards.filter((c) => c.displayStatus === "pending");
    }
    return allCards;
  }, [allCards, filter]);

  const activeCard: DashboardCardDto | null = useMemo(
    () => allCards.find((c) => c.source.id === selectedCardId) ?? null,
    [allCards, selectedCardId]
  );

  const handleInspectSourceBySlug = (slug: string) => {
    const found = allCards.find((c) => c.source.slug === slug);
    if (found) {
      setView("dashboard");
      setDrawerTab("raw");
      setSelectedCardId(found.source.id);
    }
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      <BackgroundLayer theme={theme} />

      <div className="relative z-10 flex min-h-screen flex-col">
        <TopNavBar
          connected={connected}
          kpis={data?.kpis}
          filter={filter}
          onFilterChange={(next) => {
            setFilter(next);
            setView("dashboard");
          }}
          onAddAgent={() => setAddModalOpen(true)}
          onOpenSettings={() => setView((v) => (v === "settings" ? "dashboard" : "settings"))}
          settingsActive={view === "settings"}
        />

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
          {view === "settings" ? (
            <SettingsPage
              onBack={() => setView("dashboard")}
              onInspectSource={handleInspectSourceBySlug}
            />
          ) : isLoading ? (
            <div className="flex h-64 items-center justify-center text-sm" style={{ color: "var(--ga-text-muted)" }}>
              {t("common:loading")}
            </div>
          ) : isError ? (
            <div className="ga-card mx-auto max-w-md space-y-3 p-6 text-center">
              <p className="text-sm font-medium" style={{ color: "var(--ga-error-box-text)" }}>
                {t("common:error")}
              </p>
              <button
                type="button"
                onClick={() => void refetch()}
                className="rounded-lg px-4 py-2 text-xs font-semibold"
                style={{
                  backgroundColor: "var(--ga-accent-primary)",
                  color: "var(--ga-button-text)"
                }}
              >
                {t("common:retry")}
              </button>
            </div>
          ) : allCards.length === 0 ? (
            <div className="ga-card mx-auto max-w-md space-y-4 p-8 text-center">
              <h2 className="ga-font-display text-lg font-semibold">{t("dashboard:empty.title")}</h2>
              <p className="text-xs leading-relaxed" style={{ color: "var(--ga-text-secondary)" }}>
                {t("dashboard:empty.description")}
              </p>
              <button
                type="button"
                onClick={() => setAddModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
                style={{
                  backgroundColor: "var(--ga-accent-primary)",
                  color: "var(--ga-button-text)"
                }}
              >
                <Plus className="h-4 w-4" />
                {t("common:addAgent")}
              </button>
            </div>
          ) : filteredCards.length === 0 ? (
            <div className="ga-card mx-auto max-w-md space-y-2 p-8 text-center">
              <h2 className="ga-font-display text-base font-semibold">{t("dashboard:empty.filterTitle")}</h2>
              <p className="text-xs" style={{ color: "var(--ga-text-secondary)" }}>
                {t("dashboard:empty.filterDescription")}
              </p>
            </div>
          ) : (
            <GameCardGrid
              cards={filteredCards}
              onOpenDrawer={(card) => {
                setDrawerTab("history");
                setSelectedCardId(card.source.id);
              }}
              onViewScreenshot={(url) => setLightboxUrl(url)}
            />
          )}
        </main>
      </div>

      {activeCard && (
        <GameDetailDrawer
          card={activeCard}
          initialTab={drawerTab}
          onClose={() => setSelectedCardId(null)}
          onViewScreenshot={(url) => setLightboxUrl(url)}
        />
      )}

      {addModalOpen && <AddAgentModal onClose={() => setAddModalOpen(false)} />}

      {lightboxUrl && (
        <ScreenshotLightbox url={lightboxUrl} onClose={() => setLightboxUrl(null)} />
      )}
    </div>
  );
}
