/**
 * The record of one product-update send, declared for Better Auth's schema generator.
 *
 * `id` is the operator's `updateId`, so the table is also the idempotency key: a second send for the
 * same update cannot start. The row is written before the first email and updated after the last,
 * and a send that delivered nothing deletes it so a retry can proceed (ADR 0009).
 */
export function marketingSendSchema() {
	return {
		marketingSend: {
			fields: {
				startedAt: { type: "date" as const, required: true },
				completedAt: { type: "date" as const, required: false },
				recipientCount: { type: "number" as const, required: true },
				sentCount: { type: "number" as const, required: true },
				failedCount: { type: "number" as const, required: true },
			},
		},
	}
}
