import type { DashboardCardDto } from "@game-dashboard/shared";
import { GameCard } from "./GameCard";

export function GameCardGrid({
  cards,
  onOpenDrawer,
  onViewScreenshot
}: {
  cards: DashboardCardDto[];
  onOpenDrawer: (card: DashboardCardDto) => void;
  onViewScreenshot: (url: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
      {cards.map((card) => (
        <GameCard
          key={card.source.id}
          card={card}
          onOpenDrawer={onOpenDrawer}
          onViewScreenshot={onViewScreenshot}
        />
      ))}
    </div>
  );
}
