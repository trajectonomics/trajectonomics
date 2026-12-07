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
2. **Each space has one append-only membership log.**
   - **An entry** is the JCS canonical JSON of
     `{space_id, n, prev_hash, author, kind, body, epoch, key_commit, envelopes_hash}`, signed by
     the author's Ed25519 identity key over the log label (ADR 0003) and those bytes.
   - **`prev_hash`** is the SHA-256 of the previous entry's bytes and its signature, so the
     entries form a chain.
   - **An entry that starts an epoch carries `key_commit`**, the new epoch's key commitment (ADR
     0003). **Any entry that comes with envelopes carries `envelopes_hash`**: the SHA-256 of the
     envelopes sorted by recipient and epoch. Each envelope is exactly 113 bytes (suite, HPKE
     `enc`, sealed keys and tag), and no `(recipient, epoch)` appears twice, so a relay can't
     merge two envelopes into one or drop one without changing the hash.
   - **A recipient checks both.** It unwraps its envelope, recomputes the commitment, and rejects
     a key that doesn't match the signed `key_commit` of that epoch. HPKE base mode doesn't say
     who sealed an envelope, so without this check a relay could seal a key it made itself and
     read everything written afterwards.

   **Who vouched for a member's keys** is part of the log's state: the author of the `add` or
   `key-change` that last set them. An admin can add a member, or change a writer's keys, with
   keys the admin holds. So promoting a member to `admin`, moving a member to `emergency` and
   transferring ownership all need keys the owner vouched for: if anyone other than the current
   owner set them, the owner first writes a `key-change` with the same keys after comparing the
   safety code. Only the owner can take either role away, so it is the owner who must check the
   keys behind it. A member who leaves and is added again stops
   being one who left.

   The kinds of entry:

   | Kind | Body | Who may write it | New epoch? |
   |---|---|---|---|
   | `genesis` | The owner's account id and public keys | The owner | Epoch 1 |
   | `add` | Account id, public keys, role, `history: all \| from-now` | Owner or admin; owner only for `admin` and `emergency` | Only if `from-now` |
   | `set-role` | Account id, new role (never `owner`) | Owner or admin; owner only when the old or new role is `admin` or `emergency` | **Yes**, when it takes a right away |
   | `remove` | Account id | Owner or admin, never against the owner; an admin never removes another admin or an `emergency` member, which only the owner removes | **Yes** |
   | `leave` | – | Any member but the owner, who must `transfer` first | No: the next admin device to see it writes a `rotate` |
   | `rotate` | – | Owner or admin | **Yes** |
   | `key-change` | Account id, its new public keys | The owner, for any other member; an admin, for a `writer` or `reader`; the owner's own key-change is written by the owner, signed with the old key | No: re-seals the current epoch to the new key |
   | `transfer` | New owner's account id: a current `admin`, `writer` or `reader` whose keys the owner vouched for | The owner, who becomes an `admin` | No |

   **Envelopes travel with their entry.** An entry that starts an epoch is posted together with
   the envelopes for every member who stays, in one request (`POST /v1/spaces/{id}/log`). An `add`
   with `history: all` comes with an envelope for every epoch so far, and the earlier epochs'
   commitments are already in the log. With `history: from-now`, the new member sees only records
   written or re-encrypted after they joined. Records under older epochs are invisible to them, and
   they never learn those ids.

   The relay accepts an entry only if `prev_hash` is the current head. If two admins act at once,
   one wins, and the other device re-reads the log and decides again.
3. **A change is valid only against the current log.** A device replays the log from `genesis`.
   It accepts a change only if two things hold at the device's **current** head:
   - the change's author holds a writing role;
   - the change verifies under the author's current key.

   Checking against the current head, not against the epoch the change claims, matters: a removed
   member still holds the old epoch's key, and a breached relay could otherwise accept a change
   they made after removal and call it old.

   So that no valid data is lost, **an entry that takes away someone's right to write is followed
   by a re-sign**. This covers `remove`, a demoting `set-role`, the `rotate` after a `leave`, and
   `key-change`. The device that writes the entry pulls the space and re-signs, under the new
   epoch and its own key, the latest change of every record that person authored. After a
   `key-change`, the member's own device re-signs instead, under their new key (decision 9).
   - Until the re-sign arrives, other devices keep the versions they already hold.
   - A new device shows those records as "waiting for an admin".
   - The re-sign keeps each record's content as it is, so it vouches for whatever the person
     last wrote. Before the re-sign, the removal screen offers "Review Somchai's changes from the
     last 30 days", read from the relay's history (ADR 0002). Anything the admin reverts there is
     an ordinary edit.
   - The re-sign's changes skip the mass-change hold and the rate limit through their `cause`
     (ADR 0002).

   A device remembers the space id and the head it last saw (`n` and its hash), and the
   `log_head` in every change (ADR 0003). Replaying fails unless the log is for that space and
   contains that entry at that `n`. A relay that rewinds, truncates or forks the log, or serves a
   fresh genesis for the same space, is caught when a head doesn't extend the one remembered, or when
   a change names a head the device has never seen. The relay checks the same rules before
   storing an entry or a change, as defence in depth.
4. **Removing someone protects the future, not the past.**
   - A new epoch's key is sealed to the members who stay, and new changes use it.
   - The removed person's records are re-signed (decision 3). Any other older record is
     re-encrypted under the current epoch the next time it changes.
   - A removed member keeps whatever their devices had already synced: no system can take back
     data someone has already decrypted. The removal screen says this plainly.
5. **An invite proves whose key it is without trusting the relay:**
   1. The inviter's device makes a 32-byte **invite secret** and registers
      `invite_id = SHA-256(invite id label ‖ secret)`, first 16 bytes (ADR 0003's labels), with
      the space, the role and an expiry of at most 7 days. The secret is saved as a record in the inviter's personal space,
      so any of their devices can finish the invite.
   2. The link carries the secret in its `#fragment`, which browsers never send to a server. It
      is shared however the person likes (LINE, in person).
   3. The invitee signs in and sends a join request:
      - their account id and public keys;
      - an HMAC-SHA256 over those and the space id, keyed by `HKDF(secret, invite mac label)`;
      - a **card**, the name they choose to show, encrypted with `HKDF(secret, invite card label)`.

      The relay can't read the card.
   4. The inviter's device checks the HMAC, shows the card and the invitee's safety code, and on
      approval writes the `add` entry with the envelopes. A key the relay swapped in would fail
      the HMAC, because the relay never saw the secret.

   The link is a bearer secret: anyone who sees it before the invitee can send a request, and the
   card is a name they chose. So the approval screen always shows the safety code. When the role
   is `admin` or `emergency`, the inviter must confirm that the code matches what the invitee
   reads out to them in person or on a call. An invite is used once. The default `history` is `all` for a household: a new member sees the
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
   signed by the new key are held back until someone allowed to writes `key-change` (decision 2's
   table): the owner for anyone, or an admin for a writer or reader. An admin can never change
   the owner's or another admin's key, which would let them take that account over. Then the
   member's own device re-signs their records under the new key (decision 3). This is the step
   that stops a relay from silently replacing someone's key after they joined. The owner's own
   key-change is written by the owner's device, signed with the old key, as part of the rotation.
10. **Deleting a space.** The owner's device signs a deletion notice with the owner's identity
    key, over the space id and the current log head (ADR 0003's `space delete` label). The relay
    drops the space's changes, history and envelopes at once, and keeps its log and the notice for
    one year. A member's device replays the log from the head it remembers, and removes the space's
    records, saying so, only when the notice names the log's last entry, that entry is at or after
    the remembered head, and the notice is signed by the space's owner as of that entry. A notice
    over an earlier head, such as one signed by an owner who has since transferred the space, is
    refused. The relay accepts `DELETE` only under the same conditions. A space that is gone without such a notice leaves every device's records in
    place, whether the relay lost it, deleted it for a lapsed plan (ADR 0002, decision 10) or after
    the year, or lies. A copy someone made outside the app can't be recalled.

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
