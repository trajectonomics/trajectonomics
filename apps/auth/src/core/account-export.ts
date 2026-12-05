/**
 * The account export document (ADR 0008 §4), built from the rows the export endpoint reads.
 *
 * Every row is copied through an **allowlist** of fields, never spread: a column added to a table
 * later never leaks into the file, whatever the adapter returns. Dates leave as ISO 8601 strings in
 * UTC, and a missing value stays `null` rather than disappearing, so a reader can tell "never set"
 * from "not exported".
 *
 * Pure: rows and the request's time arrive as arguments. The AI-usage rows live in `traj-data`, so
 * the document points at them instead of copying them.
 */
import {
	ACCOUNT_EXPORT_FORMAT,
	ACCOUNT_EXPORT_VERSION,
	type AccountExport,
	type AccountExportInput,
	AI_USAGE_CONTRIBUTIONS_URL,
} from "./account-export-document"
import { booleanOf, countOf, instantOf, stringArrayOf, textOf } from "./account-export-values"
import { wordingForConsent } from "./consent-wordings"
import { consentView } from "./marketing-consent-rules"

export {
	ACCOUNT_EXPORT_FORMAT,
	ACCOUNT_EXPORT_VERSION,
	type AccountExport,
	type AccountExportInput,
	AI_USAGE_CONTRIBUTIONS_URL,
} from "./account-export-document"

/**
 * Builds the export from rows the endpoint read. Connected apps and the consent history are newest
 * first, matching the order the account page shows them in; a malformed consent row is left out
 * rather than exported with invented values.
 */
export function buildAccountExport(input: AccountExportInput): AccountExport {
	const connectedApps = input.connectedApps
		.map((row) => ({
			clientId: textOf(row.clientId),
			clientName: textOf(row.clientName),
			approvedAt: instantOf(row.approvedAt),
			scopes: stringArrayOf(row.scopes),
			resources: stringArrayOf(row.resources),
			liveSignIns: countOf(row.liveSignIns),
		}))
		.sort((left, right) => (right.approvedAt ?? "").localeCompare(left.approvedAt ?? ""))

	const consentHistory: AccountExport["consentHistory"] = []
	for (const row of input.consentHistory) {
		const view = consentView(row)
		if (view === null) continue
		consentHistory.push({
			optedIn: view.optedIn,
			wordingVersion: view.wordingVersion,
			wording: wordingForConsent(view.wordingVersion, view.language),
			source: view.source,
			language: view.language,
			givenAt: view.givenAt,
			withdrawnAt: view.withdrawnAt,
		})
	}
	consentHistory.sort((left, right) => (right.givenAt ?? "").localeCompare(left.givenAt ?? ""))

	return {
		format: ACCOUNT_EXPORT_FORMAT,
		version: ACCOUNT_EXPORT_VERSION,
		exportedAt: input.exportedAt.toISOString(),
		account: {
			id: textOf(input.account.id),
			name: textOf(input.account.name),
			email: textOf(input.account.email),
			emailVerified: booleanOf(input.account.emailVerified),
			image: textOf(input.account.image),
			createdAt: instantOf(input.account.createdAt),
			updatedAt: instantOf(input.account.updatedAt),
		},
		signInMethods: input.signInMethods.map((row) => ({
			providerId: textOf(row.providerId),
			accountId: textOf(row.accountId),
			createdAt: instantOf(row.createdAt),
		})),
		passkeys: input.passkeys.map((row) => ({
			id: textOf(row.id),
			name: textOf(row.name),
			deviceType: textOf(row.deviceType),
			backedUp: booleanOf(row.backedUp),
			createdAt: instantOf(row.createdAt),
		})),
		sessions: input.sessions.map((row) => ({
			createdAt: instantOf(row.createdAt),
			updatedAt: instantOf(row.updatedAt),
			expiresAt: instantOf(row.expiresAt),
			ipAddress: textOf(row.ipAddress),
			userAgent: textOf(row.userAgent),
		})),
		connectedApps,
		consentHistory,
		elsewhere: { aiUsageContributions: AI_USAGE_CONTRIBUTIONS_URL },
	}
}
