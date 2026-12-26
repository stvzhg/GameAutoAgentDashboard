import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp, type AppContext } from "../app.js";

describe("webhooks integration", () => {
  let tmpDir: string;
  let ctx: AppContext;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ga-webhooks-"));
    ctx = await buildApp({
      dataDir: tmpDir,
      nodeEnv: "test",
      enableStdoutLogs: false,
      disableTimers: true
    });
  });

  afterEach(async () => {
    await ctx.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function createSource(slug: string, adapterType: string) {
    const res = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/sources",
      payload: {
        slug,
        name: slug,
        gameTitle: "Test Game",
        accountLabel: "Main",
        adapterType
      }
    });
    expect(res.statusCode).toBe(201);
    return res.json() as {
      source: { id: string; slug: string };
      webhookToken: string;
    };
  }

  it("enforces token auth across Bearer, X-Webhook-Token, and query ?token= while redacting secrets", async () => {
    const { source, webhookToken } = await createSource("maaend-test", "maaend");

    const unauth = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/webhooks/maaend-test?task=daily&status=success"
    });
    expect(unauth.statusCode).toBe(401);

    const byQuery = await ctx.app.inject({
      method: "GET",
      url: `/api/v1/webhooks/maaend-test?token=${webhookToken}&task=login&status=success`
    });
    expect(byQuery.statusCode).toBe(200);

    const byHeader = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/webhooks/maaend-test",
      headers: { "x-webhook-token": webhookToken, "idempotency-key": "idem-1" },
      payload: { text: "Base collect succeeded" }
    });
    expect(byHeader.statusCode).toBe(200);

    const byBearer = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/webhooks/maaend-test",
      headers: { authorization: `Bearer ${webhookToken}`, "idempotency-key": "idem-1" },
      payload: { text: "Base collect succeeded" }
    });
    expect(byBearer.statusCode).toBe(200);
    expect(byBearer.json().deduplicated).toBe(true);

    // Ensure token was redacted in raw_webhook_events
    const rawRes = await ctx.app.inject({
      method: "GET",
      url: `/api/v1/sources/${source.id}/raw-events`
    });
    expect(rawRes.statusCode).toBe(200);
    const serialized = JSON.stringify(rawRes.json());
    expect(serialized).not.toContain(webhookToken);
    expect(serialized).toContain("[REDACTED]");
  });

  it("archives unparseable payloads verbatim and allows reprocessing after rule update", async () => {
    const { source, webhookToken } = await createSource("bgi-test", "bettergi");

    const bad = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/webhooks/bgi-test",
      headers: {
        authorization: `Bearer ${webhookToken}`,
        "content-type": "application/json"
      },
      payload: "not-valid-json"
    });
    expect(bad.statusCode).toBe(202);
    expect(bad.json().parseStatus).toBe("failed");

    const eventId = bad.json().eventId as string;
    const rawRes = await ctx.app.inject({
      method: "GET",
      url: `/api/v1/sources/${source.id}/raw-events`
    });
    expect(rawRes.json().events[0].rawBody).toBe("not-valid-json");

    // Switch adapter to generic and reprocess
    await ctx.app.inject({
      method: "PATCH",
      url: `/api/v1/sources/${source.id}`,
      payload: { adapterType: "generic" }
    });

    const reprocess = await ctx.app.inject({
      method: "POST",
      url: `/api/v1/raw-events/${eventId}/reprocess`
    });
    expect(reprocess.statusCode).toBe(200);
    expect(reprocess.json().parseStatus).toBe("parsed");
  });

  it("supports end-to-end dashboard summary and health endpoint", async () => {
    const { webhookToken } = await createSource("zzz-main", "onedragon");
    await ctx.app.inject({
      method: "POST",
      url: "/api/v1/webhooks/zzz-main",
      headers: { authorization: `Bearer ${webhookToken}` },
      payload: {
        title: "绝区零一条龙 - 运行完成",
        content: "执行成功：每日咖啡、刮刮卡\n当前电量：180/240"
      }
    });

    const health = await ctx.app.inject({ method: "GET", url: "/api/v1/health" });
    expect(health.statusCode).toBe(200);
    expect(health.json().db).toBe("ok");

    const dash = await ctx.app.inject({ method: "GET", url: "/api/v1/dashboard" });
    expect(dash.statusCode).toBe(200);
    const body = dash.json();
    expect(body.kpis.totalSources).toBe(1);
    expect(body.kpis.passedToday).toBe(1);
    expect(body.cards[0].latestRun.tasks).toHaveLength(2);
    expect(body.cards[0].history).toHaveLength(7);

    // Display timezone setting persistence & validation
    const patchOk = await ctx.app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      payload: { timezone: "Asia/Shanghai" }
    });
    expect(patchOk.statusCode).toBe(200);
    expect(patchOk.json().settings.timezone).toBe("Asia/Shanghai");

    const patchBad = await ctx.app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      payload: { timezone: "NotA/Timezone" }
    });
    expect(patchBad.statusCode).toBe(400);
  });

  it("serves built SPA index.html for non-API routes while returning JSON 404 for unknown /api/* routes", async () => {
    const fakeDist = path.join(tmpDir, "web-dist");
    fs.mkdirSync(fakeDist, { recursive: true });
    fs.writeFileSync(path.join(fakeDist, "index.html"), "<!doctype html><html><body>SPA</body></html>");

    const spaCtx = await buildApp({
      dataDir: path.join(tmpDir, "spa-data"),
      nodeEnv: "test",
      enableStdoutLogs: false,
      disableTimers: true,
      webDistDir: fakeDist
    });

    try {
      const root = await spaCtx.app.inject({ method: "GET", url: "/" });
      expect(root.statusCode).toBe(200);
      expect(root.body).toContain("SPA");

      const apiMiss = await spaCtx.app.inject({ method: "GET", url: "/api/v1/does-not-exist" });
      expect(apiMiss.statusCode).toBe(404);
      expect(apiMiss.json().error.code).toBe("NOT_FOUND");
    } finally {
      await spaCtx.app.close();
    }
  });
});
