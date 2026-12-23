import type { AdapterType } from "@game-dashboard/shared";
import { betterGiAdapter } from "./bettergi.adapter.js";
import { customAdapter } from "./custom.adapter.js";
import { genericAdapter } from "./generic.adapter.js";
import { maaEndAdapter } from "./maaend.adapter.js";
import { oneDragonAdapter } from "./onedragon.adapter.js";
import type { WebhookAdapter } from "./types.js";

const ADAPTERS: Record<AdapterType, WebhookAdapter> = {
  onedragon: oneDragonAdapter,
  bettergi: betterGiAdapter,
  maaend: maaEndAdapter,
  generic: genericAdapter,
  custom: customAdapter
};

export function getAdapter(adapterType: AdapterType): WebhookAdapter {
  return ADAPTERS[adapterType] ?? genericAdapter;
}
