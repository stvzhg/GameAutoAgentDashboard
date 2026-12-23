import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import i18n from "../locales";
import { LogsTab } from "../components/settings/LogsTab";

describe("LogsTab", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    vi.restoreAllMocks();
  });

  it("renders default 30-day retention, updates logging config live, and displays log entries", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === "/api/v1/settings/logging" && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        return { ok: true, json: async () => ({ logging: body }) };
      }
      if (url === "/api/v1/settings/logging") {
        return {
          ok: true,
          json: async () => ({
            logging: {
              level: "info",
              retentionDays: 30,
              rotationFrequency: "daily",
              maxFileSizeMb: 20,
              compressRotated: true
            }
          })
        };
      }
      if (url === "/api/v1/logs/files") {
        return {
          ok: true,
          json: async () => ({
            files: [
              {
                filename: "app.2026-12-23.log",
                sizeBytes: 2048,
                modifiedAt: "2026-12-23T10:00:00.000Z",
                compressed: false,
                active: true
              }
            ]
          })
        };
      }
      return {
        ok: true,
        json: async () => ({
          file: "app.2026-12-23.log",
          entries: [
            {
              time: "2026-12-23T10:00:00.000Z",
              level: "error",
              component: "webhook",
              sourceSlug: "bgi-asia",
              msg: "Adapter parse failed"
            }
          ]
        })
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const onInspectSource = vi.fn();
    const user = userEvent.setup();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <LogsTab onInspectSource={onInspectSource} />
        </I18nextProvider>
      </QueryClientProvider>
    );

    const retentionInput = await screen.findByLabelText("Retention (Days)");
    expect(retentionInput).toHaveValue(30);

    expect(await screen.findByText("Adapter parse failed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /bgi-asia/i }));
    expect(onInspectSource).toHaveBeenCalledWith("bgi-asia");

    await user.clear(retentionInput);
    await user.type(retentionInput, "14");
    await user.click(screen.getByRole("button", { name: "Apply Logging Settings" }));

    expect(await screen.findByText(/updated live/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/settings/logging",
      expect.objectContaining({
        method: "PATCH",
        body: expect.stringContaining('"retentionDays":14')
      })
    );
  });
});
