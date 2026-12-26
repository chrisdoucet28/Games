import type { SoloLevel } from "./soloGames";

// The computer players of Sentence Auction, alone and in class with one team.
export const AUCTION_BETS = [25, 50, 100];
// How often they are right, how much they like each bet (25, 50, 100), and how often one
// that is behind goes ALL IN on the last sentence, as the student can.
const RIVALS: Record<SoloLevel, { right: number; betWeights: number[]; allIn: number }> = {
  easy: { right: 0.65, betWeights: [1, 1, 1], allIn: 0.2 },
  medium: { right: 0.78, betWeights: [1, 2, 3], allIn: 0.4 },
  hard: { right: 0.86, betWeights: [1, 2, 3], allIn: 0.7 },
};
export type AuctionMove = { right: boolean; bet: number };

export function rivalMove(bank: number, level: SoloLevel, lastAndBehind: boolean): AuctionMove {
  const { right, betWeights, allIn } = RIVALS[level];
  const options = AUCTION_BETS.flatMap((b, i) => (b <= bank ? Array<number>(betWeights[i]).fill(b) : []));
  const bet = lastAndBehind && Math.random() < allIn ? bank : options[Math.floor(Math.random() * options.length)] ?? bank;
  return { right: Math.random() < right, bet };
}
