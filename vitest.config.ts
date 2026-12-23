import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  test: {
    globals: false,
    projects: [
      {
        test: {
          name: "server",
          environment: "node",
          include: [
            "packages/*/src/**/*.test.ts",
            "server/src/**/*.test.ts"
          ],
          testTimeout: 15000,
          hookTimeout: 15000
        }
      },
      {
        plugins: [react()],
        test: {
          name: "web",
          environment: "jsdom",
          globals: true,
          include: ["web/src/**/*.test.{ts,tsx}"],
          setupFiles: ["web/src/__tests__/setup.ts"]
        }
      }
    ],
    coverage: {
      provider: "v8",
      include: [
        "server/src/adapters/**/*.ts",
        "server/src/services/aggregator.service.ts"
      ],
      exclude: [
        "**/__tests__/**",
        "**/__fixtures__/**",
        "**/_template.adapter.ts"
      ]
    }
  }
});
