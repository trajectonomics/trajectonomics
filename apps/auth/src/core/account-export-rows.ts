/**
 * The adapter rows the account export reads (ADR 0008 §4). Every row type names only the fields
 * the document copies; anything else a row carries is ignored, which is what keeps a later column
 * out of the file.
 */

/** The `user` row, read for the allowlisted fields only. */
export type ExportAccount = {
	readonly id?: unknown
	readonly name?: unknown
	readonly email?: unknown
	readonly emailVerified?: unknown
	readonly image?: unknown
	readonly createdAt?: unknown
	readonly updatedAt?: unknown
}

/** One `account` row: a sign-in method, without its tokens or password. */
export type ExportSignInMethod = {
	readonly providerId?: unknown
	readonly accountId?: unknown
	readonly createdAt?: unknown
}

/** One `passkey` row, without its credential material. */
export type ExportPasskey = {
	readonly id?: unknown
	readonly name?: unknown
	readonly deviceType?: unknown
	readonly backedUp?: unknown
	readonly createdAt?: unknown
}

/** One `session` row, without its token. */
export type ExportSession = {
	readonly createdAt?: unknown
	readonly updatedAt?: unknown
	readonly expiresAt?: unknown
	readonly ipAddress?: unknown
	readonly userAgent?: unknown
}

/** One connected app, as the endpoint joins a consent to its client and its live chain count. */
export type ExportConnectedApp = {
	readonly clientId?: unknown
	readonly clientName?: unknown
	readonly approvedAt?: unknown
	readonly scopes?: unknown
	readonly resources?: unknown
	readonly liveSignIns?: unknown
}
