import type { AppError } from "../../errors"

/**
 * A record the ledger cannot take, with the review codes that say why (cli ADR-0095 §6). A code is
 * the Store's own error code when the Store refused the write, or one of the sync codes below.
 */
export class Refusal extends Error {
	readonly codes: readonly string[]

	constructor(...codes: string[]) {
		super(codes.join(", "))
		this.codes = codes
	}
}

/** Stops the record with a review code. */
export function refuse(code: string): never {
	throw new Refusal(code)
}

/** Stops the record with the code of a Store failure. */
export function refuseWith(error: AppError): never {
	throw new Refusal(error.body.code)
}

/** A record whose fields are not the shape the mapping reads (cli ADR-0095 §4). */
export function malformed(): never {
	throw new Refusal("malformed-record")
}

/** The record belongs to an entity the ledger does not hold (only the personal entity is held). */
export function otherEntity(): never {
	throw new Refusal("other-entity")
}
