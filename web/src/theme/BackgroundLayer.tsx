import { useEffect, useRef } from "react";
import type { ThemeConfig } from "@game-dashboard/shared";
import { buildPresetHtml } from "./htmlPresets";

export function BackgroundLayer({ theme }: { theme: ThemeConfig }) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const bg = theme.background;

  useEffect(() => {
    if (bg.type !== "html" || !iframeRef.current?.contentWindow) return;
    iframeRef.current.contentWindow.postMessage({ type: "ga-theme-update", theme }, "*");
  }, [bg.type, theme]);

  const scrimStyle =
    bg.overlayOpacity > 0
      ? {
          backgroundColor: bg.overlayColor,
          opacity: bg.overlayOpacity
        }
      : undefined;

  if (bg.type === "image" && bg.image.src) {
    const size =
      bg.image.fit === "tile" ? "auto" : bg.image.fit === "contain" ? "contain" : "cover";
    const repeat = bg.image.fit === "tile" ? "repeat" : "no-repeat";
    return (
      <div
        aria-hidden="true"
        data-testid="bg-layer-image"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: `url("${bg.image.src}")`,
            backgroundSize: size,
            backgroundRepeat: repeat,
            backgroundPosition: bg.image.position,
            filter: bg.image.blurPx > 0 ? `blur(${bg.image.blurPx}px)` : undefined,
            transform: bg.image.blurPx > 0 ? "scale(1.06)" : undefined
          }}
        />
        {scrimStyle && <div className="absolute inset-0" style={scrimStyle} />}
      </div>
    );
  }

  if (bg.type === "html") {
    const useFile = Boolean(bg.html.file);
    const srcDoc = useFile
      ? undefined
      : bg.html.inlineHtml.trim().length > 0
        ? bg.html.inlineHtml
        : buildPresetHtml(bg.html.preset, theme);

    return (
      <div
        aria-hidden="true"
        data-testid="bg-layer-html"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <iframe
          ref={iframeRef}
          title="Background Animation"
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          src={useFile ? `/api/v1/theme/assets/backgrounds/${encodeURIComponent(bg.html.file)}` : undefined}
          srcDoc={srcDoc}
          onLoad={() => {
            iframeRef.current?.contentWindow?.postMessage({ type: "ga-theme-update", theme }, "*");
          }}
          className="h-full w-full border-0"
        />
        {scrimStyle && <div className="absolute inset-0" style={scrimStyle} />}
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      data-testid="bg-layer-color"
      className="pointer-events-none fixed inset-0 z-0"
      style={{
        background: bg.color.value || theme.colors.pageBg
      }}
    />
  );
}
