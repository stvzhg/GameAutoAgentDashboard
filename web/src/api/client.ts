import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type {
  AppSettings,
  CreateSourceInput,
  CreateSourceResponse,
  CustomAdapterConfig,
  DashboardResponse,
  ExecutionRunDto,
  GameSourceDto,
  LogEntryDto,
  LogFileDto,
  LoggingConfig,
  NormalizedEvent,
  RawEventDto,
  ThemeConfig,
  ThemeResponse,
  UpdateLoggingConfig,
  UpdateSourceInput
} from "@game-dashboard/shared";

export interface TestParseResponse {
  normalized: NormalizedEvent;
  trace: Array<{
    step: string;
    path?: string;
    pattern?: string;
    matched: boolean;
    value?: unknown;
  }>;
  warnings: string[];
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body && !isFormData ? { "Content-Type": "application/json" } : {}),
      ...init?.headers
    }
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      if (errBody.error?.message) message = errBody.error.message;
    } catch {
      // keep default
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const api = {
  getDashboard: () => apiFetch<DashboardResponse>("/api/v1/dashboard"),
  getTheme: () => apiFetch<ThemeResponse>("/api/v1/settings/theme"),
  saveTheme: (theme: ThemeConfig) =>
    apiFetch<ThemeResponse>("/api/v1/settings/theme", {
      method: "PUT",
      body: JSON.stringify(theme)
    }),
  uploadThemeAsset: (type: "backgrounds" | "fonts" | "icons", file: File) => {
    const form = new FormData();
    form.append("type", type);
    form.append("file", file);
    return apiFetch<{ ok: boolean; filename: string; url: string }>(
      "/api/v1/theme/assets/upload",
      {
        method: "POST",
        body: form
      }
    );
  },
  getSettings: () => apiFetch<{ settings: AppSettings }>("/api/v1/settings"),
  patchSettings: (patch: Partial<AppSettings>) =>
    apiFetch<{ settings: AppSettings }>("/api/v1/settings", {
      method: "PATCH",
      body: JSON.stringify(patch)
    }),
  getLoggingConfig: () => apiFetch<{ logging: LoggingConfig }>("/api/v1/settings/logging"),
  patchLoggingConfig: (patch: UpdateLoggingConfig) =>
    apiFetch<{ logging: LoggingConfig }>("/api/v1/settings/logging", {
      method: "PATCH",
      body: JSON.stringify(patch)
    }),
  getLogFiles: () => apiFetch<{ files: LogFileDto[] }>("/api/v1/logs/files"),
  tailLogs: (params: {
    file?: string;
    level?: string;
    component?: string;
    sourceSlug?: string;
    q?: string;
    limit?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params.file) sp.set("file", params.file);
    if (params.level) sp.set("level", params.level);
    if (params.component) sp.set("component", params.component);
    if (params.sourceSlug) sp.set("sourceSlug", params.sourceSlug);
    if (params.q) sp.set("q", params.q);
    if (params.limit) sp.set("limit", String(params.limit));
    const qs = sp.toString();
    return apiFetch<{ file: string | null; entries: LogEntryDto[] }>(
      `/api/v1/logs/tail${qs ? `?${qs}` : ""}`
    );
  },
  createSource: (input: CreateSourceInput) =>
    apiFetch<CreateSourceResponse>("/api/v1/sources", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  updateSource: (id: string, patch: UpdateSourceInput) =>
    apiFetch<{ source: GameSourceDto }>(`/api/v1/sources/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch)
    }),
  deleteSource: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/v1/sources/${encodeURIComponent(id)}`, {
      method: "DELETE"
    }),
  rotateToken: (id: string) =>
    apiFetch<CreateSourceResponse>(`/api/v1/sources/${encodeURIComponent(id)}/rotate-token`, {
      method: "POST"
    }),
  getSourceRuns: (id: string, limit = 30) =>
    apiFetch<{ total: number; runs: ExecutionRunDto[] }>(
      `/api/v1/sources/${encodeURIComponent(id)}/runs?limit=${limit}`
    ),
  getRunDetail: (runId: string) =>
    apiFetch<{ run: ExecutionRunDto }>(`/api/v1/runs/${encodeURIComponent(runId)}`),
  getSourceRawEvents: (id: string, limit = 50) =>
    apiFetch<{ events: RawEventDto[] }>(
      `/api/v1/sources/${encodeURIComponent(id)}/raw-events?limit=${limit}`
    ),
  testParseRawEvent: (eventId: string, config: CustomAdapterConfig) =>
    apiFetch<TestParseResponse>(
      `/api/v1/raw-events/${encodeURIComponent(eventId)}/test-parse`,
      {
        method: "POST",
        body: JSON.stringify(config)
      }
    ),
  reprocessEvent: (eventId: string) =>
    apiFetch<{ ok: boolean; parseStatus?: string; runId?: string | null }>(
      `/api/v1/raw-events/${encodeURIComponent(eventId)}/reprocess`,
      { method: "POST" }
    )
};

export function useEventStream(): { connected: boolean } {
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const es = new EventSource("/api/v1/events/stream");

    const onConnected = () => setConnected(true);
    const onRunOrSource = () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["source-runs"] });
      void queryClient.invalidateQueries({ queryKey: ["source-raw-events"] });
    };
    const onTheme = () => {
      void queryClient.invalidateQueries({ queryKey: ["theme"] });
    };

    es.addEventListener("connected", onConnected);
    es.addEventListener("heartbeat", onConnected);
    es.addEventListener("run.updated", onRunOrSource);
    es.addEventListener("source.updated", onRunOrSource);
    es.addEventListener("source.ping", onRunOrSource);
    es.addEventListener("theme.updated", onTheme);

    es.onerror = () => {
      setConnected(false);
    };

    return () => {
      es.close();
    };
  }, [queryClient]);

  return { connected };
}
