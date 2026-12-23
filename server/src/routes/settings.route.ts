import fs from "node:fs";
import type { FastifyInstance } from "fastify";
import { AppSettingsSchema } from "@game-dashboard/shared";
import type { SettingsService } from "../services/settings.service.js";
import type { ThemeAssetType, ThemeService } from "../services/theme.service.js";

export function registerSettingsRoutes(
  app: FastifyInstance,
  settings: SettingsService,
  themes: ThemeService
): void {
  app.get("/api/v1/settings", async () => {
    return { settings: settings.getAppSettings() };
  });

  app.patch("/api/v1/settings", async (request, reply) => {
    const parsed = AppSettingsSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: "INVALID_SETTINGS", message: "Invalid settings", details: parsed.error.issues }
      });
    }
    return { settings: settings.updateAppSettings(parsed.data) };
  });

  app.get("/api/v1/settings/theme", async () => {
    return themes.getThemeResponse();
  });

  app.put("/api/v1/settings/theme", async (request, reply) => {
    const result = themes.saveTheme(request.body);
    if (!result.ok) {
      const status = result.code === "THEME_READ_ONLY" ? 409 : 400;
      return reply.code(status).send({
        error: { code: result.code, message: result.message }
      });
    }
    return result.response;
  });

  app.post("/api/v1/theme/assets/upload", async (request, reply) => {
    const part = await request.file();
    if (!part) {
      return reply.code(400).send({
        error: { code: "NO_FILE", message: "Multipart file field is required" }
      });
    }

    const rawTypeField = part.fields.type;
    const rawType =
      rawTypeField && !Array.isArray(rawTypeField) && "value" in rawTypeField
        ? String(rawTypeField.value)
        : "backgrounds";

    if (rawType !== "backgrounds" && rawType !== "fonts" && rawType !== "icons") {
      return reply.code(400).send({
        error: { code: "INVALID_ASSET_TYPE", message: 'type must be "backgrounds", "fonts", or "icons"' }
      });
    }

    const buffer = await part.toBuffer();
    const saved = themes.saveAsset(rawType as ThemeAssetType, part.filename, buffer);
    if (!saved.ok) {
      return reply.code(400).send({
        error: { code: "UPLOAD_REJECTED", message: saved.message }
      });
    }
    return reply.code(201).send(saved);
  });

  app.get<{ Params: { type: string; filename: string } }>(
    "/api/v1/theme/assets/:type/:filename",
    async (request, reply) => {
      const { type, filename } = request.params;
      if (type !== "backgrounds" && type !== "fonts" && type !== "icons") {
        return reply.code(404).send({
          error: { code: "NOT_FOUND", message: "Asset type not found" }
        });
      }
      const resolved = themes.resolveAsset(type as ThemeAssetType, filename);
      if (!resolved) {
        return reply.code(404).send({
          error: { code: "NOT_FOUND", message: "Asset not found" }
        });
      }
      const stream = fs.createReadStream(resolved.filePath);
      if (resolved.contentType === "image/svg+xml") {
        reply.header("Content-Security-Policy", "sandbox");
      }
      return reply
        .header("Content-Type", resolved.contentType)
        .header("X-Content-Type-Options", "nosniff")
        .header("Cache-Control", "public, max-age=86400")
        .send(stream);
    }
  );
}
