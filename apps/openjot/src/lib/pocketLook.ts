// The icon and colour a sub-wallet draws with. A pocket may keep its own style;
// when it has none, it follows the wallet: a wallet icon in the account's colour.

import { CAT_ICONS } from "./styleChoices.ts";
import type { Account, PocketItem } from "./types";

/** The style a pocket draws with, always a concrete icon key and `#RRGGBB` colour. */
export interface PocketLook {
  icon: string;
  color: string;
}

/** The neutral colour used when even the wallet is unknown. */
const FALLBACK_COLOR = "#64748b";

const DEFAULT_ICON = CAT_ICONS.includes("piggy-bank") ? "piggy-bank" : "wallet";

/** The pocket's own style, or the wallet's default when the pocket has none. */
export function pocketLook(
  pocket: Pick<PocketItem, "icon" | "color">,
  account: Pick<Account, "color"> | null,
): PocketLook {
  return {
    icon: pocket.icon ?? DEFAULT_ICON,
    color: pocket.color ?? account?.color ?? FALLBACK_COLOR,
  };
}
