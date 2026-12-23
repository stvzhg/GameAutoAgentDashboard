import { AlertCircle, Image as ImageIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

export function ErrorCallout({
  message,
  screenshotUrl,
  onViewScreenshot
}: {
  message: string;
  screenshotUrl: string | null;
  onViewScreenshot: (url: string) => void;
}) {
  const { t } = useTranslation("dashboard");

  return (
    <div
      data-testid="error-callout"
      className="rounded-lg border p-3"
      style={{
        backgroundColor: "color-mix(in srgb, var(--ga-error-box-bg) 78%, transparent)",
        borderColor: "var(--ga-error-box-border)",
        color: "var(--ga-error-box-text)"
      }}
    >
      <div className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="ga-font-mono break-words text-xs leading-relaxed">{message}</p>
          {screenshotUrl && (
            <button
              type="button"
              onClick={() => onViewScreenshot(screenshotUrl)}
              className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-opacity hover:opacity-90"
              style={{
                backgroundColor: "var(--ga-card-bg)",
                borderColor: "var(--ga-card-border)",
                color: "var(--ga-text-primary)"
              }}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              {t("card.viewScreenshot")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
