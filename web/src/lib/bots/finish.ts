import type { Card } from "@/lib/engine/cards";

/** Only a single can answer a single. Leading 2♠ forces three passes and a free last play. */
export function winningPlay(legal: Card[][], handSize: number, leading: boolean): Card[] | undefined {
  if (handSize > 5) return;
  const finish = legal.find((move) => move.length === handSize);
  if (finish) return finish;
  if (leading && handSize === 2) return legal.find((move) => move.length === 1 && move[0] === 51);
}
