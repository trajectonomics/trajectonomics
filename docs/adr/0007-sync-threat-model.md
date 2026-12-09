# ADR 0007: Sync's threat model

## Status

Proposed, 2026-12-07 (#953 item 7). Part of the sync design that
[ADR 0002](0002-sync-moves-encrypted-records-through-spaces.md) introduces.

## Context

The sync design (ADRs 0002 to 0006) promises that we can't read anyone's money. This ADR states
what each attacker can learn and do, so the privacy page, the code and later reviews hold to the
same promise. "Relay" means the hosted relay or a self-hosted one; a self-hoster is in the same
position as we are.

## Decision

1. **What the relay operator sees** (us, a self-hoster, or anyone who steals the relay's database):

   | Sees | Never sees |
   |---|---|
   | Account ids (the platform's `sub`), which spaces each account belongs to and with what role, and when members joined or left | Names, emails (the platform holds those, not the relay), invite cards |
   | For each space: how many records it has, their sizes, how often each blind id changes, push times, and the IP addresses that connect | Record types, ids, field names, amounts, accounts, categories, memos, payees, dates inside records |
   | Key bundles: public keys and wrapped private keys; emergency kit ids, sign-in public keys, kit names and trusted-contact waiting periods/requests | The sync password, the recovery key, kit keys, the ARK, any space key |

2. **What each attacker can do, and what stops the rest:**

   | Id | Attacker | Can | Can't, because |
   |---|---|---|---|
   | T1 | **Curious or breached relay** | Try to guess a weak sync password offline from its wrap | Argon2id at 64 MiB × 3 passes, and a password rule of at least 12 characters with a strength estimate of 4, or a generated six-word passphrase (ADR 0003). A strong password or the recovery key can't be guessed. A wrap that was replaced can't be served back, because devices refuse an older signed bundle |
   | T2 | | Withhold, delay or delete changes; refuse service; claim a space was deleted | Devices keep full local copies, a daily copy for 7 days, and the export (ADR 0002). Missing data is a denial of service, not a leak. A device removes a space's records only on a deletion notice signed by its owner (ADR 0004, decision 10) |
   | T3 | | Roll back a space, or serve an older version of one record | Existing devices ignore it: merging keeps the newer clock in each field. Devices also remember the highest `seq` and the log head they saw, and warn when the relay goes backwards. A first-time device can't detect a rollback; signed checkpoints are a later improvement |
   | T4 | | Add itself or anyone to a space, or swap a member's key | Every membership entry is signed by someone allowed to write it, and chained (ADR 0004). An invitee's key is bound by the invite secret's HMAC, which the relay never sees. A changed key needs an admin's approval |
   | T5 | | Seal a space key it made itself to members, so it can read what they write next | Every epoch's key commitment is in a signed log entry, and a device rejects an envelope whose key doesn't match it (ADR 0004) |
   | T6 | | Forge, alter or move a change | Each change is AEAD-encrypted with its space, epoch and blind id as associated data, and signed by its author over the space, author, epoch, log head and blind id |
   | T7 | | Accept a change from a removed member and call it old | Devices check validity against their current log head, not the epoch the change claims, and the removed member's records are re-signed when they leave (ADR 0004) |
   | T8 | | Release a trusted contact's envelopes before the waiting period ends, or ignore "Deny" | Nothing technical stops a relay that colludes with the contact. It can release them only to the contact the person chose, never to anyone else or to itself (ADR 0005) |
   | T9 | **A writer in a shared space** (mistaken, malicious, or running a buggy build) | Delete or overwrite every record with valid changes | The relay keeps replaced changes for 30 days, and an owner or admin can restore; a device holds a pull that deletes or changes many records for approval; the relay limits each author's rate (ADR 0002) |
   | T10 | **A device with a wrong clock, or a writer forging clocks** | Stamp a field with a clock far in the future so nobody can edit it again | A device quarantines any clock more than 24 hours ahead of its own (ADR 0006) |
   | T11 | **Platform breach** (`platform.trajectonomics.com`) | Issue tokens for any account, and so fetch its ciphertext and key bundle, or delete its data | Tokens carry no keys. Without the sync password, recovery key or a kit, the ciphertext stays unreadable, and pushes fail signature checks |
   | T12 | **Stolen locked phone** | Nothing more than the phone's own lock allows | The ARK is wrapped by a non-exportable Android Keystore key |
   | T13 | **Stolen unlocked device, or malware on it** | Read everything that device has synced; push changes as that person | "Sign out everywhere" stops new data; rotating identity keys and starting new epochs (ADR 0003) stops later reads. What was already on the device is lost |
   | T14 | **A removed member** | Keep what their devices had synced | Every removal starts a new epoch, so they can't read anything newer, and nothing they push afterwards is valid (ADR 0004) |
   | T15 | **A removed member who kept the index key** | Learn that a record whose type and id they already know changed, and when | The index key doesn't rotate (ADR 0003). That is all it reveals |
   | T16 | **An emergency-kit holder** | Act as the person in every way, with their identity keys | Nothing technical stops them: a kit is meant to be that powerful. Its use emails the person, and the person's devices then force a rotation of the ARK and the identity keys, which cancels every kit (ADR 0003, ADR 0005) |
   | T17 | **A hosted MCP server given a reader key** | Read the spaces it was given | Off by default; one space at a time, a summary space by default; removing it starts a new epoch (ADR 0004) |
   | T18 | **Someone who has the person's Google, GitHub, LINE or passkey sign-in** | Sign in, see the account page and the Sync panel | They still need the sync password or recovery key to decrypt anything |

3. **Out of scope:** a compromised operating system or app build on the person's own device, an
   attacker who watches the person type the sync password, and traffic analysis beyond the
   metadata in decision 1. The apps are open source and their releases are signed, which is the
   defence against a malicious build.
4. **What the privacy page says** (root ADR 0001's `/platform/` page gains a Sync row in the same
   change that ships sync): we can't read your synced money; the relay sees which accounts share
   a space, how much data each space holds, and when it changes; a weak sync password is the one
   thing that could let someone holding our database read your data, so use a passphrase; if you
   lose your password, your recovery key and every emergency route, nobody can recover your data.

## Consequences

- Every sync pull request that touches the protocol, keys, the log or the relay's checks names
  the row of decision 2 it affects, by its id (`T1` to `T18`), and the independent review checks
  that row. Each row also has a hostile-relay scenario, or a stated reason it has none
  ([ADR 0008](0008-sync-is-tested-before-it-takes-money.md)).
- Signed checkpoints against rollback, device approval by QR code, and passkey unlock are listed
  as later improvements, each with its own issue when it is picked up.
- No third-party security review is required before the hosted relay takes paying users (owner,
  2026-12-07, which replaces this ADR's first plan of one).
  [ADR 0008](0008-sync-is-tested-before-it-takes-money.md) says what is required instead.
