import type { AccountType } from "../../contract"
import type { IconName } from "../routes"

/** The icon each account type draws, from the navigation's own set. */
const ACCOUNT_TYPE_ICONS: Readonly<Record<AccountType, IconName>> = {
	asset: "wallet",
	liability: "landmark",
	equity: "receipt",
	income: "trending-up",
	expense: "trending-down",
}

/** The icon an account type's rows draw. The heading's word beside it names the type, so the icon adds no tone. */
export function accountTypeIcon(type: AccountType): IconName {
	return ACCOUNT_TYPE_ICONS[type]
}
