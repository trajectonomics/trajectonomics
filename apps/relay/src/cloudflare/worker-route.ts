const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null

/** The `entry` a create or a log append carries, when the body has one. */
function entryOf(body: unknown): Record<string, unknown> | undefined {
	if (!isRecord(body) || !isRecord(body["entry"])) return undefined
	return body["entry"]
}

/** A create's space id, when its body names one as a string. Otherwise the core answers the create itself. */
export function createSpaceIdOf(body: unknown): string | undefined {
	const id = entryOf(body)?.["space_id"]
	return typeof id === "string" ? id : undefined
}

/** The account a log append names in its body (a transfer names its new owner). Its plan is read too. */
export function namedAccountOf(body: unknown): string | undefined {
	const inner = entryOf(body)?.["body"]
	if (!isRecord(inner)) return undefined
	const accountId = inner["account_id"]
	return typeof accountId === "string" ? accountId : undefined
}

/** `POST /v1/spaces`, the call the create limit counts. */
export function isCreate(request: { readonly method: string; readonly path: string }): boolean {
	return request.method === "POST" && request.path === "/v1/spaces"
}
