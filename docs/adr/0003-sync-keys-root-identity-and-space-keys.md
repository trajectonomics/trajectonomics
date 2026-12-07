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
   - The **account root key** is 32 random bytes made on the first device. It changes only when
     the person asks to rotate it.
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
   | `trajectonomics sync v1 ark password` | AAD of the password wrap, followed by the account id |
   | `trajectonomics sync v1 ark recovery` | HKDF info for the recovery key, and AAD of its wrap |
   | `trajectonomics sync v1 ark emergency` | HKDF info for an emergency kit key, and AAD of its wrap, followed by the kit id |
   | `trajectonomics sync v1 identity` | AAD of the identity private keys under the ARK |
   | `trajectonomics sync v1 envelope` | HPKE `info`, followed by space id, epoch (u32 big-endian) and recipient id |
   | `trajectonomics sync v1 record` | HKDF info deriving the record key from the space key |
   | `trajectonomics sync v1 change` | Prefix of the signed bytes of a change |
   | `trajectonomics sync v1 log` | Prefix of the signed bytes of a membership entry |
   | `trajectonomics sync v1 bundle` | Prefix of the signed bytes of a key bundle |
4. **A record is encrypted like this:**
   - The plaintext is the RFC 8785 (JCS) canonical JSON of `{v: 1, type, id, fields, device}`.
     `fields` maps each field name to `[value, clock]` (ADR 0006). JCS is already how `traj`
     stores scenarios.
   - The record key is `HKDF(space key of the epoch, info = record label)`.
   - The AAD is `suite ‖ space_id ‖ epoch ‖ blind_id`. This binds the ciphertext to its space,
     epoch and slot, so the relay can't move a change to another record or another space.
   - The stored ciphertext is `suite ‖ nonce ‖ AEAD output`.
   - The signature is Ed25519 by the author's identity key, over
     `change label ‖ space_id ‖ epoch ‖ blind_id ‖ SHA-256(ciphertext)`.
   - The blind id is `HMAC-SHA256(index key, type ‖ 0x00 ‖ id)`, first 16 bytes. The index key
     doesn't change between epochs, so a record keeps its slot after a key rotation.
5. **The key bundle** is the one object the relay keeps per account (`PUT /v1/me/keys`, with a
   `version` check). It holds:
   - the public identity keys, signed by the identity signing key;
   - the identity private keys, encrypted under the ARK;
   - one wrap of the ARK for each way in: the sync password (with salt and parameters), the
     recovery key, and each emergency kit (ADR 0005).

   The **safety code** of an account is the first 20 bytes of
   `SHA-256(X25519 public ‖ Ed25519 public)`, shown as five groups of eight digits. Two people
   can compare it in person, and it changes only when identity keys rotate.
6. **The recovery key** is 32 random bytes, shown once when Sync is turned on, as 52 Crockford
   base32 characters in 13 groups of four. The last character carries a check value, so a typo is
   caught before it is tried. The printable sheet has the same characters and a QR code. It
   unlocks with HKDF, not Argon2id, because it is already 256 random bits.
7. **The sync password must be at least 10 characters with a strength estimate of 3 out of 4**
   (zxcvbn), checked on the device. The relay holds the password wrap, so a weak password could
   be guessed offline (ADR 0007). The screen suggests a passphrase.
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
   | Rotate identity keys | New identity key pair. Re-seal every space key you hold to it. Start a new epoch in every space you administer. Other members see the safety code change (ADR 0004) | Only new changes, under the new epoch |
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
      `hmac`, `sha2`, `getrandom` and `zxcvbn`; `uuid` gains its `v7` feature (#583).

    No hand-written primitive.

## Consequences

- The vectors in `packages/sync-core/vectors/` cover every row of the label table, the bundle, a
  record, a signature, a blind id, a password wrap with low test parameters and one with suite 1's
  real parameters, and the recovery key's check character. Rust and TypeScript must both pass
  them before either client ships.
- The Sync page's promise "Sign in on a new one with your password or recovery key" holds. Its
  FAQ answer "If you lose both, we can't recover your data" gains "unless you set up emergency
  access" when ADR 0005 ships.
- The onboarding screen must make the recovery key hard to skip: it asks for two of its groups
  back before Sync turns on.
- The "Sync password" needs plain words in both Languages that keep it apart from signing in:
  people sign in with Google, GitHub, LINE or a passkey, and the sync password only unlocks their
  data.
