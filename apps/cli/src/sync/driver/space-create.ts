import { entryHash, toBase64url } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { newPersonalSpace, type PersonalSpace } from "../keys/space"
import { relayError } from "../relay/failure"
import type { LogEnvelope } from "../relay/log-calls"
import type { Session } from "./session"
import { nameOf } from "./share-names"
import { identityOf } from "./shared"
import { moveHousehold } from "./space-household"
import { recordSpace } from "./space-records"
import { ledgerSpaceOf, personalSpaceOf } from "./spaces"
import { startSpace } from "./start-space"
import { wireOf } from "./wire"

/** What `sync space create` asks for (ADR 0010, decision 6): the kind, the names and, for a summary, its types. */
export type CreateInput = {
	readonly kind: "household" | "summary"
	readonly name: string
	readonly myName: string
	readonly summaries: readonly string[]
}

/** The space `sync space create` made: its id, kind and name. */
export type CreatedSpace = {
	readonly spaceId: string
	readonly kind: "household" | "summary"
	readonly name: string
}

/** The personal space and the names, checked before anything is posted. */
type Checked = { readonly personal: string; readonly name: string; readonly myName: string }

/**
 * Makes a new space this account founds (ADR 0010, decisions 6 and 7). Its genesis, signed and sealed to this account, is
 * posted first; its records are written, and the personal space's `sync.joined` names it, which pushes them. A household
 * then moves the ledger there, seeds it, and writes `sync.ledger` last, so another device switches only to a seeded space.
 */
export async function createSpace(
	session: Session,
	input: CreateInput,
): Promise<CreatedSpace | AppError> {
	const checked = preflight(session, input)
	if (isAppError(checked)) return checked
	const made = await newPersonalSpace({
		accountId: session.keys.accountId,
		identity: identityOf(session.keys),
		random: session.random,
	})
	const founded = await founding(session, made, input.kind)
	if (founded !== undefined) return founded
	const genesis = toBase64url(entryHash(made.genesis))
	const recorded = await recordSpace(session, {
		personal: checked.personal,
		spaceId: made.spaceId,
		genesis,
		input,
		name: checked.name,
		myName: checked.myName,
	})
	if (recorded !== undefined) return recorded
	if (input.kind === "household") {
		const moved = await moveHousehold(session, checked.personal, made.spaceId, genesis)
		if (moved !== undefined) return moved
	}
	return { spaceId: made.spaceId, kind: input.kind, name: checked.name }
}

/**
 * The refusals before anything is posted: a personal space to found from, valid names, distinct summary types, and a
 * household only from a ledger of its own (ADR 0010, decision 6).
 */
function preflight(session: Session, input: CreateInput): Checked | AppError {
	const personal = personalSpaceOf(session.db)
	if (personal === null) return fail("sync_not_set_up")
	const name = nameOf(input.name)
	const myName = nameOf(input.myName)
	if (name === undefined || myName === undefined) return fail("sync_bad_name")
	if (new Set(input.summaries).size !== input.summaries.length) {
		return fail("invalid_input", {
			message: "Each summary type may be named once.",
			path: "summary",
		})
	}
	if (input.kind === "household" && ledgerSpaceOf(session.db) !== personal) {
		return fail("sync_already_in_household")
	}
	return { personal, name, myName }
}

/** Posts a new space's genesis, then starts its sync state from the entries this device wrote (ADR-0095 §2, §3). */
async function founding(
	session: Session,
	made: PersonalSpace,
	kind: "household" | "summary",
): Promise<AppError | undefined> {
	const created = await session.relay.createSpace(made.genesis, made.envelopes)
	if (!created.ok) return relayError(created)
	const envelopes: LogEnvelope[] = made.envelopes.map((envelope) => ({
		n: 0,
		recipient: envelope.recipient,
		epoch: envelope.epoch,
		sealed: envelope.sealed,
	}))
	return startSpace(
		session,
		made.spaceId,
		kind,
		{ entries: [made.genesis], envelopes, generation: created.body.generation },
		new Map([[0, made.envelopes.map(wireOf)]]),
	)
}
