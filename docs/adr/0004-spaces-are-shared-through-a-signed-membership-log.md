# ADR 0004: Spaces are shared through a signed membership log

## Status

Proposed, 2026-12-07 (owner, thread "live sync status and E2E design"). Part of the sync design
that [ADR 0002](0002-sync-moves-encrypted-records-through-spaces.md) introduces; keys are in
[ADR 0003](0003-sync-keys-root-identity-and-space-keys.md).

## Context

The first shared release (owner, 2026-12-07) builds three things:

- a **shared household**: several accounts read and write one space;
- a **read-only summary**: share net worth or monthly totals, not the ledger, with family or an
  adviser;
- **emergency access** ([ADR 0005](0005-emergency-access-a-trusted-contact-and-a-printed-kit.md)).

Guardianship (a parent runs a child's space, then hands it over) comes later and must fit the same
structure. The opt-in MCP key mode (#462, GOALS) also needs a way to give one server one space's
data and take it back.

The relay can't be trusted to say who is a member: if it could add a member, it could add itself.

## Decision

1. **Roles:**

   | Role | Read | Write records | Add or remove readers and writers | Add or remove admins, transfer ownership, delete the space |
   |---|---|---|---|---|
   | `owner` (exactly one) | ✓ | ✓ | ✓ | ✓ |
   | `admin` | ✓ | ✓ | ✓ | – |
   | `writer` | ✓ | ✓ | – | – |
   | `reader` | ✓ | – | – | – |
   | `emergency` | Only after release (ADR 0005) | – | – | – |

   Anyone may leave a space. A personal space has its owner, and an `emergency` member if the
   owner named a trusted contact.
2. **Each space has one append-only membership log.** An entry is the JCS canonical JSON of
   `{space_id, n, prev_hash, author, kind, body, epoch}`, signed by the author's Ed25519 identity
   key over the log label (ADR 0003) and those bytes. `prev_hash` is the SHA-256 of the previous
   entry, so the entries form a chain. The kinds of entry:

   | Kind | Body | Who may write it | New epoch? |
   |---|---|---|---|
   | `genesis` | The owner's account id and public keys | The owner | Epoch 1 |
   | `add` | Account id, public keys, role, `history: all \| from-now` | Owner or admin (owner only for `admin`) | Only if `from-now` |
   | `set-role` | Account id, new role | Same as `add` | **Yes**, when it takes a right away |
   | `remove` | Account id | Owner or admin, never against the owner or (for an admin) another admin | **Yes** |
   | `leave` | – | The member leaving | No: the next admin device to see it writes a `rotate` |
   | `rotate` | – | Owner or admin | **Yes** |
   | `key-change` | Account id, its new public keys | Owner or admin, after the member's safety code changed | No: re-seals the current epoch to the new key |
   | `transfer` | New owner's account id | The owner | No |

   An entry that starts an epoch is posted together with the **key envelopes** for every member
   who stays, in one request (`POST /v1/spaces/{id}/log`), and the relay accepts it only if
   `prev_hash` is the current head. Two admins acting at once: one wins, and the other device
   re-reads the log and decides again.
3. **Who checks the log:** devices replay it from `genesis` and accept a change only if its author
   held a writing role in the change's epoch. Because every right taken away starts a new epoch,
   "a writer in that epoch" is a complete check. A device remembers the head it last saw, so a
   relay that rewinds or forks the log is caught when the next head doesn't extend it. The relay
   checks the same rules before storing an entry, as defence in depth.
4. **Removing someone protects the future, not the past.** A new epoch's key is sealed to the
   members who stay, and new changes use it. An older record is re-encrypted under the current
   epoch the next time it changes. A removed member keeps whatever their devices had already
   synced: no system can take back data someone has already decrypted. The removal screen says
   this plainly.
5. **An invite proves whose key it is without trusting the relay:**
   1. The inviter's device makes a 32-byte **invite secret** and registers
      `invite_id = SHA-256("invite" ‖ secret)`, first 16 bytes, with the space, the role and an
      expiry of at most 7 days. The secret is saved as a record in the inviter's personal space,
      so any of their devices can finish the invite.
   2. The link carries the secret in its `#fragment`, which browsers never send to a server. It
      is shared however the person likes (LINE, in person).
   3. The invitee signs in and sends a join request: their account id and public keys,
      `HMAC-SHA256(secret, …)` over those and the space id, and a **card** (the name they choose to
      show) encrypted with a key derived from the secret. The relay can't read the card.
   4. The inviter's device checks the HMAC, shows the card and the invitee's safety code, and on
      approval writes the `add` entry with the envelopes. A key the relay swapped in would fail
      the HMAC, because the relay never saw the secret.

   An invite is used once. The default `history` is `all` for a household: a new member sees the
   space's past.
6. **A read-only summary is its own space.** The person creates a space such as "Summary for Mom
   and Dad" and adds readers. Their apps write **summary records** into it:
   - OpenJot writes monthly totals by category (`openjot.month-summary`);
   - OpenRetire writes net worth, the safety net and the stop-work date (`openretire.plan-summary`).

   Each app writes only the summaries the person switched on for that space. Readers never get a
   key to the full ledger. Deleting the space stops the sharing, and removing a reader starts a
   new epoch as above.
7. **A server is a member like a person.** The MCP server (GOALS: off by default, revocable) has
   its own identity keys and joins one space as a `reader` through the same invite. Revoking it
   is `remove`, which starts a new epoch, so it can't read anything new. Pointing it at a summary
   space rather than the full personal space is the default the setup screen offers. The privacy
   page says plainly that a hosted MCP server holding a reader key can read that space.
8. **Guardianship fits without new kinds of entry.** A parent's device creates a space, makes the
   child's account a `writer`, and keeps `owner`. Handing over is `transfer` to the child, who
   can then `remove` the parent. The age, consent and legal rules belong to the later issue that
   builds it.
9. **A member's new identity key needs a person's approval.** When a member rotates their identity
   keys (ADR 0003), the other members' devices show "Somchai's safety code changed". Changes
   signed by the new key are held back until an admin writes `key-change`. This is the step that
   stops a relay from silently replacing someone's key after they joined.
10. **Deleting a space.** The owner deletes it; the relay drops its changes, log and envelopes at
    once. Members' apps remove its records on their next sync and say so. A copy someone made
    outside the app can't be recalled.

## Consequences

- Release 1 already writes a `genesis` entry and seals epoch 1 to its one member, so the code
  paths for the log and envelopes are exercised from day one.
- A space's history of who joined and left is visible to the relay. ADR 0007 lists it.
- Removing a member costs one new key and one envelope for each remaining member, never a
  re-encryption of the whole space. That suits households of a few people.
- Apps need a members screen: each member's card, role and safety code; invite, remove,
  change role, leave; and the "safety code changed" prompt.
- The account page's Sync panel lists spaces and members, but holds no key. It can show only what
  the relay sees (account ids and roles); names come from the cards inside each app.
