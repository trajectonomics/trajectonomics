import type { Role } from "@trajectonomics/sync-core"
import { everMember } from "./entries"
import type { SpaceMeta, SpaceStore, Tombstone } from "./ports"
import { type CoreResponse, type Deps, refuse } from "./request"
import { memberOf } from "./roles"

/** Who may make a call on a space: `ever` for any former member (the log read), `any` for any member at the head, or the roles that may. */
export type Access = "ever" | "any" | readonly Role[]

export type SpaceView = {
	readonly store: SpaceStore
	readonly meta: SpaceMeta
	/** The caller's role at the head, or `undefined` for a former member who may read the log. */
	readonly role: Role | undefined
}

export type Gated = { readonly view: SpaceView } | { readonly response: CoreResponse }

/**
 * Admits a call on a space, or answers why not, in this order: a stranger or an unknown space is
 * `404`; a lapsed or deleted space is `410`; a former member is `403` unless the access is `ever`;
 * a member without a listed role is `403`.
 */
export function gate(deps: Deps, spaceId: string, access: Access): Gated {
	const store = deps.storage.space(spaceId)
	const meta = store.meta()
	if (meta === undefined) return { response: refuse(404, "not-found") }
	const role = memberOf(meta.state, deps.caller)?.role
	if (role === undefined && !everMember(store, deps.caller)) {
		return { response: refuse(404, "not-found") }
	}
	const gone = goneBy(store.tombstone(), access === "ever")
	if (gone !== undefined) return { response: gone }
	return admits(access, role)
		? { view: { store, meta, role } }
		: { response: refuse(403, "forbidden") }
}

function admits(access: Access, role: Role | undefined): boolean {
	if (access === "ever") return true
	if (role === undefined) return false
	return access === "any" || access.includes(role)
}

/** The `410` a tombstone answers, or `undefined` when the call may go on. Only a log read goes on past a deleted notice. */
function goneBy(tombstone: Tombstone | undefined, logRead: boolean): CoreResponse | undefined {
	if (tombstone === undefined) return undefined
	if (tombstone.kind === "lapsed") return refuse(410, "gone", { reason: "lapsed" })
	if (logRead && tombstone.notice !== null) return undefined
	return tombstone.notice === null
		? refuse(410, "gone", { reason: "deleted" })
		: refuse(410, "gone", { reason: "deleted", notice: tombstone.notice })
}
