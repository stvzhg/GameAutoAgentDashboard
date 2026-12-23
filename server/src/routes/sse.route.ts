import type { FastifyInstance } from "fastify";
import type { SseService } from "../services/sse.service.js";

export function registerSseRoutes(app: FastifyInstance, sse: SseService): void {
  app.get("/api/v1/events/stream", async (request, reply) => {
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no"
    });
    reply.raw.flushHeaders?.();

    const remove = sse.addClient(reply.raw);
    request.raw.on("close", () => {
      remove();
    });

    return reply;
  });
}
