import { fromHex, toBase64url } from "../../src/index"
import { KIT_ID, KIT_KEY, LINK_DEFAULT, OWNER } from "./kit-fixtures"
import { casesOf } from "./ops"

/** The kit link rows: the format and parse of a printed kit's link (ADR 0012, decision 3). */
export async function kitLinkCases() {
	return casesOf([
		[
			"kit-link: the default relay is not written",
			"kit-link-format",
			{ owner: OWNER, kitId: KIT_ID, kitKey: KIT_KEY },
			"ADR 0012, decision 3: the link names no relay for the default one.",
		],
		[
			"kit-link: a custom relay is written",
			"kit-link-format",
			{ owner: OWNER, kitId: KIT_ID, kitKey: KIT_KEY, relay: "https://relay.example.org" },
			"r is appended only for a non-default relay.",
		],
		[
			"kit-link: an uppercase kit id is refused",
			"kit-link-format",
			{ owner: OWNER, kitId: KIT_ID.toUpperCase(), kitKey: KIT_KEY },
			"A kit id is 32 lowercase hex characters.",
		],
		[
			"kit-link: a relay with a trailing slash is refused",
			"kit-link-format",
			{ owner: OWNER, kitId: KIT_ID, kitKey: KIT_KEY, relay: "https://relay.example.org/" },
			"A relay is a canonical origin.",
		],
		[
			"kit-link: a default-relay link parses",
			"kit-link-parse",
			{ link: LINK_DEFAULT },
			"A link with no r names the default relay, so the parse has no relay field.",
		],
		[
			"kit-link: a custom-relay link parses",
			"kit-link-parse",
			{ link: `${LINK_DEFAULT}&r=https%3A%2F%2Frelay.example.org` },
			"r is percent-decoded once to the relay origin.",
		],
		[
			"kit-link: an unknown key is refused",
			"kit-link-parse",
			{ link: `${LINK_DEFAULT}&x=1` },
			"Only a, i, k and r are allowed.",
		],
		[
			"kit-link: a link missing its key is refused",
			"kit-link-parse",
			{ link: `trajectonomics-kit:v1?a=${OWNER}&i=${KIT_ID}` },
			"a, i and k are each required.",
		],
		[
			"kit-link: a link with the wrong prefix is refused",
			"kit-link-parse",
			{
				link: `https://trajectonomics.com/join?a=${OWNER}&i=${KIT_ID}&k=${toBase64url(fromHex(KIT_KEY))}`,
			},
			"A kit link starts with the kit prefix.",
		],
		[
			"kit-link: an r that names the default relay is refused",
			"kit-link-parse",
			{ link: `${LINK_DEFAULT}&r=https%3A%2F%2Fsync.trajectonomics.com` },
			"The default relay is never written out, so it is never read in.",
		],
		[
			"kit-link: a non-canonical percent escape is refused",
			"kit-link-parse",
			{ link: `trajectonomics-kit:v1?a=acc%2Dana&i=${KIT_ID}&k=${toBase64url(fromHex(KIT_KEY))}` },
			"a is decoded once and must be the spelling encodeURIComponent gives.",
		],
		[
			"kit-link: a malformed percent escape is refused",
			"kit-link-parse",
			{ link: `trajectonomics-kit:v1?a=%ZZ&i=${KIT_ID}&k=${toBase64url(fromHex(KIT_KEY))}` },
			"A percent escape must be two hex digits.",
		],
	])
}
