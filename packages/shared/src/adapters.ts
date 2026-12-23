import type { AdapterType } from "./sources.js";

export interface AdapterMetadata {
  id: AdapterType;
  displayName: { en: string; "zh-CN": string };
  defaultGameTitle: string;
  supportedMethods: Array<"POST" | "GET">;
  defaultResetHourUtc: number;
  supportsScreenshots: boolean;
  repoUrl?: string;
}

export const ADAPTER_METADATA: Record<AdapterType, AdapterMetadata> = {
  onedragon: {
    id: "onedragon",
    displayName: { en: "OneDragon", "zh-CN": "一条龙 (OneDragon)" },
    defaultGameTitle: "Zenless Zone Zero",
    supportedMethods: ["POST"],
    defaultResetHourUtc: 20, // 04:00 UTC+8
    supportsScreenshots: true,
    repoUrl: "https://github.com/OneDragon-Anything/ZenlessZoneZero-OneDragon"
  },
  bettergi: {
    id: "bettergi",
    displayName: { en: "BetterGI", "zh-CN": "更好的原神 (BetterGI)" },
    defaultGameTitle: "Genshin Impact",
    supportedMethods: ["POST"],
    defaultResetHourUtc: 20, // 04:00 UTC+8
    supportsScreenshots: true,
    repoUrl: "https://github.com/babalae/better-genshin-impact"
  },
  maaend: {
    id: "maaend",
    displayName: { en: "MaaEnd / MXU", "zh-CN": "MaaEnd / MXU" },
    defaultGameTitle: "Arknights: Endfield",
    supportedMethods: ["POST", "GET"],
    defaultResetHourUtc: 20, // 04:00 UTC+8
    supportsScreenshots: false,
    repoUrl: "https://github.com/MaaEnd/MaaEnd"
  },
  generic: {
    id: "generic",
    displayName: { en: "Generic JSON", "zh-CN": "通用 JSON" },
    defaultGameTitle: "Custom Game",
    supportedMethods: ["POST", "GET"],
    defaultResetHourUtc: 20,
    supportsScreenshots: true
  },
  custom: {
    id: "custom",
    displayName: { en: "Custom Mapping Rule", "zh-CN": "自定义解析规则" },
    defaultGameTitle: "Custom Game",
    supportedMethods: ["POST", "GET"],
    defaultResetHourUtc: 20,
    supportsScreenshots: true
  }
};
