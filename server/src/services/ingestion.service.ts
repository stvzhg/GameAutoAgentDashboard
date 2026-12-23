import crypto from "node:crypto";
import type { Logger } from "pino";
import {
  CustomAdapterConfigSchema,
  type AdapterType,
  type CustomAdapterConfig,
  type ParseStatus,
  type RunStatus
} from "@game-dashboard/shared";
import { getAdapter } from "../adapters/registry.js";
import { getHeaderValue, type RawWebhookInput } from "../adapters/types.js";
import type { DatabaseContext } from "../db/client.js";
import {
  mapRawGameSource,
  mapRawWebhookEvent,
  type GameSourceRow
} from "../db/schema.js";
import type { AggregatorService } from "./aggregator.service.js";
import type { ScreenshotService } from "./screenshot.service.js";

const REDACTED_HEADERS = new Set(["authorization", "x-webhook-token", "cookie", "set-cookie"]);

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export function generateWebhookToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function verifyToken(provided: string, storedHash: string): boolean {
  const providedHash = hashToken(provided);
  const a = Buffer.from(providedHash, "hex");
  const b = Buffer.from(storedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function redactHeaders(
  headers: Record<string, string | string[] | undefined>
): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (REDACTED_HEADERS.has(key.toLowerCase())) {
      clean[key] = "[REDACTED]";
    } else if (value !== undefined) {
      clean[key] = value;
    }
  }
  return clean;
}

export function redactQuery(
  query: Record<string, string | string[] | undefined>
): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(query)) {
    if (key.toLowerCase() === "token" || key.toLowerCase() === "key" || key.toLowerCase() === "secret") {
      clean[key] = "[REDACTED]";
    } else if (value !== undefined) {
      clean[key] = value;
    }
  }
  return clean;
}

export function extractAuthToken(
  headers: Record<string, string | string[] | undefined>,
  query: Record<string, string | string[] | undefined>
): string | null {
  const auth = getHeaderValue(headers, "authorization");
  if (auth) {
    const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (match?.[1]) return match[1].trim();
  }

  const xToken = getHeaderValue(headers, "x-webhook-token");
  if (xToken && xToken.trim().length > 0) {
    return xToken.trim();
  }

  const queryToken = query.token;
  if (typeof queryToken === "string" && queryToken.trim().length > 0) {
    return queryToken.trim();
  }
  if (Array.isArray(queryToken) && queryToken[0]?.trim()) {
    return queryToken[0].trim();
  }

  return null;
}

function parseAdapterConfig(json: string): CustomAdapterConfig | null {
  try {
    const raw = JSON.parse(json) as unknown;
    if (!raw || typeof raw !== "object" || Object.keys(raw).length === 0) return null;
    const parsed = CustomAdapterConfigSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export interface IngestOutcome {
  statusCode: number;
  body: {
    ok: boolean;
    eventId?: string;
    runId?: string | null;
    status?: RunStatus | null;
    parseStatus?: ParseStatus;
    deduplicated?: boolean;
    error?: { code: string; message: string };
  };
}

export class IngestionService {
  constructor(
    private readonly dbCtx: DatabaseContext,
    private readonly aggregator: AggregatorService,
    private readonly screenshots: ScreenshotService,
    private readonly logger: Logger
  ) {}

  async ingestWebhook(sourceSlug: string, input: RawWebhookInput): Promise<IngestOutcome> {
    const sqlite = this.dbCtx.sqlite;
    const startMs = Date.now();
    const rawSource = sqlite
      .prepare("SELECT * FROM game_sources WHERE slug = ?")
      .get(sourceSlug) as Record<string, unknown> | undefined;

    if (!rawSource) {
      return {
        statusCode: 404,
        body: { ok: false, error: { code: "SOURCE_NOT_FOUND", message: "Webhook source not found" } }
      };
    }

    const source = mapRawGameSource(rawSource);
    if (!source.enabled) {
      return {
        statusCode: 404,
        body: { ok: false, error: { code: "SOURCE_NOT_FOUND", message: "Webhook source not found" } }
      };
    }

    const token = extractAuthToken(input.headers, input.query);
    if (!token || !verifyToken(token, source.webhookTokenHash)) {
      this.logger.warn(
        { component: "webhook", sourceSlug },
        "Rejected webhook request with missing or invalid token"
      );
      return {
        statusCode: 401,
        body: { ok: false, error: { code: "UNAUTHORIZED", message: "Invalid webhook token" } }
      };
    }

    const headerIdem = getHeaderValue(input.headers, "idempotency-key")?.trim();
    const bodyIdem =
      input.parsedBody &&
      typeof input.parsedBody === "object" &&
      !Array.isArray(input.parsedBody) &&
      typeof (input.parsedBody as Record<string, unknown>).id === "string"
        ? ((input.parsedBody as Record<string, unknown>).id as string).trim()
        : undefined;
    const idempotencyKey = headerIdem || bodyIdem || null;

    if (idempotencyKey) {
      const existingRaw = sqlite
        .prepare("SELECT * FROM raw_webhook_events WHERE source_id = ? AND idempotency_key = ?")
        .get(source.id, idempotencyKey) as Record<string, unknown> | undefined;

      if (existingRaw) {
        const existing = mapRawWebhookEvent(existingRaw);
        this.logger.info(
          { component: "webhook", sourceSlug, eventId: existing.id, idempotencyKey },
          "Deduplicated repeated webhook delivery"
        );
        return {
          statusCode: 200,
          body: {
            ok: true,
            deduplicated: true,
            eventId: existing.id,
            runId: existing.runId,
            parseStatus: existing.parseStatus as ParseStatus
          }
        };
      }
    }

    // 1. Archive immutable raw event BEFORE parsing
    const eventId = crypto.randomUUID();
    const safeHeaders = redactHeaders(input.headers);
    const safeQuery = redactQuery(input.query);

    sqlite
      .prepare(`
        INSERT INTO raw_webhook_events (id, source_id, run_id, idempotency_key, http_method, headers_json, query_json, raw_body, parse_status, parse_error, received_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        eventId,
        source.id,
        null,
        idempotencyKey,
        input.method,
        JSON.stringify(safeHeaders),
        JSON.stringify(safeQuery),
        input.rawBody,
        "pending",
        null,
        input.receivedAt
      );

    // 2. Parse, save screenshot, and aggregate
    const result = await this.parseAndApply(source, eventId, input);
    const durationMs = Date.now() - startMs;

    this.logger.info(
      {
        component: "webhook",
        sourceSlug,
        eventId,
        runId: result.runId ?? undefined,
        parseStatus: result.parseStatus,
        durationMs
      },
      "Processed incoming webhook"
    );

    return {
      statusCode: result.parseStatus === "failed" ? 202 : 200,
      body: {
        ok: true,
        eventId,
        runId: result.runId,
        status: result.status,
        parseStatus: result.parseStatus
      }
    };
  }

  async reprocessRawEvent(eventId: string): Promise<{
    ok: boolean;
    parseStatus?: ParseStatus;
    runId?: string | null;
    error?: string;
  }> {
    const sqlite = this.dbCtx.sqlite;
    const rawRow = sqlite
      .prepare("SELECT * FROM raw_webhook_events WHERE id = ?")
      .get(eventId) as Record<string, unknown> | undefined;

    if (!rawRow) {
      return { ok: false, error: "Raw event not found" };
    }
    const rawEvent = mapRawWebhookEvent(rawRow);

    const sourceRaw = sqlite
      .prepare("SELECT * FROM game_sources WHERE id = ?")
      .get(rawEvent.sourceId) as Record<string, unknown> | undefined;
    if (!sourceRaw) {
      return { ok: false, error: "Source not found" };
    }
    const source = mapRawGameSource(sourceRaw);

    let parsedBody: unknown = null;
    try {
      parsedBody = rawEvent.rawBody ? JSON.parse(rawEvent.rawBody) : null;
    } catch {
      parsedBody = null;
    }

    const input: RawWebhookInput = {
      method: rawEvent.httpMethod,
      headers: JSON.parse(rawEvent.headersJson) as Record<string, string | string[] | undefined>,
      query: JSON.parse(rawEvent.queryJson) as Record<string, string | string[] | undefined>,
      rawBody: rawEvent.rawBody,
      parsedBody,
      receivedAt: rawEvent.receivedAt
    };

    const result = await this.parseAndApply(source, eventId, input);
    return {
      ok: true,
      parseStatus: result.parseStatus,
      runId: result.runId
    };
  }

  private async parseAndApply(
    source: GameSourceRow,
    eventId: string,
    input: RawWebhookInput
  ): Promise<{ parseStatus: ParseStatus; runId: string | null; status: RunStatus | null }> {
    const sqlite = this.dbCtx.sqlite;
    try {
      const adapter = getAdapter(source.adapterType as AdapterType);
      const adapterConfig = parseAdapterConfig(source.adapterConfigJson);
      const normalized = adapter.normalize(input, adapterConfig);

      let screenshotFilename: string | null = null;
      if (normalized.screenshot?.base64) {
        screenshotFilename = await this.screenshots.saveFromBase64(normalized.screenshot.base64);
      }

      const agg = this.aggregator.applyEvent(source, normalized, screenshotFilename);
      const parseStatus: ParseStatus =
        normalized.warnings && normalized.warnings.length > 0 ? "warning" : "parsed";
      const parseError =
        normalized.warnings && normalized.warnings.length > 0
          ? normalized.warnings.join("; ")
          : null;

      sqlite
        .prepare("UPDATE raw_webhook_events SET run_id = ?, parse_status = ?, parse_error = ? WHERE id = ?")
        .run(agg.runId, parseStatus, parseError, eventId);

      return { parseStatus, runId: agg.runId, status: agg.status };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        { component: "adapter", sourceSlug: source.slug, eventId, err: message },
        "Adapter failed to parse webhook payload; raw event retained"
      );
      sqlite
        .prepare("UPDATE raw_webhook_events SET parse_status = 'failed', parse_error = ? WHERE id = ?")
        .run(message, eventId);
      return { parseStatus: "failed", runId: null, status: null };
    }
  }
}
