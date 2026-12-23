/**
 * Deterministic Webhook Replay CLI
 * ------------------------------
 * Usage:
 *   npm run webhook:sample -- --url http://127.0.0.1:3000 --all
 *   npm run webhook:sample -- --url http://127.0.0.1:3000 --agent bettergi
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.resolve(__dirname, "../server/src/adapters/__fixtures__");

function parseArgs(): { url: string; all: boolean; agent?: string } {
  const args = process.argv.slice(2);
  let url = "http://127.0.0.1:3000";
  let all = false;
  let agent: string | undefined;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--url" && args[i + 1]) {
      url = args[i + 1]!.replace(/\/+$/, "");
      i += 1;
    } else if (arg === "--all") {
      all = true;
    } else if (arg === "--agent" && args[i + 1]) {
      agent = args[i + 1]!;
      i += 1;
    }
  }
  return { url, all, agent };
}

async function ensureSource(
  baseUrl: string,
  payload: {
    slug: string;
    name: string;
    gameTitle: string;
    accountLabel: string;
    adapterType: "onedragon" | "bettergi" | "maaend";
  }
): Promise<string> {
  const listRes = await fetch(`${baseUrl}/api/v1/sources`);
  if (!listRes.ok) throw new Error(`Failed to list sources: ${listRes.status}`);
  const listData = (await listRes.json()) as { sources: Array<{ id: string; slug: string }> };
  const existing = listData.sources.find((s) => s.slug === payload.slug);

  if (existing) {
    const rotRes = await fetch(`${baseUrl}/api/v1/sources/${existing.id}/rotate-token`, {
      method: "POST"
    });
    if (!rotRes.ok) throw new Error(`Failed to rotate token for ${payload.slug}`);
    const rotData = (await rotRes.json()) as { webhookToken: string };
    return rotData.webhookToken;
  }

  const createRes = await fetch(`${baseUrl}/api/v1/sources`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  if (!createRes.ok) throw new Error(`Failed to create source ${payload.slug}: ${createRes.status}`);
  const created = (await createRes.json()) as { webhookToken: string };
  return created.webhookToken;
}

function readFixture(relPath: string): string {
  return fs.readFileSync(path.join(FIXTURES_DIR, relPath), "utf8");
}

async function postWebhook(
  baseUrl: string,
  slug: string,
  token: string,
  body: string,
  extraHeaders: Record<string, string> = {}
): Promise<void> {
  const res = await fetch(`${baseUrl}/api/v1/webhooks/${slug}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...extraHeaders
    },
    body
  });
  const text = await res.text();
  console.log(`[${slug}] POST -> ${res.status} ${text}`);
}

async function run(): Promise<void> {
  const { url, all, agent } = parseArgs();
  const targets = all || !agent ? ["onedragon", "bettergi", "maaend"] : [agent];

  if (targets.includes("onedragon")) {
    const token = await ensureSource(url, {
      slug: "zzz-onedragon-main",
      name: "OneDragon",
      gameTitle: "Zenless Zone Zero",
      accountLabel: "Main",
      adapterType: "onedragon"
    });
    await postWebhook(url, "zzz-onedragon-main", token, readFixture("onedragon/success.json"));
  }

  if (targets.includes("bettergi")) {
    const token = await ensureSource(url, {
      slug: "genshin-bettergi-asia",
      name: "BetterGI",
      gameTitle: "Genshin Impact",
      accountLabel: "Asia",
      adapterType: "bettergi"
    });
    for (const file of [
      "bettergi/dragon-start.json",
      "bettergi/domain-end.json",
      "bettergi/task-error.json",
      "bettergi/dragon-end.json"
    ]) {
      await postWebhook(url, "genshin-bettergi-asia", token, readFixture(file));
    }
  }

  if (targets.includes("maaend")) {
    const token = await ensureSource(url, {
      slug: "endfield-maaend-main",
      name: "MaaEnd",
      gameTitle: "Arknights: Endfield",
      accountLabel: "MXU",
      adapterType: "maaend"
    });
    await postWebhook(
      url,
      "endfield-maaend-main",
      token,
      readFixture("maaend/retransmitter-summary.json"),
      { "Idempotency-Key": `demo-${Date.now()}` }
    );
  }

  console.log("Sample webhook replay finished.");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
