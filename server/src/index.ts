import { buildApp } from "./app.js";

async function main(): Promise<void> {
  const { app, config } = await buildApp();

  const shutdown = async (signal: string) => {
    app.log.info({ component: "http", signal }, "Shutting down gracefully");
    await app.close();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  await app.listen({ host: config.host, port: config.port });
  app.log.info(
    { component: "http", host: config.host, port: config.port, dataDir: config.dataDir },
    "Game Auto Agent Dashboard API listening"
  );
}

main().catch((err) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});
