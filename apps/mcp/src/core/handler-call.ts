import { syncSpace } from "../sync/reader"
import { freshSpace, type SpaceState } from "../sync/store"
import type { HandlerDeps } from "./handler"
import { firstLine, readerDepsOf } from "./handler-shared"
import { dispatchTool } from "./tools"
import { ToolProblem } from "./tools-shared"

/** Runs one tool: syncs the granted space first, then answers from the decrypted records. */
export async function callTool(
	deps: HandlerDeps,
	accountId: string,
	name: string,
	args: unknown,
): Promise<unknown> {
	const grants = await deps.store.grantsOf(accountId)
	if (name === "spaces") return dispatchTool(name, args, await syncAll(deps, accountId, grants))
	const spaceId = pickSpace(grants, args)
	const state = await syncOne(deps, accountId, spaceId)
	return dispatchTool(name, args, [state])
}

async function syncAll(
	deps: HandlerDeps,
	accountId: string,
	grants: readonly string[],
): Promise<readonly SpaceState[]> {
	const states: SpaceState[] = []
	for (const spaceId of grants) {
		try {
			states.push(await syncOne(deps, accountId, spaceId))
		} catch (error) {
			const cached = await deps.store.loadSpace(accountId, spaceId)
			states.push(cached ?? { ...freshSpace(spaceId), problems: [`sync:${firstLine(error)}`] })
		}
	}
	return states
}

async function syncOne(deps: HandlerDeps, accountId: string, spaceId: string): Promise<SpaceState> {
	const sync = deps.syncSpaceFn ?? syncSpace
	let state: SpaceState
	try {
		state = await sync(readerDepsOf(deps), deps.store, accountId, spaceId, (deps.now ?? Date.now)())
	} catch (error) {
		throw new ToolProblem(`sync failed: ${firstLine(error)}`)
	}
	if (state.revoked) {
		throw new ToolProblem(
			state.problems.includes("deleted")
				? "this space was deleted by its owner"
				: "access to this space was revoked in OpenJot; ask the owner to invite this server again",
		)
	}
	if (state.log !== null && !state.wasMember)
		throw new ToolProblem("waiting for the owner to approve this server in OpenJot")
	if (state.log === null)
		throw new ToolProblem("this space has not synced yet; the spaces tool shows why")
	return state
}

function pickSpace(grants: readonly string[], args: unknown): string {
	const wanted =
		typeof args === "object" && args !== null
			? (args as { space_id?: unknown }).space_id
			: undefined
	if (typeof wanted === "string" && wanted !== "") {
		if (!grants.includes(wanted))
			throw new ToolProblem(
				`space ${wanted} is not granted to this account; granted: ${grants.join(", ") || "none"}`,
			)
		return wanted
	}
	if (grants.length === 1) return grants[0] as string
	if (grants.length === 0)
		throw new ToolProblem(
			"no space is granted yet; create an invite in OpenJot and POST it to /setup/invite",
		)
	throw new ToolProblem(`pass space_id: one of ${grants.join(", ")}`)
}
