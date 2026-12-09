import { type JsonObject, toBase64url } from "../../src/index"
import { fixed } from "./helpers"
import type { Row } from "./invite-check"
import { base, cardWith, checkInputs, validMac } from "./invite-values"

export const INVITE_ROWS_4: readonly Row[] = [
	[
		"join request check: a card with a name that is not NFC",
		"join-request-check",
		checkInputs(cardWith('{"name":"é","v":1}')),
		{ ok: false, problem: "bad-card" },
		"The name is checked as the join request's name.",
	],
	[
		"join request check: a card with 65 code points",
		"join-request-check",
		checkInputs(cardWith(`{"name":"${"a".repeat(65)}","v":1}`)),
		{ ok: false, problem: "bad-card" },
		"One code point over the name limit.",
	],
	[
		"join request check: a card with a control character",
		"join-request-check",
		checkInputs(cardWith('{"name":"A\\u0007B","v":1}')),
		{ ok: false, problem: "bad-card" },
		"The escape is valid JSON, and U+0007 is in Cc.",
	],
	[
		"join request check: a card with U+202E",
		"join-request-check",
		checkInputs(cardWith('{"name":"A‮B","v":1}')),
		{ ok: false, problem: "bad-card" },
		"A bidirectional override is refused.",
	],
	[
		"join request check: a card with U+200D",
		"join-request-check",
		checkInputs(cardWith('{"name":"A‍B","v":1}')),
		{ ok: false, problem: "bad-card" },
		"A zero-width joiner is refused.",
	],
	[
		"join request check: a card with keys out of order",
		"join-request-check",
		checkInputs(cardWith('{"v":1,"name":"Bo"}')),
		{ ok: false, problem: "bad-card" },
		"The card must be the JCS form, so key order matters.",
	],
	[
		"join request check: a card that is not UTF-8",
		"join-request-check",
		checkInputs(cardWith(Uint8Array.of(0x7b, 0xff, 0x7d))),
		{ ok: false, problem: "bad-card" },
		"A plaintext that is not UTF-8 is refused before it is parsed.",
	],
	[
		"join request check: a 31-byte mac",
		"join-request-check",
		checkInputs(base({ mac: toBase64url(fixed("short mac", 31)) })),
		{ ok: false, problem: "bad-shape" },
		"A MAC is 32 bytes.",
	],
	[
		"join request check: a padded mac",
		"join-request-check",
		checkInputs(base({ mac: `${validMac}=` })),
		{ ok: false, problem: "bad-shape" },
		"The text is unpadded base64url.",
	],
	[
		"join request check: a card of 385 bytes",
		"join-request-check",
		checkInputs(base({ card: toBase64url(fixed("long card", 385)) })),
		{ ok: false, problem: "bad-shape" },
		"A card is at most 384 bytes.",
	],
	[
		"join request check: an extra field",
		"join-request-check",
		checkInputs(base({ role: "admin" })),
		{ ok: false, problem: "bad-shape" },
		"The request has exactly four fields.",
	],
	[
		"join request check: not an object",
		"join-request-check",
		checkInputs(null as unknown as JsonObject),
		{ ok: false, problem: "bad-shape" },
		"Hostile input is one more refusal, never a throw.",
	],
]
