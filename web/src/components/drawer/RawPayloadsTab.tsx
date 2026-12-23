import { useEffect, useState } from "react";
import { FlaskConical, RotateCcw, Save } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { CustomAdapterConfig, GameSourceDto } from "@game-dashboard/shared";
import { api, type TestParseResponse } from "../../api/client";
import { formatRunTimestamp } from "../../locales";

function defaultRule(source: GameSourceDto): CustomAdapterConfig {
  return (
    source.adapterConfig ?? {
      mode: "jsonpath",
      fields: {
        status: "",
        summary: "",
        errorMessage: "",
        tasksArray: "",
        taskName: "name",
        taskStatus: "status",
        screenshot: "",
        textBody: ""
      },
      regexRules: [],
      statusMap: { ok: "success", fail: "failed", warn: "partial" }
    }
  );
}

export function RawPayloadsTab({ source }: { source: GameSourceDto }) {
  const { t, i18n } = useTranslation(["dashboard", "common"]);
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["source-raw-events", source.id],
    queryFn: () => api.getSourceRawEvents(source.id, 50)
  });

  const events = data?.events ?? [];
  const [selectedEventId, setSelectedEventId] = useState<string>("");
  const activeEventId = selectedEventId || events[0]?.id || "";

  const [rule, setRule] = useState<CustomAdapterConfig>(() => defaultRule(source));
  const [regexText, setRegexText] = useState<string>(() =>
    JSON.stringify(defaultRule(source).regexRules, null, 2)
  );
  const [statusMapText, setStatusMapText] = useState<string>(() =>
    JSON.stringify(defaultRule(source).statusMap, null, 2)
  );
  const [dryRunResult, setDryRunResult] = useState<TestParseResponse | null>(null);

  useEffect(() => {
    const initial = defaultRule(source);
    setRule(initial);
    setRegexText(JSON.stringify(initial.regexRules, null, 2));
    setStatusMapText(JSON.stringify(initial.statusMap, null, 2));
  }, [source]);

  const buildConfig = (): CustomAdapterConfig | null => {
    try {
      const regexRules = JSON.parse(regexText) as CustomAdapterConfig["regexRules"];
      const statusMap = JSON.parse(statusMapText) as CustomAdapterConfig["statusMap"];
      return {
        ...rule,
        regexRules,
        statusMap
      };
    } catch {
      setErrorMsg(t("dashboard:drawer.parserLab.invalidJson"));
      return null;
    }
  };

  const reprocessMutation = useMutation({
    mutationFn: (eventId: string) => api.reprocessEvent(eventId),
    onSuccess: (res) => {
      setErrorMsg(null);
      setNotice(t("dashboard:drawer.reprocessDone", { status: res.parseStatus ?? "parsed" }));
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["source-runs", source.id] });
      void queryClient.invalidateQueries({ queryKey: ["source-raw-events", source.id] });
    }
  });

  const testParseMutation = useMutation({
    mutationFn: (payload: { eventId: string; config: CustomAdapterConfig }) =>
      api.testParseRawEvent(payload.eventId, payload.config),
    onSuccess: (res) => {
      setErrorMsg(null);
      setDryRunResult(res);
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
    }
  });

  const saveAndReprocessMutation = useMutation({
    mutationFn: async (payload: { eventId: string; config: CustomAdapterConfig }) => {
      await api.updateSource(source.id, {
        adapterType: "custom",
        adapterConfig: payload.config
      });
      return api.reprocessEvent(payload.eventId);
    },
    onSuccess: (res) => {
      setErrorMsg(null);
      setNotice(
        t("dashboard:drawer.parserLab.savedNotice", { status: res.parseStatus ?? "parsed" })
      );
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["source-runs", source.id] });
      void queryClient.invalidateQueries({ queryKey: ["source-raw-events", source.id] });
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
    }
  });

  const handleTestRule = () => {
    if (!activeEventId) return;
    const cfg = buildConfig();
    if (!cfg) return;
    testParseMutation.mutate({ eventId: activeEventId, config: cfg });
  };

  const handleSaveAndReprocess = () => {
    if (!activeEventId) return;
    const cfg = buildConfig();
    if (!cfg) return;
    saveAndReprocessMutation.mutate({ eventId: activeEventId, config: cfg });
  };

  const updateField = (key: keyof CustomAdapterConfig["fields"], value: string) => {
    setRule((prev) => ({
      ...prev,
      fields: {
        ...prev.fields,
        [key]: value || undefined
      }
    }));
  };

  if (isLoading) {
    return (
      <p className="text-sm" style={{ color: "var(--ga-text-muted)" }}>
        {t("common:loading")}
      </p>
    );
  }

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className="rounded-lg border px-3 py-2 text-xs font-medium"
          style={{
            borderColor: "color-mix(in srgb, var(--ga-status-success) 35%, transparent)",
            backgroundColor: "color-mix(in srgb, var(--ga-status-success) 10%, transparent)",
            color: "var(--ga-status-success)"
          }}
        >
          {notice}
        </div>
      )}

      {errorMsg && (
        <div
          className="rounded-lg border px-3 py-2 text-xs font-medium"
          style={{
            borderColor: "var(--ga-error-box-border)",
            backgroundColor: "color-mix(in srgb, var(--ga-error-box-bg) 70%, transparent)",
            color: "var(--ga-error-box-text)"
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* Custom Rule Parser Lab */}
      <section
        className="space-y-4 rounded-xl border p-4"
        style={{
          borderColor: "var(--ga-card-border)",
          backgroundColor: "color-mix(in srgb, var(--ga-card-bg) 75%, transparent)"
        }}
      >
        <div className="flex items-start gap-2">
          <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--ga-accent-primary)" }} />
          <div>
            <h3 className="text-sm font-semibold">{t("dashboard:drawer.parserLab.title")}</h3>
            <p className="text-xs" style={{ color: "var(--ga-text-secondary)" }}>
              {t("dashboard:drawer.parserLab.subtitle")}
            </p>
          </div>
        </div>

        {events.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--ga-text-muted)" }}>
            {t("dashboard:drawer.parserLab.noEventsToTest")}
          </p>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span style={{ color: "var(--ga-text-secondary)" }}>
                  {t("dashboard:drawer.parserLab.selectEvent")}
                </span>
                <select
                  aria-label={t("dashboard:drawer.parserLab.selectEvent")}
                  value={activeEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="ga-input w-full rounded-lg px-2.5 py-2 text-xs"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.httpMethod} · {formatRunTimestamp(ev.receivedAt, i18n.language)} · {ev.parseStatus}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span style={{ color: "var(--ga-text-secondary)" }}>
                  {t("dashboard:drawer.parserLab.mode")}
                </span>
                <select
                  aria-label={t("dashboard:drawer.parserLab.mode")}
                  value={rule.mode}
                  onChange={(e) =>
                    setRule((prev) => ({
                      ...prev,
                      mode: e.target.value as CustomAdapterConfig["mode"]
                    }))
                  }
                  className="ga-input w-full rounded-lg px-2.5 py-2 text-xs"
                >
                  {(["jsonpath", "regex", "hybrid"] as const).map((m) => (
                    <option key={m} value={m}>
                      {t(`dashboard:drawer.parserLab.modes.${m}`)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {(
                [
                  ["status", "statusPath"],
                  ["summary", "summaryPath"],
                  ["errorMessage", "errorPath"],
                  ["tasksArray", "tasksArrayPath"],
                  ["taskName", "taskNameField"],
                  ["taskStatus", "taskStatusField"],
                  ["screenshot", "screenshotPath"],
                  ["textBody", "textBodyPath"]
                ] as const
              ).map(([fieldKey, labelKey]) => (
                <label key={fieldKey} className="space-y-1 text-xs">
                  <span style={{ color: "var(--ga-text-secondary)" }}>
                    {t(`dashboard:drawer.parserLab.${labelKey}`)}
                  </span>
                  <input
                    type="text"
                    value={rule.fields[fieldKey] ?? ""}
                    onChange={(e) => updateField(fieldKey, e.target.value)}
                    placeholder="$.path"
                    className="ga-input ga-font-mono w-full rounded-lg px-2.5 py-1.5 text-xs"
                  />
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span style={{ color: "var(--ga-text-secondary)" }}>
                  {t("dashboard:drawer.parserLab.regexRulesJson")}
                </span>
                <textarea
                  rows={4}
                  value={regexText}
                  onChange={(e) => setRegexText(e.target.value)}
                  className="ga-input ga-font-mono w-full rounded-lg p-2 text-[11px]"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span style={{ color: "var(--ga-text-secondary)" }}>
                  {t("dashboard:drawer.parserLab.statusMapJson")}
                </span>
                <textarea
                  rows={4}
                  value={statusMapText}
                  onChange={(e) => setStatusMapText(e.target.value)}
                  className="ga-input ga-font-mono w-full rounded-lg p-2 text-[11px]"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={testParseMutation.isPending}
                onClick={handleTestRule}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                style={{ borderColor: "var(--ga-accent-primary)", color: "var(--ga-accent-primary)" }}
              >
                <FlaskConical className="h-3.5 w-3.5" />
                {t("dashboard:drawer.parserLab.testRule")}
              </button>
              <button
                type="button"
                disabled={saveAndReprocessMutation.isPending}
                onClick={handleSaveAndReprocess}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                style={{
                  backgroundColor: "var(--ga-accent-primary)",
                  color: "var(--ga-button-text)"
                }}
              >
                <Save className="h-3.5 w-3.5" />
                {t("dashboard:drawer.parserLab.saveAndReprocess")}
              </button>
            </div>

            {dryRunResult && (
              <div
                data-testid="parser-lab-preview"
                className="space-y-2 rounded-lg border p-3 text-xs"
                style={{
                  borderColor: "var(--ga-card-border)",
                  backgroundColor: "var(--ga-input-bg)"
                }}
              >
                <p className="font-semibold">{t("dashboard:drawer.parserLab.previewTitle")}</p>
                <pre className="ga-font-mono max-h-48 overflow-auto text-[11px]">
                  {JSON.stringify(dryRunResult.normalized, null, 2)}
                </pre>
                {dryRunResult.warnings.length > 0 && (
                  <div style={{ color: "var(--ga-status-partial)" }}>
                    <p className="font-semibold">{t("dashboard:drawer.parserLab.warningsTitle")}</p>
                    <ul className="list-disc pl-4">
                      {dryRunResult.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {dryRunResult.trace.length > 0 && (
                  <div>
                    <p className="font-semibold" style={{ color: "var(--ga-text-secondary)" }}>
                      {t("dashboard:drawer.parserLab.traceTitle")}
                    </p>
                    <ul className="ga-font-mono mt-1 space-y-0.5 text-[11px]">
                      {dryRunResult.trace.map((tr, i) => (
                        <li key={i} style={{ color: tr.matched ? "var(--ga-status-success)" : "var(--ga-text-muted)" }}>
                          {tr.matched ? "✓" : "·"} {tr.step} {tr.path ?? tr.pattern ?? ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Captured Raw Events */}
      {events.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--ga-text-muted)" }}>
          {t("dashboard:drawer.rawEmpty")}
        </p>
      ) : (
        events.map((ev) => (
          <div
            key={ev.id}
            className="space-y-2.5 rounded-xl border p-4"
            style={{
              borderColor: "var(--ga-card-border)",
              backgroundColor: "color-mix(in srgb, var(--ga-card-bg) 70%, transparent)"
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span
                  className="ga-font-mono rounded px-1.5 py-0.5 font-semibold"
                  style={{
                    backgroundColor: "var(--ga-input-bg)",
                    color: "var(--ga-accent-primary)"
                  }}
                >
                  {ev.httpMethod}
                </span>
                <span style={{ color: "var(--ga-text-secondary)" }}>
                  {formatRunTimestamp(ev.receivedAt, i18n.language)}
                </span>
                <span
                  className="rounded-full border px-2 py-0.5 text-[11px]"
                  style={{
                    borderColor:
                      ev.parseStatus === "failed"
                        ? "var(--ga-error-box-border)"
                        : "var(--ga-card-border)",
                    color:
                      ev.parseStatus === "failed"
                        ? "var(--ga-error-box-text)"
                        : "var(--ga-text-secondary)"
                  }}
                >
                  {t("dashboard:drawer.parseStatus", { status: ev.parseStatus })}
                </span>
              </div>

              <button
                type="button"
                disabled={reprocessMutation.isPending}
                onClick={() => reprocessMutation.mutate(ev.id)}
                className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium"
                style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-primary)" }}
              >
                <RotateCcw className="h-3 w-3" />
                {t("dashboard:drawer.reprocess")}
              </button>
            </div>

            {ev.parseError && (
              <p className="ga-font-mono text-xs" style={{ color: "var(--ga-error-box-text)" }}>
                {ev.parseError}
              </p>
            )}

            <pre
              className="ga-font-mono max-h-48 overflow-auto rounded-lg border p-2.5 text-[11px] leading-relaxed"
              style={{
                backgroundColor: "var(--ga-input-bg)",
                borderColor: "var(--ga-card-border)",
                color: "var(--ga-text-primary)"
              }}
            >
              {ev.rawBody || JSON.stringify(ev.query, null, 2)}
            </pre>
          </div>
        ))
      )}
    </div>
  );
}
