/** The 22-character receipt id the first feedback of a fresh stub receives. */
export const STUB_FIRST_ID: string = "0000000000000000000001"

/** The day every stub receipt says it expires. */
export const STUB_EXPIRES_ON: string = "2027-06-01"

const ID_LENGTH = 22
const SECRET_LENGTH = 43

export type StubReceipt = { secret: string; kind: string }

export type StubStore = {
	/** The receipts the stub still holds, by id. */
	receipts: Map<string, StubReceipt>
	reset: () => void
	issue: () => { id: string; secret: string; kind: string; expiresOn: string }
	status: (body: unknown) => { receipts: unknown[] }
	delete: (body: unknown) => { deleted: string[]; gone: string[] }
}

type Asked = { receipts?: { id?: string; secret?: string }[] }

function idOf(number: number): string {
	return String(number).padStart(ID_LENGTH, "0")
}

function secretOf(): string {
	return crypto.randomUUID().replaceAll("-", "").padEnd(SECRET_LENGTH, "x")
}

/** The stub's in-memory receipts, with the three answers the routes need. */
export function createStubStore(): StubStore {
	const receipts = new Map<string, StubReceipt>()
	let nextId = 1
	return {
		receipts,
		reset: () => {
			receipts.clear()
			nextId = 1
		},
		issue: () => {
			const id = idOf(nextId++)
			const stored = { secret: secretOf(), kind: "feedback" }
			receipts.set(id, stored)
			return { id, secret: stored.secret, kind: stored.kind, expiresOn: STUB_EXPIRES_ON }
		},
		status: (body) => {
			const asked = (body as Asked).receipts ?? []
			return {
				receipts: asked.map(({ id = "", secret = "" }) => {
					const held = receipts.get(id)
					if (held === undefined || held.secret !== secret) return { id, state: "gone" }
					return {
						id,
						state: "held",
						kind: held.kind,
						createdOn: "2026-12-03",
						expiresOn: STUB_EXPIRES_ON,
						attached: false,
					}
				}),
			}
		},
		delete: (body) => {
			const asked = (body as Asked).receipts ?? []
			const deleted: string[] = []
			const gone: string[] = []
			for (const { id = "", secret = "" } of asked) {
				const held = receipts.get(id)
				if (held !== undefined && held.secret === secret) {
					receipts.delete(id)
					deleted.push(id)
				} else {
					gone.push(id)
				}
			}
			return { deleted, gone }
		},
	}
}
