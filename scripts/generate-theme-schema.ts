import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zodToJsonSchema } from "zod-to-json-schema";
import { ThemeConfigSchema } from "../packages/shared/src/theme.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.resolve(__dirname, "../packages/shared/schemas/theme.schema.json");
const checkMode = process.argv.includes("--check");

const rawSchema = zodToJsonSchema(ThemeConfigSchema, {
  name: "GameAutoAgentDashboardTheme",
  $refStrategy: "none"
});

const serialized = `${JSON.stringify(rawSchema, null, 2)}\n`;

if (checkMode) {
  if (!fs.existsSync(outPath)) {
    console.error(`Missing schema file: ${outPath}. Run "npm run schema:generate".`);
    process.exit(1);
  }
  const existing = fs.readFileSync(outPath, "utf8");
  if (existing !== serialized) {
    console.error(`Schema out of sync: ${outPath}. Run "npm run schema:generate".`);
    process.exit(1);
  }
  console.log(`Schema check passed: ${outPath}`);
} else {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, serialized, "utf8");
  console.log(`Generated ${outPath}`);
}
