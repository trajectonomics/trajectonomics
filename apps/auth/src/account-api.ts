/**
 * The account API plugin (ADR 0008): the bearer endpoint OpenJot calls for its Live Sign-in count,
 * the session-scoped export the account page downloads, and the session-scoped sync read the Sync
 * panel makes. The paths stay in the endpoint modules so each can carry its own doc comment and tests.
 */
import type { Fetcher } from "@cloudflare/workers-types"
import { accountExport } from "./account-api-export"
import { accountSignIns } from "./account-api-sign-ins"
import { accountSync } from "./account-sync"

/** The plugin: three endpoints, a bearer-audience read, a session-scoped download and the Sync read. */
export function accountApi(input: {
	baseURL: string
	legacyIssuers?: string | undefined
	/** The sync relay's service binding. Optional: without it the Sync panel reports unavailable. */
	relay?: Fetcher | undefined
}) {
	return {
		id: "account-api",
		endpoints: {
			accountSignIns: accountSignIns(input),
			accountExport,
			accountSync: accountSync(input),
		},
	}
}
