import type { FastifyInstance } from "fastify";
import type { RawWebhookInput } from "../adapters/types.js";
import type { IngestionService } from "../services/ingestion.service.js";

function serializeRawBody(body: unknown): string {
  if (typeof body === "string") return body;
  if (body === undefined || body === null) return "";
  if (Buffer.isBuffer(body)) return body.toString("utf8");
  try {
    return JSON.stringify(body);
  } catch {
    return String(body);
  }
}

export function registerWebhookRoutes(
  app: FastifyInstance,
  ingestion: IngestionService
): void {
  const handler = async (
    request: {
      params: { sourceSlug: string };
      method: string;
      headers: Record<string, string | string[] | undefined>;
      query: Record<string, string | string[] | undefined>;
      body: unknown;
      rawBodyString?: string;
    },
    reply: { code: (c: number) => { send: (b: unknown) => unknown } }
  ) => {
    const rawBody = request.rawBodyString ?? serializeRawBody(request.body);
    let parsedBody: unknown = request.body;

    if (typeof request.body === "string" && request.body.trim().length > 0) {
      try {
        parsedBody = JSON.parse(request.body);
      } catch {
        parsedBody = null;
      }
    }

    const input: RawWebhookInput = {
      method: request.method,
      headers: request.headers,
      query: request.query ?? {},
      rawBody,
      parsedBody: request.method === "GET" ? null : parsedBody,
      receivedAt: new Date().toISOString()
    };

    const outcome = await ingestion.ingestWebhook(request.params.sourceSlug, input);
    return reply.code(outcome.statusCode).send(outcome.body);
  };

  app.post<{
    Params: { sourceSlug: string };
    Querystring: Record<string, string | string[] | undefined>;
  }>("/api/v1/webhooks/:sourceSlug", handler);

  app.get<{
    Params: { sourceSlug: string };
    Querystring: Record<string, string | string[] | undefined>;
  }>("/api/v1/webhooks/:sourceSlug", handler);
}
