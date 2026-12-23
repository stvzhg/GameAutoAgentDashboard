import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import type { GameSourceDto } from "@game-dashboard/shared";
import i18n from "../locales";
import { RawPayloadsTab } from "../components/drawer/RawPayloadsTab";

const sampleSource: GameSourceDto = {
  id: "src-custom",
  slug: "custom-game",
  name: "Custom",
  gameTitle: "Custom Game",
  accountLabel: "Main",
  adapterType: "custom",
  adapterConfig: {
    mode: "jsonpath",
    fields: { status: "$.state", summary: "$.msg" },
    regexRules: [],
    statusMap: { ok: "success" }
  },
  iconUrl: null,
  accentColor: "#10B981",
  resetHourUtc: 20,
  sessionTimeoutMin: 90,
  sortOrder: 0,
  enabled: true,
  webhookUrl: "http://localhost:3000/api/v1/webhooks/custom-game",
  createdAt: "2026-12-23T00:00:00.000Z"
};

describe("RawPayloadsTab & Parser Lab", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    vi.restoreAllMocks();
  });

  it("displays raw event, runs dry-run Test Rule preview, and calls Reprocess", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes("/raw-events?")) {
        return {
          ok: true,
          json: async () => ({
            events: [
              {
                id: "evt-1",
                sourceId: "src-custom",
                runId: null,
                idempotencyKey: null,
                httpMethod: "POST",
                headers: {},
                query: {},
                rawBody: JSON.stringify({ state: "ok", msg: "Daily clear" }),
                parseStatus: "parsed",
                parseError: null,
                receivedAt: "2026-12-23T10:00:00.000Z"
              }
            ]
          })
        };
      }
      if (url.endsWith("/test-parse") && init?.method === "POST") {
        return {
          ok: true,
          json: async () => ({
            normalized: {
              kind: "run_snapshot",
              occurredAt: "2026-12-23T10:00:00.000Z",
              status: "success",
              summary: "Daily clear"
            },
            trace: [{ step: "field:status", path: "$.state", matched: true, value: "ok" }],
            warnings: []
          })
        };
      }
      if (url.endsWith("/reprocess") && init?.method === "POST") {
        return {
          ok: true,
          json: async () => ({ ok: true, parseStatus: "parsed", runId: "run-9" })
        };
      }
      return { ok: true, json: async () => ({ source: sampleSource }) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <RawPayloadsTab source={sampleSource} />
        </I18nextProvider>
      </QueryClientProvider>
    );

    expect(await screen.findByText(/Daily clear/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Test Rule/i }));
    expect(await screen.findByTestId("parser-lab-preview")).toHaveTextContent("field:status");

    await user.click(screen.getByRole("button", { name: "Reprocess" }));
    expect(await screen.findByText(/Reprocessed \(parsed\)/i)).toBeInTheDocument();
  });
});
