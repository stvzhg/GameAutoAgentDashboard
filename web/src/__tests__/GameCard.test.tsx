import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { BUILTIN_THEME_PRESETS, DEFAULT_THEME, type DashboardCardDto } from "@game-dashboard/shared";
import i18n from "../locales";
import { ThemeContext } from "../theme/ThemeProvider";
import { GameCard } from "../components/cards/GameCard";

function makeCard(overrides: Partial<DashboardCardDto> = {}): DashboardCardDto {
  return {
    source: {
      id: "src-1",
      slug: "genshin-asia",
      name: "BetterGI",
      gameTitle: "Genshin Impact",
      accountLabel: "Asia",
      adapterType: "bettergi",
      adapterConfig: null,
      iconUrl: null,
      accentColor: "#06B6D4",
      resetHourUtc: 20,
      sessionTimeoutMin: 90,
      sortOrder: 0,
      enabled: true,
      webhookUrl: "http://localhost:3000/api/v1/webhooks/genshin-asia",
      createdAt: "2026-12-23T00:00:00.000Z"
    },
    currentGameDay: "2026-12-23",
    displayStatus: "success",
    latestRun: {
      id: "run-1",
      sourceId: "src-1",
      externalRunId: null,
      gameDay: "2026-12-23",
      status: "success",
      summary: "All done",
      errorMessage: null,
      metrics: { resin: "12/200" },
      screenshotUrl: null,
      startedAt: "2026-12-23T00:00:00.000Z",
      finishedAt: "2026-12-23T00:05:00.000Z",
      durationSec: 300,
      createdAt: "2026-12-23T00:05:00.000Z",
      tasks: [
        {
          id: "t-1",
          runId: "run-1",
          taskName: "Auto Domain",
          taskKey: "adapters.bettergi.events.domain",
          status: "success",
          detail: null,
          errorMessage: null,
          durationSec: null,
          orderIndex: 0,
          updatedAt: "2026-12-23T00:02:00.000Z"
        }
      ]
    },
    history: Array.from({ length: 7 }, (_, i) => ({
      gameDay: `2026-12-${17 + i}`,
      status: i === 6 ? "success" : "pending",
      passedTasks: i === 6 ? 1 : 0,
      totalTasks: i === 6 ? 1 : 0,
      durationSec: i === 6 ? 300 : null,
      runId: i === 6 ? "run-1" : null
    })),
    ...overrides
  };
}

describe("GameCard", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("renders healthy success card without error callout and shows 7 history squares", async () => {
    const onOpenDrawer = vi.fn();
    const user = userEvent.setup();

    render(
      <I18nextProvider i18n={i18n}>
        <GameCard card={makeCard()} onOpenDrawer={onOpenDrawer} onViewScreenshot={vi.fn()} />
      </I18nextProvider>
    );

    expect(screen.getByText("Genshin Impact")).toBeInTheDocument();
    expect(screen.getByText("SUCCESS")).toBeInTheDocument();
    expect(screen.getByText("Auto Domain")).toBeInTheDocument();
    const iconImg = screen.getByAltText("Genshin Impact");
    expect(iconImg).toHaveAttribute("src", "/icons/games/genshin.svg");
    expect(screen.getByTestId("agent-icon")).toHaveStyle({ width: "44px", height: "44px" });
    expect(screen.queryByTestId("error-callout")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("history-day-square")).toHaveLength(7);

    await user.click(screen.getByRole("button", { name: /History & Logs/i }));
    expect(onOpenDrawer).toHaveBeenCalledTimes(1);
  });

  it("renders conditional ErrorCallout and triggers screenshot lightbox callback", async () => {
    const onViewScreenshot = vi.fn();
    const user = userEvent.setup();
    const base = makeCard({ displayStatus: "partial" });
    const card = makeCard({
      displayStatus: "partial",
      latestRun: {
        ...base.latestRun!,
        status: "partial",
        errorMessage: "[task.error] Template match timeout (code 2)",
        screenshotUrl: "/api/v1/screenshots/test-shot.webp"
      }
    });

    render(
      <I18nextProvider i18n={i18n}>
        <GameCard card={card} onOpenDrawer={vi.fn()} onViewScreenshot={onViewScreenshot} />
      </I18nextProvider>
    );

    expect(screen.getByText("PARTIAL FAILED")).toBeInTheDocument();
    expect(screen.getByTestId("error-callout")).toHaveTextContent("Template match timeout");

    await user.click(screen.getByRole("button", { name: /View Screenshot/i }));
    expect(onViewScreenshot).toHaveBeenCalledWith("/api/v1/screenshots/test-shot.webp");
  });

  it("renders failed, running, and pending statuses cleanly", () => {
    for (const [status, label] of [
      ["failed", "FAILED"],
      ["running", "RUNNING"],
      ["pending", "PENDING TODAY"]
    ] as const) {
      const { unmount } = render(
        <I18nextProvider i18n={i18n}>
          <GameCard
            card={makeCard({ displayStatus: status, latestRun: status === "pending" ? null : makeCard().latestRun })}
            onOpenDrawer={vi.fn()}
            onViewScreenshot={vi.fn()}
          />
        </I18nextProvider>
      );
      expect(screen.getByText(label)).toBeInTheDocument();
      unmount();
    }
  });

  it("applies theme.agentIcons.bySlug override and custom sizePx", () => {
    const customTheme = {
      ...DEFAULT_THEME,
      agentIcons: {
        ...DEFAULT_THEME.agentIcons,
        sizePx: 48,
        bySlug: { "genshin-asia": "/api/v1/theme/assets/icons/custom-gi.png" }
      }
    };

    render(
      <I18nextProvider i18n={i18n}>
        <ThemeContext.Provider
          value={{
            theme: customTheme,
            savedTheme: customTheme,
            readOnly: false,
            configPath: "/data/theme.json",
            presets: BUILTIN_THEME_PRESETS,
            setPreviewTheme: vi.fn()
          }}
        >
          <GameCard card={makeCard()} onOpenDrawer={vi.fn()} onViewScreenshot={vi.fn()} />
        </ThemeContext.Provider>
      </I18nextProvider>
    );

    expect(screen.getByAltText("Genshin Impact")).toHaveAttribute(
      "src",
      "/api/v1/theme/assets/icons/custom-gi.png"
    );
    expect(screen.getByTestId("agent-icon")).toHaveStyle({ width: "48px", height: "48px" });
  });
});
