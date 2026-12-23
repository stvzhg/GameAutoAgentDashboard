import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import {
  CreateSourceSchema,
  UpdateSourceSchema,
  type AdapterType,
  type CustomAdapterConfig,
  type GameSourceDto,
  type ParseStatus,
  type RawEventDto
} from "@game-dashboard/shared";
import type { ServerConfig } from "../config.js";
import type { DatabaseContext } from "../db/client.js";
import {
  mapRawExecutionRun,
  mapRawExecutionTask,
  mapRawGameSource,
  mapRawWebhookEvent,
  type GameSourceRow
} from "../db/schema.js";
import { mapRunRow } from "../services/aggregator.service.js";
import { generateWebhookToken, hashToken } from "../services/ingestion.service.js";
import type { SseService } from "../services/sse.service.js";

export function mapSourceRow(row: GameSourceRow, baseUrl: string): GameSourceDto {
  let adapterConfig: CustomAdapterConfig | null = null;
  try {
    const parsed = JSON.parse(row.adapterConfigJson) as object;
    if (parsed && Object.keys(parsed).length > 0) {
      adapterConfig = parsed as CustomAdapterConfig;
    }
  } catch {
    adapterConfig = null;
  }

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    gameTitle: row.gameTitle,
    accountLabel: row.accountLabel,
    adapterType: row.adapterType as AdapterType,
    adapterConfig,
    iconUrl: row.iconUrl,
    accentColor: row.accentColor,
    resetHourUtc: row.resetHourUtc,
    sessionTimeoutMin: row.sessionTimeoutMin,
    sortOrder: row.sortOrder,
    enabled: row.enabled,
    webhookUrl: `${baseUrl}/api/v1/webhooks/${row.slug}`,
    createdAt: row.createdAt
  };
}

export function registerSourceRoutes(
  app: FastifyInstance,
  dbCtx: DatabaseContext,
  config: ServerConfig,
  sse: SseService
): void {
  const sqlite = dbCtx.sqlite;

  app.get("/api/v1/sources", async () => {
    const rows = sqlite
      .prepare("SELECT * FROM game_sources ORDER BY sort_order ASC, created_at ASC")
      .all() as Array<Record<string, unknown>>;
    return {
      sources: rows.map((r) => mapSourceRow(mapRawGameSource(r), config.baseUrl))
    };
  });

  app.post("/api/v1/sources", async (request, reply) => {
    const parsed = CreateSourceSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: "INVALID_INPUT", message: "Invalid source payload", details: parsed.error.issues }
      });
    }

    const input = parsed.data;
    const existing = sqlite
      .prepare("SELECT id FROM game_sources WHERE slug = ?")
      .get(input.slug) as Record<string, unknown> | undefined;
    if (existing) {
      return reply.code(409).send({
        error: { code: "SLUG_EXISTS", message: `Source slug "${input.slug}" already exists` }
      });
    }

    const token = generateWebhookToken();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    sqlite
      .prepare(`
        INSERT INTO game_sources (id, slug, name, game_title, account_label, adapter_type, adapter_config_json, webhook_token_hash, icon_url, accent_color, reset_hour_utc, session_timeout_min, sort_order, enabled, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        input.slug,
        input.name,
        input.gameTitle,
        input.accountLabel,
        input.adapterType,
        JSON.stringify(input.adapterConfig ?? {}),
        hashToken(token),
        input.iconUrl ?? null,
        input.accentColor,
        input.resetHourUtc,
        input.sessionTimeoutMin,
        input.sortOrder,
        input.enabled ? 1 : 0,
        now
      );

    const raw = sqlite
      .prepare("SELECT * FROM game_sources WHERE id = ?")
      .get(id) as Record<string, unknown>;
    const dto = mapSourceRow(mapRawGameSource(raw), config.baseUrl);
    sse.broadcast({ type: "source.updated", sourceId: id, timestamp: now });

    return reply.code(201).send({
      source: dto,
      webhookToken: token,
      webhookUrlWithToken: `${dto.webhookUrl}?token=${encodeURIComponent(token)}`
    });
  });

  app.patch<{ Params: { id: string } }>("/api/v1/sources/:id", async (request, reply) => {
    const rawExisting = sqlite
      .prepare("SELECT * FROM game_sources WHERE id = ?")
      .get(request.params.id) as Record<string, unknown> | undefined;
    if (!rawExisting) {
      return reply.code(404).send({
        error: { code: "NOT_FOUND", message: "Source not found" }
      });
    }
    const existing = mapRawGameSource(rawExisting);

    const parsed = UpdateSourceSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: "INVALID_INPUT", message: "Invalid update payload", details: parsed.error.issues }
      });
    }

    const patch = parsed.data;
    sqlite
      .prepare(`
        UPDATE game_sources
        SET name = ?, game_title = ?, account_label = ?, adapter_type = ?, adapter_config_json = ?, icon_url = ?, accent_color = ?, reset_hour_utc = ?, session_timeout_min = ?, sort_order = ?, enabled = ?
        WHERE id = ?
      `)
      .run(
        patch.name ?? existing.name,
        patch.gameTitle ?? existing.gameTitle,
        patch.accountLabel ?? existing.accountLabel,
        patch.adapterType ?? existing.adapterType,
        patch.adapterConfig !== undefined
          ? JSON.stringify(patch.adapterConfig)
          : existing.adapterConfigJson,
        patch.iconUrl !== undefined ? patch.iconUrl : existing.iconUrl,
        patch.accentColor ?? existing.accentColor,
        patch.resetHourUtc ?? existing.resetHourUtc,
        patch.sessionTimeoutMin ?? existing.sessionTimeoutMin,
        patch.sortOrder ?? existing.sortOrder,
        (patch.enabled ?? existing.enabled) ? 1 : 0,
        existing.id
      );

    const updatedRaw = sqlite
      .prepare("SELECT * FROM game_sources WHERE id = ?")
      .get(existing.id) as Record<string, unknown>;
    sse.broadcast({ type: "source.updated", sourceId: existing.id, timestamp: new Date().toISOString() });
    return { source: mapSourceRow(mapRawGameSource(updatedRaw), config.baseUrl) };
  });

  app.delete<{ Params: { id: string } }>("/api/v1/sources/:id", async (request, reply) => {
    const existing = sqlite
      .prepare("SELECT id FROM game_sources WHERE id = ?")
      .get(request.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      return reply.code(404).send({
        error: { code: "NOT_FOUND", message: "Source not found" }
      });
    }
    sqlite.prepare("DELETE FROM game_sources WHERE id = ?").run(request.params.id);
    sse.broadcast({ type: "source.updated", sourceId: request.params.id, timestamp: new Date().toISOString() });
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>("/api/v1/sources/:id/rotate-token", async (request, reply) => {
    const rawExisting = sqlite
      .prepare("SELECT * FROM game_sources WHERE id = ?")
      .get(request.params.id) as Record<string, unknown> | undefined;
    if (!rawExisting) {
      return reply.code(404).send({
        error: { code: "NOT_FOUND", message: "Source not found" }
      });
    }
    const existing = mapRawGameSource(rawExisting);
    const token = generateWebhookToken();
    sqlite
      .prepare("UPDATE game_sources SET webhook_token_hash = ? WHERE id = ?")
      .run(hashToken(token), existing.id);
    const dto = mapSourceRow(existing, config.baseUrl);
    return {
      source: dto,
      webhookToken: token,
      webhookUrlWithToken: `${dto.webhookUrl}?token=${encodeURIComponent(token)}`
    };
  });

  app.get<{
    Params: { id: string };
    Querystring: { limit?: string; offset?: string; status?: string };
  }>("/api/v1/sources/:id/runs", async (request, reply) => {
    const existing = sqlite
      .prepare("SELECT id FROM game_sources WHERE id = ?")
      .get(request.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      return reply.code(404).send({
        error: { code: "NOT_FOUND", message: "Source not found" }
      });
    }
    const limit = Math.min(Math.max(Number.parseInt(request.query.limit ?? "30", 10) || 30, 1), 200);
    const offset = Math.max(Number.parseInt(request.query.offset ?? "0", 10) || 0, 0);

    let rows = (
      sqlite
        .prepare("SELECT * FROM execution_runs WHERE source_id = ? ORDER BY created_at DESC")
        .all(request.params.id) as Array<Record<string, unknown>>
    ).map(mapRawExecutionRun);

    if (request.query.status) {
      rows = rows.filter((r) => r.status === request.query.status);
    }

    const total = rows.length;
    const page = rows.slice(offset, offset + limit);
    const runs = page.map((r) => {
      const tasks = (
        sqlite
          .prepare("SELECT * FROM execution_tasks WHERE run_id = ? ORDER BY order_index ASC")
          .all(r.id) as Array<Record<string, unknown>>
      ).map(mapRawExecutionTask);
      return mapRunRow(r, tasks);
    });

    return { total, limit, offset, runs };
  });

  app.get<{
    Params: { id: string };
    Querystring: { limit?: string };
  }>("/api/v1/sources/:id/raw-events", async (request, reply) => {
    const existing = sqlite
      .prepare("SELECT id FROM game_sources WHERE id = ?")
      .get(request.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      return reply.code(404).send({
        error: { code: "NOT_FOUND", message: "Source not found" }
      });
    }
    const limit = Math.min(Math.max(Number.parseInt(request.query.limit ?? "50", 10) || 50, 1), 200);
    const rows = (
      sqlite
        .prepare("SELECT * FROM raw_webhook_events WHERE source_id = ? ORDER BY received_at DESC LIMIT ?")
        .all(request.params.id, limit) as Array<Record<string, unknown>>
    ).map(mapRawWebhookEvent);

    const events: RawEventDto[] = rows.map((r) => ({
      id: r.id,
      sourceId: r.sourceId,
      runId: r.runId,
      idempotencyKey: r.idempotencyKey,
      httpMethod: r.httpMethod,
      headers: JSON.parse(r.headersJson) as Record<string, unknown>,
      query: JSON.parse(r.queryJson) as Record<string, unknown>,
      rawBody: r.rawBody,
      parseStatus: r.parseStatus as ParseStatus,
      parseError: r.parseError,
      receivedAt: r.receivedAt
    }));

    return { events };
  });
}
