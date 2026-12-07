# ADR 0003: Sync keys: an account root key, identity keys and space keys

## Status

Proposed, 2026-12-07 (owner, thread "live sync status and E2E design"; #953 item 4). Part of the
sync design that [ADR 0002](0002-sync-moves-encrypted-records-through-spaces.md) introduces.

## Context

Data is encrypted on the device, and only people the owner chose can decrypt it (ADR 0002). Keys
must survive a lost phone, a forgotten password and a password change. Sharing part of the data
must not hand over the rest. The platform (`platform.trajectonomics.com`) signs people in with
Google, GitHub, LINE and passkeys, so there is no platform password to derive keys from, and keys
never pass through the platform (auth ADR 0001).

## Decision

1. **Four layers of keys:**

   ```
   Sync password ──Argon2id──┐
   Recovery key ───HKDF──────┼─ each unwraps ─► Account root key (ARK, 32 bytes)
   Emergency kit key ─HKDF───┘                       │ encrypts
                                                     ▼
                                Identity keys: X25519 (to receive) + Ed25519 (to sign)
                                                     │ each member's X25519 key opens
                                                     ▼
                                Key envelope for (space, epoch) ─► Space key + Index key
                                                                        │ encrypt / blind
                                                                        ▼
                                                                    Records
   ```

   - The **sync password** is set when someone first turns on Sync. It is not a sign-in password,
     and it never leaves the device.
   - The **account root key** is 32 random bytes made on the first device. It changes when the
     person rotates it, and after an emergency kit is used (decision 9).
   - The **identity keys** belong to the account, not to a device. Their public halves are how
     other people share with the account.
   - The **space key** is one per space per epoch (ADR 0004). The **index key** is one per space,
     for its whole life, and makes blind ids.
2. **Suite 1.** Every ciphertext and wrap starts with the suite byte `0x01`, which means:

   | Job | Primitive |
   |---|---|
   | Encrypt with a symmetric key | XChaCha20-Poly1305, 24-byte random nonce |
   | Seal a key to a public key | HPKE base mode, RFC 9180: DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, ChaCha20-Poly1305 |
   | Sign | Ed25519 |
   | Derive subkeys | HKDF-SHA256 |
   | Blind ids, MACs | HMAC-SHA256 |
   | Hash | SHA-256 |
   | Stretch the sync password | Argon2id, 64 MiB, 3 passes, 1 lane, 16-byte salt, 32-byte output |

   The Argon2id parameters are stored with each password wrap, so a later suite can raise them
   by re-wrapping on the next unlock. A new suite number is how any primitive changes; devices
   read every suite they know and write the newest.
3. **Every use of a key is bound to its purpose** with a fixed label, so a ciphertext made for one
   purpose can't be replayed as another:

   | Label | Used for |
   |---|---|
   | `trajectonomics sync v1 ark password` | AAD of the password wrap, followed by the account id and the Argon2id parameters |
   | `trajectonomics sync v1 ark recovery` | HKDF info for the recovery key, and AAD of its wrap |
   | `trajectonomics sync v1 ark emergency` | HKDF info for an emergency kit key, and AAD of its wrap, followed by the kit id |
   | `trajectonomics sync v1 identity` | AAD of the identity private keys under the ARK |
   | `trajectonomics sync v1 envelope` | HPKE `info`, followed by space id, epoch (u32 big-endian) and recipient id |
   | `trajectonomics sync v1 record` | HKDF info deriving the record key from the space key |
   | `trajectonomics sync v1 change` | Prefix of the signed bytes of a change |
   | `trajectonomics sync v1 log` | Prefix of the signed bytes of a membership entry |
   | `trajectonomics sync v1 bundle` | Prefix of the signed bytes of a key bundle |
   | `trajectonomics sync v1 space delete` | Prefix of the signed bytes of a space's deletion notice: `label ‖ space_id ‖ log_head` (ADR 0004, decision 10) |
   | `trajectonomics sync v1 key commit` | Prefix of an epoch's key commitment: `SHA-256(label ‖ space_id ‖ epoch ‖ space key ‖ index key)` (ADR 0004) |
   | `trajectonomics sync v1 invite id` | Prefix hashed with the invite secret to make the invite id |
   | `trajectonomics sync v1 invite mac` | HKDF info deriving the join request's HMAC key from the invite secret |
   | `trajectonomics sync v1 invite card` | HKDF info deriving the card's encryption key from the invite secret |
   | `trajectonomics sync v1 kit auth` | HKDF info deriving an emergency kit's Ed25519 sign-in seed from its kit key |

   **Signatures are strict Ed25519** (RFC 8032 §5.1.7 with canonical encodings and small-order
   points rejected) in both languages. `@noble/curves` is used with its ZIP-215 mode off, and
   `ed25519-dalek` with `verify_strict` plus an explicit check that the public key's encoding is
   canonical, which `verify_strict` may not make; the TypeScript side refuses it too. The vectors
   include signatures that only one mode accepts, among them one with a mixed-order R.

   **Encoding rules for every `‖`** (fixed after slice 1 of #1354 found them unstated):
   - Strings are UTF-8.
   - Integers are big-endian (`epoch` is u32).
   - Ids that are bytes (`space_id`, `blind_id`, `log_head`) have fixed lengths.
   - **Every variable-length string inside a concatenation** (account id, `author`, recipient
     id, kit id, the Argon2id parameter string) **is preceded by its byte length as a u16
     big-endian.** Without the prefix, `"abc6" ‖ "5536:3:1"` and `"abc" ‖ "65536:3:1"` would be
     the same bytes. Labels are fixed strings and take no prefix.
   - The one exception is the blind id's `type ‖ 0x00 ‖ id`, which a `type` containing no NUL
     keeps unambiguous; a `type` with a NUL is rejected.

   **HPKE's ephemeral key** comes from `DeriveKeyPair` (RFC 9180 §7.1.3) applied to 32 random
   bytes from the caller, so the core stays pure (decision 10). In `@hpke/core` that is its
   `ekm` input. Both languages prove they implement HPKE correctly with RFC 9180's own
   known-answer test for DHKEM(X25519, HKDF-SHA256), HKDF-SHA256 and ChaCha20-Poly1305 in base
   mode (Appendix A.2.1), alongside the project's vectors.
4. **A record is encrypted like this:**
   - The plaintext is the RFC 8785 (JCS) canonical JSON of `{v: 1, type, id, fields, device}`.
     `fields` maps each field name to `[value, clock]` (ADR 0006). JCS is already how `traj`
     stores scenarios. **A plaintext holds no floating-point numbers:** amounts and clocks are
     strings and counters are small integers. JCS then needs no number formatting, and the
     Rust side implements it with a short function and the shared vectors, not a crate.
   - The record key is `HKDF(space key of the epoch, info = record label)`.
   - The AAD is `suite ‖ space_id ‖ epoch ‖ blind_id`. This binds the ciphertext to its space,
     epoch and slot, so the relay can't move a change to another record or another space.
   - The stored ciphertext is `suite ‖ nonce ‖ AEAD output`.
   - The signature is Ed25519 by the author's identity key, over
     `change label ‖ space_id ‖ author ‖ epoch ‖ log_head ‖ blind_id ‖ SHA-256(ciphertext) ‖ cause`.
     `cause` is one tag byte: `0x00` for no cause, `0x01` then `u32be(n)` for a log entry number
     `n`, and `0x02` for `restore`. Changing or adding a cause breaks the signature.
     `log_head` is the hash of the newest membership entry the author's device had applied. A
     device that doesn't know that entry has been shown a different log, and warns (ADR 0004).
   - The blind id is `HMAC-SHA256(index key, type ‖ 0x00 ‖ id)`, first 16 bytes. The index key
     doesn't change between epochs, so a record keeps its slot after a key rotation.
5. **The key bundle** is the one object the relay keeps per account (`PUT /v1/me/keys`, with a
   `version` check). It holds:
   - the public identity keys, signed by the identity signing key;
   - the identity private keys, encrypted under the ARK;
   - one wrap of the ARK for each way in: the sync password (with salt and parameters), the
     recovery key, and each emergency kit (ADR 0005);
   - a `version` number.

   The whole bundle, including `version`, is signed by the identity signing key. Each device
   remembers the highest `version` it has seen, and refuses an older bundle, so the relay can't
   serve back a wrap that was replaced. A device reading Argon2id parameters clamps them: never
   below suite 1's, and never above 1 GiB, 10 passes and 16 lanes. A relay therefore can't make a
   device hang by inflating them. The function that opens a wrap without clamping exists only for
   the vectors, and the package's public entry point doesn't export it.

   Wire formats: the identity private keys are one ciphertext of `X25519 private ‖ Ed25519 seed`
   (64 bytes); an envelope is `suite ‖ HPKE enc ‖ HPKE ciphertext`; the recovery and kit KEKs use
   an empty HKDF salt.

   The **safety code** of an account is the first 20 bytes of
   `SHA-256(X25519 public ‖ Ed25519 public)`, shown as five groups of eight digits. Two people
   can compare it in person, and it changes only when identity keys rotate.
6. **The recovery key** is 32 random bytes, shown once when Sync is turned on. It is written as
   56 Crockford base32 characters in 14 groups of four: 280 bits, made of the 256-bit key and a
   24-bit check (the first 3 bytes of its SHA-256). A typo is caught before it is tried. The
   printable sheet has the same characters and a QR code. It unlocks with HKDF, not Argon2id,
   because it is already 256 random bits. An emergency kit key (ADR 0005) is written the same way.
7. **The sync password must be at least 12 characters with a zxcvbn strength estimate of 4 out of
   4**, checked on the device. Alternatively the person accepts a passphrase the app generates:
   six words from a 7,776-word list, about 77 bits. The relay holds the password wrap, so a weak
   password could be guessed offline (ADR 0007); score 3 allows passwords that a rented GPU farm
   could guess within days at suite 1's cost.

   **The password is Unicode-normalised to NFC before it is encoded** (as RFC 8265's
   OpaqueString profile does). Otherwise a Thai password typed on two keyboards could produce
   different code points, and the same person would be refused on their second device.

   *Considered and rejected for now:* mixing a device-held secret into the password, as
   1Password's Secret Key does. It defeats offline guessing, but every new device would need
   that secret as well as the password, and people already have a recovery key to keep safe.
   Revisit it if the relay database is ever exposed.
8. **Each device keeps the ARK in the platform's key store:**
   - **Android:** wrapped with a non-exportable Android Keystore key, the same way OpenJot already
     stores its sign-in token.
   - **Desktop app:** the OS keychain.
   - **`openretire` CLI:** a file `sync/keys.json` under its home directory, mode `0600`, with the
     ARK wrapped by the OS keychain when one exists. On a machine without a keychain the file
     holds the ARK in the clear, and `openretire sync status` says so.
9. **Operations:**

   | When | What happens | Data re-encrypted? |
   |---|---|---|
   | Turn on Sync | Make the ARK, identity keys and personal space; set the sync password; show the recovery key | – |
   | Add a device | Sign in to the platform, fetch the key bundle, unlock with the sync password or recovery key | No |
   | Change the sync password | New salt, new password wrap, `PUT` the bundle | No |
   | Forgot the sync password | Unlock with the recovery key, then set a new password | No |
   | Lost the recovery key | On an unlocked device: make a new one, replace its wrap, show it once | No |
   | Lost a device | "Sign out everywhere" on the account page revokes its tokens, so it can't fetch anything new. Optionally rotate identity keys (below) | No |
   | Rotate identity keys | New identity key pair. Re-seal every space key you hold to it. Start a new epoch in every space you administer. Re-sign your latest change of every record you authored, because changes under the old key stop being valid (ADR 0004). Other members see the safety code change | Your own records, under the current epoch |
   | Rotate the ARK | New ARK; re-encrypt the identity private keys under it; re-wrap it for the sync password (typed again) and a **new recovery key** shown once; every emergency kit is cancelled and can be printed again. Offered after a suspected password leak, and forced after a kit is used (below) | No |
   | An emergency kit was used | Until the rotation, the person's devices block every other kit. On next unlock they require rotating the ARK and the identity keys, which cancels every kit. Whoever used the kit held the person's identity keys (ADR 0005) | As for the two rows above |
   | Lost the password, the recovery key and every emergency route | The data can't be decrypted by anyone, including us | – |

   Approving a new device from an existing one by QR code, and unlocking with a passkey's PRF
   extension instead of typing the sync password, are later additions. Both add one more wrap of
   the ARK to the bundle and change nothing else.
10. **Randomness and time are arguments.** `packages/sync-core` and OpenJot's sync module take
    random bytes and the clock from the caller (root rule 4). The adapters supply them from
    `crypto.getRandomValues` and `getrandom`.
11. **Libraries.** These are the dependencies the implementing pull requests add, each pinned to
    one exact version there; merging this ADR approves them.
    - **TypeScript:** `@noble/ciphers`, `@noble/curves` and `@noble/hashes`; `hash-wasm` for
      Argon2id (a pure-JS Argon2id at 64 MiB is too slow on a phone browser); `@hpke/core` and
      `@hpke/chacha20poly1305`.
    - **Rust:** `chacha20poly1305`, `x25519-dalek`, `ed25519-dalek`, `hpke`, `argon2`, `hkdf`,
      `hmac`, `sha2`, `getrandom`, `zxcvbn` and `unicode-normalization`; `uuid` gains its `v7`
      feature (#583).

    No hand-written primitive.

## Consequences

- The vectors in `packages/sync-core/vectors/` cover every row of the label table, the bundle, a
  record, a signature, a blind id, a password wrap with low test parameters and one with suite 1's
  real parameters, and the recovery key's 24-bit check. Rust and TypeScript must both pass
  them before either client ships.
- The Sync page's promise "Sign in on a new one with your password or recovery key" holds. Its
  FAQ answer "If you lose both, we can't recover your data" gains "unless you set up emergency
  access" when ADR 0005 ships.
- The onboarding screen must make the recovery key hard to skip: it asks for two of its groups
  back before Sync turns on.
- The "Sync password" needs plain words in both Languages that keep it apart from signing in:
  people sign in with Google, GitHub, LINE or a passkey, and the sync password only unlocks their
  data.
