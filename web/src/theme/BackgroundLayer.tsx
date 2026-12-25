import { useEffect, useMemo, useRef } from "react";
import type { ThemeConfig } from "@game-dashboard/shared";
import { buildPresetHtml, injectThemeIntoHtml } from "./htmlPresets";

export function BackgroundLayer({ theme }: { theme: ThemeConfig }) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const latestThemeRef = useRef<ThemeConfig>(theme);
  latestThemeRef.current = theme;
  const bg = theme.background;

  useEffect(() => {
    if (bg.type !== "html" || !iframeRef.current?.contentWindow) return;
    iframeRef.current.contentWindow.postMessage({ type: "ga-theme-update", theme }, "*");
  }, [bg.type, theme]);

  useEffect(() => {
    if (bg.type !== "html") return;
    let lastSent = 0;
    const handlePointer = (e: PointerEvent) => {
      if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
      const now = performance.now();
      if (now - lastSent < 32) return;
      lastSent = now;
      iframeRef.current?.contentWindow?.postMessage(
        { type: "pointer", x: e.clientX, y: e.clientY },
        "*"
      );
    };
    window.addEventListener("pointermove", handlePointer, { passive: true });
    return () => window.removeEventListener("pointermove", handlePointer);
  }, [bg.type]);

  const useFile = bg.type === "html" && Boolean(bg.html.file);
  const inlineHtml = bg.type === "html" ? bg.html.inlineHtml : "";
  const preset = bg.type === "html" ? bg.html.preset : "none";

  // Memoize srcDoc per source identity so live color/motion tweaks update smoothly via
  // postMessage("ga-theme-update") instead of reloading the iframe document on each edit.
  const srcDoc = useMemo(() => {
    if (bg.type !== "html" || useFile) return undefined;
    const activeTheme = latestThemeRef.current;
    if (inlineHtml.trim().length > 0) {
      return injectThemeIntoHtml(inlineHtml, activeTheme);
    }
    return buildPresetHtml(preset, activeTheme);
  }, [bg.type, useFile, inlineHtml, preset]);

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
            iframeRef.current?.contentWindow?.postMessage(
              { type: "ga-theme-update", theme: latestThemeRef.current },
              "*"
            );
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
