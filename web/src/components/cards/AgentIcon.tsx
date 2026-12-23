import { useEffect, useState } from "react";
import { Gamepad2 } from "lucide-react";
import type { GameSourceDto, ThemeConfig } from "@game-dashboard/shared";
import { useTheme } from "../../theme/ThemeProvider";

export function resolveAgentIconSrc(
  source: Pick<GameSourceDto, "slug" | "adapterType" | "iconUrl">,
  theme: ThemeConfig
): string | null {
  if (source.iconUrl && source.iconUrl.trim().length > 0) {
    return source.iconUrl.trim();
  }
  const bySlug = theme.agentIcons.bySlug[source.slug];
  if (bySlug && bySlug.trim().length > 0) {
    return bySlug.trim();
  }
  const byAdapter = theme.agentIcons.byAdapter[source.adapterType];
  if (byAdapter && byAdapter.trim().length > 0) {
    return byAdapter.trim();
  }
  return null;
}

export function AgentIcon({
  source,
  sizePx,
  radiusPx
}: {
  source: Pick<GameSourceDto, "slug" | "adapterType" | "iconUrl" | "accentColor" | "gameTitle">;
  sizePx?: number;
  radiusPx?: number;
}) {
  const { theme } = useTheme();
  const src = resolveAgentIconSrc(source, theme);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const finalSize = sizePx ?? theme.agentIcons.sizePx;
  const finalRadius = radiusPx ?? Math.min(theme.agentIcons.radiusPx, Math.round(finalSize / 2));

  return (
    <div
      data-testid="agent-icon"
      className="flex shrink-0 items-center justify-center overflow-hidden border"
      style={{
        width: `${finalSize}px`,
        height: `${finalSize}px`,
        borderRadius: `${finalRadius}px`,
        borderColor: `color-mix(in srgb, ${source.accentColor} 40%, transparent)`,
        backgroundColor: `color-mix(in srgb, ${source.accentColor} 14%, transparent)`,
        color: source.accentColor
      }}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={source.gameTitle}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <Gamepad2
          style={{
            width: `${Math.round(finalSize * 0.52)}px`,
            height: `${Math.round(finalSize * 0.52)}px`
          }}
        />
      )}
    </div>
  );
}
