/**
 * The export document's shape (ADR 0008 §4): the constants a reader recognises the file by, the
 * input rows the builder takes, and the document it returns. Kept apart from the builder so the
 * shape can be read on its own and each file stays small.
 */
import type {
	ExportAccount,
	ExportConnectedApp,
	ExportPasskey,
	ExportSession,
	ExportSignInMethod,
} from "./account-export-rows"
import type { ConsentLanguage, ConsentSource, StoredConsent } from "./marketing-consent-rules"

/** The value of the document's `format` key, so a reader can recognise the file. */
export const ACCOUNT_EXPORT_FORMAT = "trajectonomics-account-export"
/** The document's schema version. It changes only when an existing key changes meaning. */
export const ACCOUNT_EXPORT_VERSION = 1
/** Where the rows this file does not hold can be read. */
export const AI_USAGE_CONTRIBUTIONS_URL = "https://trajectonomics.com/data/me"

/** Everything the document is built from. The time is the request's time, passed in. */
export type AccountExportInput = {
	readonly exportedAt: Date
	readonly account: ExportAccount
	readonly signInMethods: readonly ExportSignInMethod[]
	readonly passkeys: readonly ExportPasskey[]
	readonly sessions: readonly ExportSession[]
	readonly connectedApps: readonly ExportConnectedApp[]
	readonly consentHistory: readonly StoredConsent[]
}

/** The keys the document carries, in the order ADR 0008 §4 lists them. */
export type AccountExport = {
	readonly format: typeof ACCOUNT_EXPORT_FORMAT
	readonly version: typeof ACCOUNT_EXPORT_VERSION
	readonly exportedAt: string
	readonly account: {
		readonly id: string | null
		readonly name: string | null
		readonly email: string | null
		readonly emailVerified: boolean
		readonly image: string | null
		readonly createdAt: string | null
		readonly updatedAt: string | null
	}
	readonly signInMethods: Array<{
		readonly providerId: string | null
		readonly accountId: string | null
		readonly createdAt: string | null
	}>
	readonly passkeys: Array<{
		readonly id: string | null
		readonly name: string | null
		readonly deviceType: string | null
		readonly backedUp: boolean
		readonly createdAt: string | null
	}>
	readonly sessions: Array<{
		readonly createdAt: string | null
		readonly updatedAt: string | null
		readonly expiresAt: string | null
		readonly ipAddress: string | null
		readonly userAgent: string | null
	}>
	readonly connectedApps: Array<{
		readonly clientId: string | null
		readonly clientName: string | null
		readonly approvedAt: string | null
		readonly scopes: string[]
		readonly resources: string[]
		readonly liveSignIns: number
	}>
	readonly consentHistory: Array<{
		readonly optedIn: boolean
		readonly wordingVersion: string
		readonly wording: string
		readonly source: ConsentSource
		readonly language: ConsentLanguage
		readonly givenAt: string | null
		readonly withdrawnAt: string | null
	}>
	readonly elsewhere: {
		readonly aiUsageContributions: typeof AI_USAGE_CONTRIBUTIONS_URL
	}
}
