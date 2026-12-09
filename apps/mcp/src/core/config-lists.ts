import { isAccountId } from "@trajectonomics/sync-core"

/** A client bearer token must be at least this long, as the relay's own token must be. */
export const MIN_TOKEN_CHARS = 32

const SPACE_ID = /^[0-9a-f]{32}$/

/** Appends one problem and yields `undefined`, so a failed parse reads as one line. */
export function problem(errors: string[], text: string): undefined {
	errors.push(text)
	return undefined
}

/** Splits `key=value` on the first `=`, so a value may itself carry `=` (a token can). */
function pairOf(entry: string): readonly [string, string | undefined] {
	const at = entry.indexOf("=")
	return at < 0 ? [entry, undefined] : [entry.slice(0, at), entry.slice(at + 1)]
}

/** The client tokens (`MCP_TOKENS`): `accountId=token` pairs, one per person. */
export function tokensOf(
	env: Readonly<Record<string, string | undefined>>,
	errors: string[],
): ReadonlyMap<string, string> {
	const text = env["MCP_TOKENS"]
	const tokens = new Map<string, string>()
	if (text === undefined || text.trim() === "") {
		problem(errors, "MCP_TOKENS is required: accountId=token pairs, one bearer token per person")
		return tokens
	}
	for (const entry of text.split(",")) tokenEntryOf(entry, tokens, errors)
	return tokens
}

function tokenEntryOf(entry: string, tokens: Map<string, string>, errors: string[]): void {
	const [accountId, token] = pairOf(entry)
	if (token === undefined || !isAccountId(accountId)) {
		problem(errors, "an MCP_TOKENS entry is not accountId=token")
	} else if (token.length < MIN_TOKEN_CHARS) {
		problem(errors, `the token for account ${accountId} is under ${MIN_TOKEN_CHARS} characters`)
	} else if (tokens.has(accountId)) {
		problem(errors, `MCP_TOKENS names account ${accountId} twice`)
	} else if ([...tokens.values()].includes(token)) {
		problem(errors, "MCP_TOKENS repeats one token value for two accounts")
	} else {
		tokens.set(accountId, token)
	}
}

/** The provisioning grants (`MCP_GRANTS`): `accountId=spaceId,...` groups separated by `;`. */
export function grantsOf(
	env: Readonly<Record<string, string | undefined>>,
	tokens: ReadonlyMap<string, string>,
	errors: string[],
): ReadonlyMap<string, readonly string[]> {
	const text = env["MCP_GRANTS"]
	const grants = new Map<string, readonly string[]>()
	if (text === undefined || text.trim() === "") return grants
	for (const group of text.split(";")) grantGroupOf(group, tokens, grants, errors)
	return grants
}

function grantGroupOf(
	group: string,
	tokens: ReadonlyMap<string, string>,
	grants: Map<string, readonly string[]>,
	errors: string[],
): void {
	const [accountId, spaces] = pairOf(group)
	if (spaces === undefined || !isAccountId(accountId)) {
		problem(errors, "an MCP_GRANTS group is not accountId=spaceId,...")
	} else if (!tokens.has(accountId)) {
		problem(errors, `MCP_GRANTS names account ${accountId}, which has no token in MCP_TOKENS`)
	} else {
		grants.set(accountId, spacesOf(spaces, accountId, errors))
	}
}

function spacesOf(text: string, accountId: string, errors: string[]): readonly string[] {
	const spaces = text.split(",").filter((space) => space !== "")
	if (spaces.length === 0 || spaces.some((space) => !SPACE_ID.test(space))) {
		problem(
			errors,
			`MCP_GRANTS for account ${accountId} holds a space id that is not 32 lowercase hex characters`,
		)
	}
	return spaces
}
