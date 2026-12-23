import { useState } from "react";
import { Check, Copy, RefreshCw, Trash2 } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { GameSourceDto } from "@game-dashboard/shared";
import { api } from "../../api/client";

export function WebhookSetupTab({
  source,
  onDeleted
}: {
  source: GameSourceDto;
  onDeleted: () => void;
}) {
  const { t } = useTranslation(["dashboard", "adapters", "common"]);
  const queryClient = useQueryClient();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [rotatedUrl, setRotatedUrl] = useState<string | null>(null);

  const rotateMutation = useMutation({
    mutationFn: () => api.rotateToken(source.id),
    onSuccess: (res) => {
      setRotatedUrl(res.webhookUrlWithToken);
    }
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.deleteSource(source.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      onDeleted();
    }
  });

  const copyText = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const displayUrl = rotatedUrl ?? source.webhookUrl;
  const guideSummary = t(`adapters:setupGuides.${source.adapterType}.summary`);
  const guideSnippet = t(`adapters:setupGuides.${source.adapterType}.snippet`, {
    url: source.webhookUrl
  });

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <label className="block text-xs font-semibold" style={{ color: "var(--ga-text-secondary)" }}>
          {t("dashboard:drawer.webhookUrl")}
        </label>
        <div className="flex items-center gap-2">
          <code
            className="ga-font-mono flex-1 overflow-x-auto rounded-lg border px-3 py-2 text-xs"
            style={{
              backgroundColor: "var(--ga-input-bg)",
              borderColor: "var(--ga-card-border)",
              color: "var(--ga-text-primary)"
            }}
          >
            {displayUrl}
          </code>
          <button
            type="button"
            onClick={() => copyText("url", displayUrl)}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border px-3 py-2 text-xs font-medium"
            style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-primary)" }}
          >
            {copiedKey === "url" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedKey === "url" ? t("common:copied") : t("common:copy")}
          </button>
        </div>

        {rotatedUrl && (
          <p className="text-xs font-medium" style={{ color: "var(--ga-status-success)" }}>
            {t("dashboard:drawer.rotateTokenSuccess")}
          </p>
        )}

        <p className="text-xs" style={{ color: "var(--ga-text-muted)" }}>
          {t("dashboard:drawer.authHint")}
        </p>

        <button
          type="button"
          disabled={rotateMutation.isPending}
          onClick={() => {
            if (window.confirm(t("dashboard:drawer.rotateTokenConfirm"))) {
              rotateMutation.mutate();
            }
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
          style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-secondary)" }}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${rotateMutation.isPending ? "animate-spin" : ""}`} />
          {t("dashboard:drawer.rotateToken")}
        </button>
      </div>

      <div
        className="space-y-3 rounded-xl border p-4"
        style={{
          borderColor: "var(--ga-card-border)",
          backgroundColor: "color-mix(in srgb, var(--ga-card-bg) 70%, transparent)"
        }}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">{t("dashboard:drawer.setupGuideTitle")}</h3>
          <button
            type="button"
            onClick={() => copyText("snippet", guideSnippet)}
            className="inline-flex items-center gap-1 text-xs"
            style={{ color: "var(--ga-accent-primary)" }}
          >
            {copiedKey === "snippet" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedKey === "snippet" ? t("common:copied") : t("common:copy")}
          </button>
        </div>
        <p className="text-xs leading-relaxed" style={{ color: "var(--ga-text-secondary)" }}>
          {guideSummary}
        </p>
        <pre
          className="ga-font-mono overflow-x-auto rounded-lg border p-3 text-xs leading-relaxed"
          style={{
            backgroundColor: "var(--ga-input-bg)",
            borderColor: "var(--ga-card-border)",
            color: "var(--ga-text-primary)"
          }}
        >
          {guideSnippet}
        </pre>
      </div>

      <div className="border-t pt-4" style={{ borderColor: "var(--ga-card-border)" }}>
        <button
          type="button"
          disabled={deleteMutation.isPending}
          onClick={() => {
            if (window.confirm(t("common:confirmDelete"))) {
              deleteMutation.mutate();
            }
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
          style={{
            borderColor: "var(--ga-error-box-border)",
            color: "var(--ga-error-box-text)"
          }}
        >
          <Trash2 className="h-3.5 w-3.5" />
          {t("dashboard:drawer.deleteAgent")}
        </button>
      </div>
    </div>
  );
}
