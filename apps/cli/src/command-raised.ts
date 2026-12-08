import type { ValuationRaised } from "./account/value/codes"
import type { FeedbackRaised } from "./feedback/codes"
import type { SyncRaised } from "./sync/error-codes"

/** The codes a write command raises itself, from the accounts it maps, before the store is asked to write. */
export type CommandRaised =
	// tx add's opening form.
	| "liability_opening_positive"
	// tx add and tx import, from the two accounts they map.
	| "same_account"
	| ValuationRaised
	| FeedbackRaised

/** Every code raised outside the store: a command's own, or a sync module's, which no command calls yet (openretire ADR-0095). */
export type NonStoreRaised = CommandRaised | SyncRaised
