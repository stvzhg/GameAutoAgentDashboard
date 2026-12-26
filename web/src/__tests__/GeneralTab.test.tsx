import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, it, vi } from "vitest";
import i18n, { formatRunTimestamp, setAppTimezone } from "../locales";
import { GeneralTab } from "../components/settings/GeneralTab";

describe("GeneralTab & timezone formatting", () => {
  afterEach(() => {
    setAppTimezone("auto");
    vi.restoreAllMocks();
  });

  it("formats run timestamps according to the configured display timezone", () => {
    const iso = "2026-12-24T00:15:00.000Z";
    const utcStr = formatRunTimestamp(iso, "en", "UTC");
    const shanghaiStr = formatRunTimestamp(iso, "en", "Asia/Shanghai");
    expect(utcStr).not.toBe(shanghaiStr);
    expect(utcStr).toContain("12:15");
    expect(shanghaiStr).toContain("08:15");

    setAppTimezone("Asia/Tokyo");
    const tokyoStr = formatRunTimestamp(iso, "en");
    expect(tokyoStr).toContain("09:15");
  });

  it("renders timezone selector and persists updated timezone via PATCH /api/v1/settings", async () => {
    let savedTimezone = "auto";
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/v1/settings") && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify({
            settings: {
              locale: "en",
              timezone: savedTimezone,
              historyDays: 7,
              retentionScreenshotDays: 30,
              retentionRawEventDays: 60
            }
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.endsWith("/api/v1/settings") && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as { timezone: string };
        savedTimezone = body.timezone;
        return new Response(
          JSON.stringify({
            settings: {
              locale: "en",
              timezone: savedTimezone,
              historyDays: 7,
              retentionScreenshotDays: 30,
              retentionRawEventDays: 60
            }
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response("{}", { status: 404 });
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <GeneralTab />
        </I18nextProvider>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    const tzSelect = await screen.findByLabelText("Display Timezone");
    fireEvent.change(tzSelect, { target: { value: "Asia/Shanghai" } });
    fireEvent.click(screen.getByRole("button", { name: /save preferences/i }));

    await waitFor(() => {
      expect(savedTimezone).toBe("Asia/Shanghai");
    });
  });
});
