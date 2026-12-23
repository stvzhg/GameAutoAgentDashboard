import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";

export function ScreenshotLightbox({
  url,
  onClose
}: {
  url: string;
  onClose: () => void;
}) {
  const { t } = useTranslation(["dashboard", "common"]);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="mb-3 flex w-full max-w-5xl items-center justify-between text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <h3 className="text-sm font-semibold">{t("dashboard:lightbox.title")}</h3>
          <p className="text-xs text-white/60">{t("dashboard:lightbox.zoomHint")}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("common:close")}
          className="rounded-full bg-white/10 p-2 hover:bg-white/20"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div
        className="max-h-[82vh] max-w-5xl overflow-auto rounded-xl border border-white/15 bg-black/50"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={url}
          alt={t("dashboard:lightbox.title")}
          onClick={() => setZoomed((z) => !z)}
          className={`block cursor-zoom-in transition-transform duration-200 ${
            zoomed ? "scale-150 cursor-zoom-out" : "max-h-[80vh] w-auto object-contain"
          }`}
        />
      </div>
    </div>
  );
}
