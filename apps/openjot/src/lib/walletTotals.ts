// The Wallet tab's header split, pure so its rules are testable without a screen. Total assets
// already nets off the cards (ADR 0020 section 4), so the cash behind it is what the cards owe
// added back: cash = total + owed − invested.

import type { WalletsPayload } from "./types";

export interface HeroSplit {
  cash: number;
  invested: number;
  /** Percentages with a 3% floor so a tiny part still shows. */
  cashWidth: number;
  investedWidth: number;
}

export function heroSplit(
  payload: Pick<WalletsPayload, "totalAssetsSatang" | "investedSatang" | "owedSatang"> | null,
): HeroSplit | null {
  if (!payload || payload.investedSatang <= 0) return null;
  const cash = payload.totalAssetsSatang + payload.owedSatang - payload.investedSatang;
  if (cash < 0) return null;
  const total = cash + payload.investedSatang;
  if (total <= 0) return null;
  let cashWidth = (cash / total) * 100;
  if (cash > 0 && cashWidth < 3) cashWidth = 3;
  if (cashWidth > 97) cashWidth = 97;
  return { cash, invested: payload.investedSatang, cashWidth, investedWidth: 100 - cashWidth };
}
