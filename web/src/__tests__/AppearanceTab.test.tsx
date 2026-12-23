import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { BUILTIN_THEME_PRESETS, DEFAULT_THEME } from "@game-dashboard/shared";
import i18n from "../locales";
import { ThemeContext } from "../theme/ThemeProvider";
import { AppearanceTab } from "../components/settings/AppearanceTab";

function renderAppearance(options: { readOnly?: boolean; setPreviewTheme?: ReturnType<typeof vi.fn> } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const setPreviewTheme = options.setPreviewTheme ?? vi.fn();

  return {
    setPreviewTheme,
    ...render(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <ThemeContext.Provider
            value={{
              theme: DEFAULT_THEME,
              savedTheme: DEFAULT_THEME,
              readOnly: options.readOnly ?? false,
              configPath: "/data/theme.json",
              presets: BUILTIN_THEME_PRESETS,
              setPreviewTheme
            }}
          >
            <AppearanceTab />
          </ThemeContext.Provider>
        </I18nextProvider>
      </QueryClientProvider>
    )
  };
}

describe("AppearanceTab", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    vi.restoreAllMocks();
  });

  it("previews preset changes, switches background modes, and saves via PUT /api/v1/settings/theme", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        theme: BUILTIN_THEME_PRESETS["cyber-neon"],
        configPath: "/data/theme.json",
        readOnly: false,
        presets: BUILTIN_THEME_PRESETS
      })
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    const { setPreviewTheme } = renderAppearance();

    await user.click(screen.getByRole("button", { name: "Cyber Neon" }));
    expect(setPreviewTheme).toHaveBeenCalledWith(
      expect.objectContaining({ preset: "cyber-neon" })
    );

    await user.click(screen.getByRole("button", { name: "Image" }));
    expect(screen.getByText("Image URL or Uploaded Path")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "HTML Animation" }));
    expect(screen.getByText(/sandboxed iframe/i)).toBeInTheDocument();

    expect(screen.getByText("Agent & Game Icons")).toBeInTheDocument();
    expect(screen.getByLabelText("OneDragon")).toHaveValue("/icons/games/zzz.svg");
    expect(screen.getByLabelText("BetterGI")).toHaveValue("/icons/games/genshin.svg");
    expect(screen.getByLabelText("MaaEnd / MXU")).toHaveValue("/icons/games/endfield.svg");

    await user.click(screen.getByRole("button", { name: "Save Theme" }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/settings/theme",
      expect.objectContaining({ method: "PUT" })
    );
    expect(await screen.findByText(/Theme saved to \/data\/theme\.json/i)).toBeInTheDocument();
  });

  it("shows read-only banner and disables Save when theme config is read-only", () => {
    renderAppearance({ readOnly: true });
    expect(screen.getByTestId("theme-readonly-banner")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save Theme" })).toBeDisabled();
  });
});
