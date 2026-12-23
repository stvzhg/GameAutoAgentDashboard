import { describe, expect, it } from "vitest";
import { genericAdapter } from "../generic.adapter.js";
import type { RawWebhookInput } from "../types.js";

function makeInput(overrides: Partial<RawWebhookInput> = {}): RawWebhookInput {
  return {
    method: "POST",
    headers: { "content-type": "application/json" },
    query: {},
    rawBody: "",
    parsedBody: null,
    receivedAt: "2026-12-23T08:00:00.000Z",
    ...overrides
  };
}

describe("genericAdapter", () => {
  it("normalizes canonical JSON payload with tasks, metrics, duration, and screenshot URL", () => {
    const body = {
      eventId: "evt-gen-1",
      runId: "run-gen-1",
      timestamp: 1798012800,
      status: "partial",
      summary: "Daily done with warning",
      durationSec: 185,
      metrics: { resin: "40/200", mora: 125000, ignoredObj: { a: 1 } },
      screenshot: "https://example.com/shot.png",
      tasks: [
        { name: "Commissions", status: "ok", detail: "4/4" },
        { name: "Domain", status: "failed", error: "Timeout" },
        { name: "Boss", status: "skipped" },
        { name: "Abyss", status: "warning" },
        { name: "Expedition", status: "running" },
        { title: "Fallback Name", status: "done" },
        { status: "ok" } // missing name/title => ignored
      ]
    };

    const res = genericAdapter.normalize(
      makeInput({ parsedBody: body, rawBody: JSON.stringify(body) })
    );

    expect(res.kind).toBe("run_snapshot");
    expect(res.externalEventId).toBe("evt-gen-1");
    expect(res.externalRunId).toBe("run-gen-1");
    expect(res.status).toBe("partial");
    expect(res.durationSec).toBe(185);
    expect(res.metrics).toEqual({ resin: "40/200", mora: 125000 });
    expect(res.screenshot).toEqual({ url: "https://example.com/shot.png" });
    expect(res.tasks).toHaveLength(6);
    expect(res.tasks?.[1]?.errorMessage).toBe("Timeout");
    expect(res.tasks?.[2]?.status).toBe("skipped");
    expect(res.tasks?.[3]?.status).toBe("warning");
    expect(res.tasks?.[4]?.status).toBe("running");
  });

  it("infers run status from tasks or error field and handles base64 screenshot", () => {
    const partial = genericAdapter.normalize(
      makeInput({
        parsedBody: {
          tasks: [
            { name: "A", status: "success" },
            { name: "B", status: "fail" }
          ],
          image: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ"
        }
      })
    );
    expect(partial.status).toBe("partial");
    expect(partial.screenshot?.base64).toContain("iVBOR");

    const allFailed = genericAdapter.normalize(
      makeInput({
        parsedBody: { tasks: [{ name: "Only", status: "error" }] }
      })
    );
    expect(allFailed.status).toBe("failed");

    const withError = genericAdapter.normalize(
      makeInput({ parsedBody: { errorMessage: "Boom" } })
    );
    expect(withError.status).toBe("failed");
    expect(withError.errorMessage).toBe("Boom");

    const canceled = genericAdapter.normalize(
      makeInput({ parsedBody: { status: "cancelled" } })
    );
    expect(canceled.status).toBe("canceled");

    const running = genericAdapter.normalize(
      makeInput({ parsedBody: { status: "started" } })
    );
    expect(running.status).toBe("running");

    const unknown = genericAdapter.normalize(
      makeInput({ parsedBody: { status: "mystery_state" } })
    );
    expect(unknown.status).toBe("unknown");
  });

  it("handles plain text payloads and GET query parameters", () => {
    const okText = genericAdapter.normalize(
      makeInput({ rawBody: "All dailies finished", parsedBody: null })
    );
    expect(okText.status).toBe("success");
    expect(okText.summary).toBe("All dailies finished");

    const errText = genericAdapter.normalize(
      makeInput({ rawBody: "Script failed with error 500", parsedBody: null })
    );
    expect(errText.status).toBe("failed");
    expect(errText.errorMessage).toContain("error 500");

    const emptyText = genericAdapter.normalize(makeInput({ rawBody: "   ", parsedBody: null }));
    expect(emptyText.summary).toBe("Generic webhook received");

    const queryOk = genericAdapter.normalize(
      makeInput({
        method: "GET",
        query: { task: "daily_check", status: "ok" },
        parsedBody: null
      })
    );
    expect(queryOk.status).toBe("success");
    expect(queryOk.tasks?.[0]?.name).toBe("daily_check");

    const queryErr = genericAdapter.normalize(
      makeInput({
        method: "GET",
        query: { task: "raid", error: "disconnect" },
        parsedBody: null
      })
    );
    expect(queryErr.status).toBe("failed");
    expect(queryErr.errorMessage).toBe("disconnect");
    expect(queryErr.tasks?.[0]?.status).toBe("failed");
  });
});
