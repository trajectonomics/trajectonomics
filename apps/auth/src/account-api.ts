/**
 * The account API plugin (ADR 0008): the bearer endpoint OpenJot calls for its Live Sign-in count
 * and the session-scoped export the account page downloads. The paths stay in the two endpoint
 * modules so each can carry its own doc comment and tests.
 */
import { accountExport } from "./account-api-export"
import { accountSignIns } from "./account-api-sign-ins"

/** The plugin: two endpoints, one bearer-audience read and one session-scoped download. */
export function accountApi(input: { baseURL: string; legacyIssuers?: string | undefined }) {
	return {
		id: "account-api",
		endpoints: {
			accountSignIns: accountSignIns(input),
			accountExport,
		},
	}
}
