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
   | Key bundles: public keys and wrapped private keys | The sync password, the recovery key, kit keys, the ARK, any space key |

2. **What each attacker can do, and what stops the rest:**

   | Attacker | Can | Can't, because |
   |---|---|---|
   | **Curious or breached relay** | Try to guess a weak sync password offline from its wrap | Argon2id at 64 MiB × 3 passes, and a password rule of at least 10 characters with a strength estimate of 3 (ADR 0003). A strong password or the recovery key can't be guessed |
   | | Withhold, delay or delete changes; refuse service | Devices keep full local copies and the export (ADR 0002). Missing data is a denial of service, not a leak |
   | | Roll back a space to an older state | Devices remember the highest `seq` and the log head they saw, and warn when the relay goes backwards. A first-time device can't detect a rollback; signed checkpoints are a later improvement |
   | | Add itself or anyone to a space, or swap a member's key | Every membership entry is signed by an admin and chained (ADR 0004). An invitee's key is bound by the invite secret's HMAC, which the relay never sees. A changed key needs an admin's approval |
   | | Forge, alter or move a change | Each change is AEAD-encrypted with its space, epoch and blind id as associated data, and signed by its author |
   | | Release a trusted contact's envelopes before the waiting period ends | Only to the contact the person chose, never to anyone else or to itself (ADR 0005) |
   | **Platform breach** (`platform.trajectonomics.com`) | Issue tokens for any account, and so fetch its ciphertext and key bundle, or delete its data | Tokens carry no keys. Without the sync password, recovery key or a kit, the ciphertext stays unreadable, and pushes fail signature checks |
   | **Stolen locked phone** | Nothing more than the phone's own lock allows | The ARK is wrapped by a non-exportable Android Keystore key |
   | **Stolen unlocked device, or malware on it** | Read everything that device has synced; push changes as that person | "Sign out everywhere" stops new data; rotating identity keys and starting new epochs (ADR 0003) stops later reads. What was already on the device is lost |
   | **A removed member** | Keep what their devices had synced | Every removal starts a new epoch, so they can't read anything newer (ADR 0004) |
   | **A removed member who kept the index key** | Learn that a record whose type and id they already know changed, and when | The index key doesn't rotate (ADR 0003). That is all it reveals |
   | **An emergency-kit holder** | Everything the person's recovery key could do | Nothing technical stops them: a kit is meant to be that powerful. Its use emails the person, and cancelling it removes its wrap (ADR 0005) |
   | **A hosted MCP server given a reader key** | Read the spaces it was given | Off by default; one space at a time, a summary space by default; removing it starts a new epoch (ADR 0004) |
   | **Someone who has the person's Google, GitHub, LINE or passkey sign-in** | Sign in, see the account page and the Sync panel | They still need the sync password or recovery key to decrypt anything |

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
  the row of decision 2 it affects, and the independent review checks that row.
- Signed checkpoints against rollback, device approval by QR code, and passkey unlock are listed
  as later improvements, each with its own issue when it is picked up.
- A third-party security review of `packages/sync-core`, the Rust sync module and the relay
  happens before the hosted relay takes paying users. The owner arranges it (it costs money).
