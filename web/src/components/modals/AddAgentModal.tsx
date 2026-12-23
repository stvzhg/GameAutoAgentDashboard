import { useState, type FormEvent } from "react";
import { Check, Copy, X } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ADAPTER_METADATA, type AdapterType, type CreateSourceResponse } from "@game-dashboard/shared";
import { api } from "../../api/client";

const ADAPTER_TYPES: AdapterType[] = ["onedragon", "bettergi", "maaend", "generic", "custom"];

export function AddAgentModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation(["settings", "adapters", "common"]);
  const queryClient = useQueryClient();

  const [slug, setSlug] = useState("");
  const [name, setName] = useState("OneDragon");
  const [gameTitle, setGameTitle] = useState("Zenless Zone Zero");
  const [accountLabel, setAccountLabel] = useState("Main");
  const [adapterType, setAdapterType] = useState<AdapterType>("onedragon");
  const [resetHourUtc, setResetHourUtc] = useState(20);
  const [accentColor, setAccentColor] = useState("#10B981");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [created, setCreated] = useState<CreateSourceResponse | null>(null);
  const [copied, setCopied] = useState(false);

  const mutation = useMutation({
    mutationFn: api.createSource,
    onSuccess: (res) => {
      setCreated(res);
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err: Error) => {
      setErrorMsg(err.message || t("settings:addAgent.validationError"));
    }
  });

  const handleAdapterChange = (next: AdapterType) => {
    setAdapterType(next);
    const meta = ADAPTER_METADATA[next];
    setGameTitle(meta.defaultGameTitle);
    setName(t(`adapters:names.${next}`));
    setResetHourUtc(meta.defaultResetHourUtc);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    mutation.mutate({
      slug: slug.trim().toLowerCase(),
      name: name.trim(),
      gameTitle: gameTitle.trim(),
      accountLabel: accountLabel.trim(),
      adapterType,
      resetHourUtc,
      sessionTimeoutMin: 90,
      sortOrder: 0,
      accentColor,
      enabled: true
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        className="ga-card w-full max-w-lg p-6 shadow-2xl"
        style={{ backgroundColor: "var(--ga-drawer-bg)" }}
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h2 className="ga-font-display text-lg font-semibold">
              {created ? t("settings:addAgent.createdTitle") : t("settings:addAgent.title")}
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: "var(--ga-text-secondary)" }}>
              {created ? t("settings:addAgent.createdSubtitle") : t("settings:addAgent.subtitle")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common:close")}
            className="rounded-full border p-1.5"
            style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-secondary)" }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {created ? (
          <div className="space-y-4">
            <code
              className="ga-font-mono block break-all rounded-lg border p-3 text-xs"
              style={{
                backgroundColor: "var(--ga-input-bg)",
                borderColor: "var(--ga-card-border)",
                color: "var(--ga-accent-primary)"
              }}
            >
              {created.webhookUrlWithToken}
            </code>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(created.webhookUrlWithToken);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium"
                style={{ borderColor: "var(--ga-card-border)" }}
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? t("common:copied") : t("common:copy")}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-4 py-2 text-xs font-semibold"
                style={{
                  backgroundColor: "var(--ga-accent-primary)",
                  color: "var(--ga-button-text)"
                }}
              >
                {t("settings:addAgent.done")}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span style={{ color: "var(--ga-text-secondary)" }}>{t("settings:addAgent.adapterType")}</span>
                <select
                  value={adapterType}
                  onChange={(e) => handleAdapterChange(e.target.value as AdapterType)}
                  className="ga-input w-full rounded-lg px-3 py-2 text-sm"
                >
                  {ADAPTER_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(`adapters:names.${type}`)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span style={{ color: "var(--ga-text-secondary)" }}>{t("settings:addAgent.slug")}</span>
                <input
                  required
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder={t("settings:addAgent.slugPlaceholder")}
                  className="ga-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span style={{ color: "var(--ga-text-secondary)" }}>{t("settings:addAgent.gameTitle")}</span>
                <input
                  required
                  value={gameTitle}
                  onChange={(e) => setGameTitle(e.target.value)}
                  placeholder={t("settings:addAgent.gameTitlePlaceholder")}
                  className="ga-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span style={{ color: "var(--ga-text-secondary)" }}>{t("settings:addAgent.name")}</span>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("settings:addAgent.namePlaceholder")}
                  className="ga-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-xs sm:col-span-1">
                <span style={{ color: "var(--ga-text-secondary)" }}>{t("settings:addAgent.accountLabel")}</span>
                <input
                  value={accountLabel}
                  onChange={(e) => setAccountLabel(e.target.value)}
                  placeholder={t("settings:addAgent.accountPlaceholder")}
                  className="ga-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span style={{ color: "var(--ga-text-secondary)" }}>{t("settings:addAgent.resetHourUtc")}</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={resetHourUtc}
                  onChange={(e) => setResetHourUtc(Number.parseInt(e.target.value, 10) || 0)}
                  className="ga-input w-full rounded-lg px-3 py-2 text-sm"
                />
                <span className="block text-[10px]" style={{ color: "var(--ga-text-muted)" }}>
                  {t("settings:addAgent.resetHourHint")}
                </span>
              </label>

              <label className="space-y-1 text-xs">
                <span style={{ color: "var(--ga-text-secondary)" }}>{t("settings:addAgent.accentColor")}</span>
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="ga-input h-9 w-full cursor-pointer rounded-lg p-1"
                />
              </label>
            </div>

            {errorMsg && (
              <p className="text-xs font-medium" style={{ color: "var(--ga-error-box-text)" }}>
                {errorMsg}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border px-4 py-2 text-xs font-medium"
                style={{ borderColor: "var(--ga-card-border)", color: "var(--ga-text-secondary)" }}
              >
                {t("common:cancel")}
              </button>
              <button
                type="submit"
                disabled={mutation.isPending}
                className="rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60"
                style={{
                  backgroundColor: "var(--ga-accent-primary)",
                  color: "var(--ga-button-text)"
                }}
              >
                {mutation.isPending ? t("common:loading") : t("settings:addAgent.submit")}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
