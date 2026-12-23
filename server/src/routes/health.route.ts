import type { FastifyInstance } from "fastify";
import type { DatabaseContext } from "../db/client.js";

export function registerHealthRoutes(app: FastifyInstance, dbCtx: DatabaseContext): void {
  app.get("/api/v1/health", async (_request, reply) => {
    try {
      dbCtx.sqlite.prepare("SELECT 1").get();
      return { status: "ok", db: "ok", timestamp: new Date().toISOString() };
    } catch (err) {
      return reply.code(503).send({
        status: "error",
        db: "error",
        message: err instanceof Error ? err.message : String(err)
      });
    }
  });
}
