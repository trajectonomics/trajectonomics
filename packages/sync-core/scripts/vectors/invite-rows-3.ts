import { tampered } from "./invite-builders"
import type { Row } from "./invite-check"
import { OTHER_SECRET, OTHER_SPACE, SECRET, SPACE } from "./invite-fixtures"
import { base, cardWith, checkInputs, otherCard, valid, validCard } from "./invite-values"
import { accountOf, publicKeysOf } from "./log-people"

export const INVITE_ROWS_3: readonly Row[] = [
	// Checks (ADR 0010, decision 3): shape, then MAC, then card.
	[
		"join request check: a valid request",
		"join-request-check",
		checkInputs(valid),
		{ ok: true },
		"The name and the safety code come out of a valid request.",
	],
	[
		"join request check: another secret",
		"join-request-check",
		checkInputs(valid, OTHER_SECRET),
		{ ok: false, problem: "bad-mac" },
		"The MAC is keyed by the secret.",
	],
	[
		"join request check: a changed account id",
		"join-request-check",
		checkInputs(base({ account_id: accountOf("dee") })),
		{ ok: false, problem: "bad-mac" },
		"The MAC covers the account id.",
	],
	[
		"join request check: a changed X25519 key",
		"join-request-check",
		checkInputs(
			base({ public_keys: { ...publicKeysOf("bo"), x25519: publicKeysOf("cy").x25519 } }),
		),
		{ ok: false, problem: "bad-mac" },
		"The MAC covers the X25519 key.",
	],
	[
		"join request check: a changed Ed25519 key",
		"join-request-check",
		checkInputs(
			base({ public_keys: { ...publicKeysOf("bo"), ed25519: publicKeysOf("cy").ed25519 } }),
		),
		{ ok: false, problem: "bad-mac" },
		"The MAC covers the Ed25519 key.",
	],
	[
		"join request check: another space",
		"join-request-check",
		checkInputs(valid, SECRET, OTHER_SPACE),
		{ ok: false, problem: "bad-mac" },
		"The MAC covers the space id.",
	],
	[
		"join request check: a space id with a lone surrogate",
		"join-request-check",
		checkInputs(valid, SECRET, `${SPACE.slice(0, 31)}\ud800`),
		{ error: "invalid-input" },
		"The space id decodes as text before the check runs: a lone surrogate is invalid-input, not bad-shape.",
	],
	[
		"join request check: a card from another request",
		"join-request-check",
		checkInputs(base({ card: otherCard })),
		{ ok: false, problem: "bad-card" },
		"The MAC is valid; the card's AAD names another account and keys.",
	],
	[
		"join request check: a tampered card",
		"join-request-check",
		checkInputs(base({ card: tampered(validCard) })),
		{ ok: false, problem: "bad-card" },
		"A flipped ciphertext byte fails the AEAD.",
	],
	[
		"join request check: a card with an extra key",
		"join-request-check",
		checkInputs(cardWith('{"name":"Bo","v":1,"z":2}')),
		{ ok: false, problem: "bad-card" },
		"The plaintext is not exactly name and v.",
	],
	[
		"join request check: a card with v 2",
		"join-request-check",
		checkInputs(cardWith('{"name":"Bo","v":2}')),
		{ ok: false, problem: "bad-card" },
		"v must be 1.",
	],
]
