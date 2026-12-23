import type { FastifyInstance } from "fastify";
import { CustomAdapterConfigSchema } from "@game-dashboard/shared";
import { dryRunCustomAdapter } from "../adapters/custom.adapter.js";
import type { DatabaseContext } from "../db/client.js";
import { mapRawWebhookEvent } from "../db/schema.js";
import type { IngestionService } from "../services/ingestion.service.js";

export function registerRawEventRoutes(
  app: FastifyInstance,
  dbCtx: DatabaseContext,
  ingestion: IngestionService
): void {
  app.post<{ Params: { eventId: string } }>(
    "/api/v1/raw-events/:eventId/test-parse",
    async (request, reply) => {
      const rawRow = dbCtx.sqlite
        .prepare("SELECT * FROM raw_webhook_events WHERE id = ?")
        .get(request.params.eventId) as Record<string, unknown> | undefined;
      if (!rawRow) {
        return reply.code(404).send({
          error: { code: "NOT_FOUND", message: "Raw webhook event not found" }
        });
      }
      const rawEvent = mapRawWebhookEvent(rawRow);

      const parsedConfig = CustomAdapterConfigSchema.safeParse(request.body);
      if (!parsedConfig.success) {
        return reply.code(400).send({
          error: {
            code: "INVALID_RULE",
            message: "Invalid custom adapter configuration",
            details: parsedConfig.error.issues
          }
        });
      }

      let parsedBody: unknown = null;
      try {
        parsedBody = rawEvent.rawBody ? JSON.parse(rawEvent.rawBody) : null;
      } catch {
        parsedBody = null;
      }

      const result = dryRunCustomAdapter(
        {
          method: rawEvent.httpMethod,
          headers: JSON.parse(rawEvent.headersJson) as Record<string, string | string[] | undefined>,
          query: JSON.parse(rawEvent.queryJson) as Record<string, string | string[] | undefined>,
          rawBody: rawEvent.rawBody,
          parsedBody,
          receivedAt: rawEvent.receivedAt
        },
        parsedConfig.data
      );

      return result;
    }
  );

  app.post<{ Params: { eventId: string } }>(
    "/api/v1/raw-events/:eventId/reprocess",
    async (request, reply) => {
      const result = await ingestion.reprocessRawEvent(request.params.eventId);
      if (!result.ok) {
        return reply.code(404).send({
          error: { code: "NOT_FOUND", message: result.error ?? "Event not found" }
        });
      }
      return result;
    }
  );
}
