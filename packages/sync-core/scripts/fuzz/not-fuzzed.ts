/**
 * The vector operations no fuzz target is the op of, each with why. `coverage.test.ts` fails when a
 * vector names an op that is neither here nor a target's, and when an entry here is fuzzed or unused.
 */
export const NOT_FUZZED: Record<string, string> = {
	bundle: "a generator; its outputs seed the verifier targets",
	"bundle-signed-previous": "a generator; not a parser: no target reads its outputs",
	"kit-auth-derive": "a generator; not a parser: no target reads its outputs",
	"kit-challenge-message": "a generator; not a parser: no target reads its outputs",
	"kit-challenge-sign": "a generator; not a parser: no target reads its outputs",
	"kit-link-format": "a generator; not a parser: no target reads its outputs",
	"key-change-request-message": "a generator; not a parser: no target reads its outputs",
	"key-change-request-sign": "a generator; not a parser: no target reads its outputs",
	"change-sign": "a generator; its outputs seed the verifier targets",
	envelope: "a generator; its outputs seed the verifier targets",
	record: "a generator; its outputs seed the verifier targets",
	"recovery-wrap": "a generator; its outputs seed the verifier targets",
	"emergency-wrap": "a generator; its outputs seed the verifier targets",
	"blind-id": "a generator; not a parser: no target reads its outputs",
	label: "a generator; not a parser: no target reads its outputs",
	"password-kdf": "a generator; not a parser: no target reads its outputs",
	"password-wrap": "a generator; not a parser: no target reads its outputs",
	"recovery-key-encode": "a generator; not a parser: no target reads its outputs",
	"record-key": "a generator; not a parser: no target reads its outputs",
	"clock-tick": "a generator; not a parser: no target reads its outputs",
	"deletion-sign": "a generator; not a parser: no target reads its outputs",
	"log-trace": "prefixes of log-replay, which is fuzzed",
	"hpke-open": "no accepted vector; HPKE open is fuzzed through envelope-open",
	"invite-id":
		"a generator; not a parser: a pure function of the secret, and no target reads its output",
	"join-request-make": "a generator; its output seeds join-request-check, which is fuzzed",
	"invite-link-format": "a generator; its output seeds invite-link-parse, which is fuzzed",
	"log-author":
		"a generator; its entries are checked by log-replay (fuzzed) and by the author vectors",
}
