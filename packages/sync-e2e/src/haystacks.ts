import { readFileSync } from "node:fs"
import { basename } from "node:path"
import type { PhoneSetup, WorldState } from "./finish"
import { filesUnder, type Haystack } from "./privacy"

/** Everything the privacy search reads: the relay's storage, backups and logs, each phone's stderr and proxy, and the sink. */
export function haystacksOf(state: WorldState): Haystack[] {
	return [
		...filesUnder(state.relay.storageDir, "relay storage: "),
		...state.relay.backupFiles().map(
			(file): Haystack => ({
				label: `relay backup ${basename(file)}`,
				bytes: readFileSync(file),
			}),
		),
		{ label: "relay logs", bytes: Buffer.from(state.relay.logs()) },
		...state.phones.flatMap((setup) => [
			{ label: `phone ${setup.name} stderr`, bytes: Buffer.from(setup.phone.log()) },
			...proxyHaystacks(setup),
		]),
		...state.sink
			.records()
			.map((bytes, index): Haystack => ({ label: `sink connection ${index + 1}`, bytes })),
	]
}

/**
 * Each exchange a proxy recorded, both ways: the request line and headers, the bodies, and the reply's status line and
 * headers. `Authorization` is left out of the request's headers, because it holds the token by design.
 */
function proxyHaystacks(setup: PhoneSetup): Haystack[] {
	return setup.proxy.records().flatMap((exchange, index) => {
		const label = `proxy ${setup.name} exchange ${index + 1}`
		return [
			{ label: `${label} request head`, bytes: exchange.requestHead },
			{ label: `${label} request`, bytes: exchange.requestBody },
			{ label: `${label} reply head`, bytes: exchange.responseHead },
			{ label: `${label} reply`, bytes: exchange.responseBody },
		]
	})
}

/** A phone's own database files, where the control must find the first memo. */
export function databaseHaystacks(setup: PhoneSetup): Haystack[] {
	return filesUnder(setup.phone.dir, `phone ${setup.name} `).filter((file) =>
		file.label.includes("moojot.sqlite3"),
	)
}

/**
 * The search proves nothing over haystacks that hold nothing. The relay must have stored and logged something, and each
 * phone's proxy must have carried at least one body, or the journey did not reach the places the search reads.
 */
export function emptyProblems(state: WorldState): string[] {
	const problems: string[] = []
	const stored = filesUnder(state.relay.storageDir).reduce(
		(sum, file) => sum + file.bytes.length,
		0,
	)
	if (stored === 0) problems.push("relay storage is empty, so the search read nothing there")
	if (state.relay.logs().length === 0) problems.push("relay logs are empty")
	for (const setup of state.phones) {
		const carried = setup.proxy
			.records()
			.some((exchange) => exchange.requestBody.length > 0 || exchange.responseBody.length > 0)
		if (!carried)
			problems.push(`proxy ${setup.name} carried no body, so the phone never reached the relay`)
	}
	return problems
}
