import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { DEFAULT_THEME, type ThemeConfig } from "@game-dashboard/shared";
import { BackgroundLayer } from "../theme/BackgroundLayer";

describe("BackgroundLayer", () => {
  it("renders color background mode", () => {
    render(<BackgroundLayer theme={DEFAULT_THEME} />);
    expect(screen.getByTestId("bg-layer-color")).toBeInTheDocument();
  });

  it("renders image background mode with overlay scrim", () => {
    const imgTheme: ThemeConfig = {
      ...DEFAULT_THEME,
      background: {
        ...DEFAULT_THEME.background,
        type: "image",
        image: {
          src: "https://example.com/bg.webp",
          fit: "cover",
          position: "center",
          blurPx: 4
        },
        overlayOpacity: 0.5
      }
    };
    render(<BackgroundLayer theme={imgTheme} />);
    expect(screen.getByTestId("bg-layer-image")).toBeInTheDocument();
  });

  it("renders html animation inside strictly sandboxed iframe WITHOUT allow-same-origin and preserves srcDoc across live palette tweaks", () => {
    const htmlTheme: ThemeConfig = {
      ...DEFAULT_THEME,
      background: {
        ...DEFAULT_THEME.background,
        type: "html",
        html: {
          preset: "aurora",
          file: "",
          inlineHtml: ""
        }
      }
    };
    const { rerender } = render(<BackgroundLayer theme={htmlTheme} />);
    const container = screen.getByTestId("bg-layer-html");
    const iframe = container.querySelector("iframe")!;
    expect(iframe).not.toBeNull();
    expect(iframe.getAttribute("sandbox")).toBe("allow-scripts");
    expect(iframe.getAttribute("sandbox")).not.toContain("allow-same-origin");
    expect(iframe.getAttribute("referrerpolicy")).toBe("no-referrer");

    const initialSrcDoc = iframe.getAttribute("srcdoc");
    const postMessageSpy = vi.fn();
    Object.defineProperty(iframe, "contentWindow", {
      value: { postMessage: postMessageSpy },
      configurable: true
    });

    // Updating theme colors should postMessage ga-theme-update without regenerating srcDoc.
    const updatedTheme: ThemeConfig = {
      ...htmlTheme,
      colors: { ...htmlTheme.colors, accentPrimary: "#22D3EE" }
    };
    rerender(<BackgroundLayer theme={updatedTheme} />);
    expect(iframe.getAttribute("srcdoc")).toBe(initialSrcDoc);
    expect(postMessageSpy).toHaveBeenCalledWith(
      { type: "ga-theme-update", theme: updatedTheme },
      "*"
    );

    // Pointer events are forwarded to the sandboxed iframe.
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 120, clientY: 240 }));
    expect(postMessageSpy).toHaveBeenCalledWith(
      { type: "pointer", x: 120, y: 240 },
      "*"
    );
  });
});
