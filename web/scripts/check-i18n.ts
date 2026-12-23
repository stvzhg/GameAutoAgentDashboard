/**
 * i18n Key & Placeholder Parity Checker
 * -------------------------------------
 * Validates that every namespace JSON under web/src/locales/en/
 * has identical keys and {{placeholder}} tokens in every other locale.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const localesDir = path.resolve(__dirname, "../src/locales");
const baseLocale = "en";

function flattenObject(obj: Record<string, unknown>, prefix = ""): Map<string, string> {
  const result = new Map<string, string>();
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      for (const [nestedKey, nestedVal] of flattenObject(value as Record<string, unknown>, fullKey)) {
        result.set(nestedKey, nestedVal);
      }
    } else if (typeof value === "string") {
      result.set(fullKey, value);
    } else {
      throw new Error(`Unsupported value type at key "${fullKey}"`);
    }
  }
  return result;
}

function extractPlaceholders(text: string): string[] {
  const matches = new Set<string>();
  const re = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m[1]) matches.add(m[1]);
  }
  return Array.from(matches).sort();
}

const entries = fs.readdirSync(localesDir, { withFileTypes: true });
const locales = entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();

if (!locales.includes(baseLocale)) {
  console.error(`Base locale "${baseLocale}" directory not found in ${localesDir}`);
  process.exit(1);
}

const baseDir = path.join(localesDir, baseLocale);
const namespaces = fs
  .readdirSync(baseDir)
  .filter((f) => f.endsWith(".json"))
  .sort();

let errors = 0;

for (const locale of locales) {
  if (locale === baseLocale) continue;
  const targetDir = path.join(localesDir, locale);
  const targetNamespaces = fs
    .readdirSync(targetDir)
    .filter((f) => f.endsWith(".json"))
    .sort();

  for (const ns of namespaces) {
    if (!targetNamespaces.includes(ns)) {
      console.error(`[${locale}] Missing namespace file: ${ns}`);
      errors += 1;
      continue;
    }

    const baseJson = JSON.parse(fs.readFileSync(path.join(baseDir, ns), "utf8")) as Record<string, unknown>;
    const targetJson = JSON.parse(fs.readFileSync(path.join(targetDir, ns), "utf8")) as Record<string, unknown>;

    const baseMap = flattenObject(baseJson);
    const targetMap = flattenObject(targetJson);

    for (const [key, baseVal] of baseMap) {
      if (!targetMap.has(key)) {
        console.error(`[${locale}/${ns}] Missing key: ${key}`);
        errors += 1;
        continue;
      }
      const targetVal = targetMap.get(key)!;
      const baseVars = extractPlaceholders(baseVal);
      const targetVars = extractPlaceholders(targetVal);
      if (baseVars.join(",") !== targetVars.join(",")) {
        console.error(
          `[${locale}/${ns}] Placeholder mismatch at "${key}": expected {${baseVars.join(", ")}}, got {${targetVars.join(", ")}}`
        );
        errors += 1;
      }
    }

    for (const key of targetMap.keys()) {
      if (!baseMap.has(key)) {
        console.error(`[${locale}/${ns}] Extra key not in ${baseLocale}: ${key}`);
        errors += 1;
      }
    }
  }

  for (const ns of targetNamespaces) {
    if (!namespaces.includes(ns)) {
      console.error(`[${locale}] Extra namespace file not in ${baseLocale}: ${ns}`);
      errors += 1;
    }
  }
}

if (errors > 0) {
  console.error(`i18n parity check failed with ${errors} error(s).`);
  process.exit(1);
}

console.log(`i18n parity check passed (${locales.join(", ")} × ${namespaces.length} namespaces).`);
