# ADR 0011: One JSON reading rule for sync

## Status

Proposed, 2026-12-09. Part of the sync design that
[ADR 0002](0002-sync-moves-encrypted-records-through-spaces.md) introduces, and of layer 5 of
[ADR 0008](0008-sync-is-tested-before-it-takes-money.md) (#1419). It adds to
[ADR 0003](0003-sync-keys-root-identity-and-space-keys.md), decision 4, and changes no byte any
client already writes.

## Context

Sync has two client implementations: TypeScript (`packages/sync-core` and the `openretire` CLI) and
Rust (OpenJot, `apps/openjot/src-tauri/src/sync/`). Each one reads JSON that a relay sends (relay
bodies) and JSON it decrypts (record plaintexts). The differential run of #1419 sends the same
input to both and fails on any difference, so the rules for reading JSON must be stated once. Before
this ADR, each side followed its own parser:

| Input | TypeScript (`JSON.parse`) | Rust (serde_json) |
|---|---|---|
| A repeated member name | keeps the last value | the relay reader keeps the last value; `serde_json::Value` keeps the last value |
| Nesting | no limit of its own; `canonicalize` recursed and overflowed the stack at 15,000 to 100,000 levels, depending on the caller's stack | relay bodies at most 64 levels, record plaintexts at most 128 |
| `-0` | reads `-0`, which JCS and `u32be` write as `0` | reads `0` |
| `1e400` | reads `Infinity` | refuses the number |
| `"\ud800"` (a lone surrogate) | reads it | refuses the body |
| The member name `$serde_json::private::RawValue` | an ordinary name | the relay reader refuses it; `serde_json::Value` reads the object as raw JSON |
| Hex in a key bundle, a wrap or a sealed identity | either case | either case |
| Hex in a log entry, a notice or a wire field | lowercase only | lowercase only |

## Decision

1. **One reading rule.** A client reads every relay body and every record plaintext as an RFC 8259
   JSON text, with these rules. sync-core's `readJson(text)` and OpenJot's
   `core::json_read::read_json(text)` implement it, and the `json-read` vector op pins it
   (`packages/sync-core/vectors/json.json`). A text that breaks a rule is refused as a whole, with
   `invalid-input`.
   - **A repeated member name** keeps its last value, as `JSON.parse` does. Member order carries
     no meaning: JCS sorts members, and every reader looks a member up by name. Nothing a client signs or encrypts is the text it read: a signature covers
     bytes rebuilt from the parsed value (JCS, or a fixed binary layout), so a repeated name can't
     change what was signed. A record plaintext with a repeated name is not canonical, so decision 3
     refuses it.
   - **A number** is read as the nearest double, as `JSON.parse` rounds it. `-0` reads as `0`. A
     whole number within ±(2^53 − 1) is an integer; any other number is kept as a non-integer, which
     every protocol field and JCS then refuse. A number too large for a double (`1e400`) is refused.
     Rust turns on serde_json's `float_roundtrip` feature, because its default float parsing is not
     always correctly rounded.
   - **Nesting** is at most 64 arrays and objects deep, counting the outermost container as level 1.
     A container at level 65 is refused, even an empty one.
   - **A string or member name** whose `\u` escapes leave a lone surrogate is refused.
   - **No member name is reserved.** `$serde_json::private::RawValue` is an ordinary name, and Rust
     never reads protocol JSON through `serde_json::Value`.

   The relay body's size limit (8 MiB in OpenJot) stays a client limit, outside this rule.

2. **JCS refuses a value nested deeper than 64 levels**, on both sides, with `invalid-json-value`.
   It checks the depth before it descends, so the caller's stack never sets the limit. A record's
   `[value, clock]` pair sits three levels inside its plaintext (the record, `fields`, the pair), so
   a field value nests at most 61 levels. OpenJot's engine limit `MAX_VALUE_DEPTH` is
   `MAX_JSON_DEPTH − 3`.

3. **A record plaintext** is read with decision 1 and then re-canonicalised and compared byte for
   byte, as before (ADR 0003, decision 4). A repeated name, `-0`, a float, whitespace, unsorted keys
   or a level-65 container is refused with `invalid-plaintext`.

4. **Hex from a relay or another device is lowercase only.** Every hex string a client reads from a
   relay body, a log entry, a change, a deletion notice or a key bundle is refused when it holds an
   uppercase digit, just as a bad hex digit is refused. This was already the rule for log entries,
   notices and wire fields (`hexOfLength`). It now also covers the key bundle's
   `publicKeys.x25519` and `signature`, each wrap's `sealed` and `salt`, and `encryptedIdentity`.
   The invite code that #1526 added (ADR 0010) still reads its hex with `fromHex`; #1357 moves it
   to this rule. `fromHex` still reads either case, for trusted local input only: the vectors and a device's own
   keys. Every client writes lowercase hex, so no stored bundle changes.

5. **Each rule is a vector both clients replay.** `json.json` holds the `json-read` cases. `jcs.json`
   holds the depth cases. `negative.json` holds the record plaintexts with a repeated name, a `-0`
   and a level-65 container, and the uppercase hex in a bundle and in a wrap. `cargo test --lib
   sync::` replays them in OpenJot, and `bun test` replays them in sync-core.

### Choices the owner can reverse

- **The last value wins** for a repeated name, rather than refusing the text. That is what
  `JSON.parse` already does, and no signed byte depends on it. Refusing duplicates would need a
  hand-written parser on the TypeScript side.
- **64 levels**: protocol JSON nests 3 to 6 levels today, and 64 matches the limit OpenJot's relay
  reader already had.
- **`-0` reads as `0`**, rather than being refused. JCS already writes it as `0`.
- **Lowercase-only hex in bundles and wraps.** Both sides accepted either case there, so this
  tightens the rule without settling a disagreement. A canonical spelling stops a relay from
  re-spelling the one hex field outside a bundle's signature.

## Consequences

- The CLI reads relay bodies with `readJson` (`apps/cli/src/sync/relay/reply.ts`).
- OpenJot's relay reader moves from `sync/adapter/json.rs` to `sync/core/json_read.rs`.
  `read_relay_json` keeps the size limit and maps every refusal to `relay-bad-reply`. `parse_record`
  reads with `read_json`.
- A third client implements decision 1 and passes `json.json`; it doesn't copy either parser.
- The relay itself is untrusted (ADR 0007), so its own body parser is outside this rule.
