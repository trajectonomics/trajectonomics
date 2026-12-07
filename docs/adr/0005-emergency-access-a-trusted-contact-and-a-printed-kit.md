# ADR 0005: Emergency access: a trusted contact after a waiting period, and a printed kit

## Status

Proposed, 2026-12-07 (owner, thread "live sync status and E2E design": "both"). Part of the sync
design that [ADR 0002](0002-sync-moves-encrypted-records-through-spaces.md) introduces; it builds on
[ADR 0003](0003-sync-keys-root-identity-and-space-keys.md) and
[ADR 0004](0004-spaces-are-shared-through-a-signed-membership-log.md).

## Context

End-to-end encryption means we can't help someone who lost their sync password and recovery key,
and we can't help their family if they die or can't act. Money data is exactly what a family needs
then. The owner chose to offer two routes, and the person picks either, both or none:

- **a trusted contact**, who can ask for access and gets it after a waiting period unless the
  person says no;
- **a printed emergency kit**, which works at once and can be cancelled later.

## Decision

1. **A trusted contact is a member with the role `emergency`.** ADR 0004's role table gains this
   row: an `emergency` member reads nothing and writes nothing until released, and after release
   reads like a `reader`.
   - **Only a space's owner names an `emergency` member** (ADR 0004). "The person" in this ADR
     is always the owner of the spaces concerned.
   - **Setting one up uses ADR 0004's invite**, with the safety code checked in person or on a
     call, so the contact's key is verified.
   - **The person chooses:**
     - which spaces, by default every space they own, including spaces they create later, which
       their devices add the contact to;
     - a waiting period of 1 to 30 days, default 7.
   - **Their device writes an `add` entry** with role `emergency` in each chosen space and seals
     the space keys to the contact like any member, for every epoch so far. Each later epoch is
     sealed to them too.
   - **The relay holds those envelopes back** and serves them to the contact only after release.
   - **If the contact rotates their identity keys** while named, the envelopes held for them are
     sealed to the old key. Their app warns them first: the person's devices must approve the
     new key before the access covers it again, and a person who can't act any more can't
     approve.
2. **How release works:**

   ```
   contact asks ──► relay notes the time, asks the platform to email the person,
                    and the person's apps show the request
        │
        ├─ person taps "Deny" before the wait ends ──► request closed, nothing released
        ├─ person taps "Allow now" ─────────────────► released at once
        └─ wait ends with no answer ────────────────► released
   ```

   After release, the contact's devices fetch the envelopes and read the chosen spaces: they can
   see and export everything in them. Release needs no new log entry. The role in the log already
   says "reader once released", and only the relay's holding of the envelopes changes.
   - The person can remove the contact at any time with `remove`, which starts a new epoch. The
     relay then drops the envelopes it was holding.
   - The relay passes the platform only the person's account id; the platform knows the email
     address.
3. **An emergency kit is a second recovery key that can be cancelled.**
   - The person's device makes a 32-byte **kit key** and a kit id. It adds one more wrap of the
     ARK to the key bundle (ADR 0003's emergency label) and registers a **kit sign-in key**: an
     Ed25519 key whose seed is `HKDF(kit key, "kit auth")`.
   - It prints a sheet with the kit key (56 characters and a QR code), the kit's name ("Kit for
     Mai") and what to do with it.
   - The person can have several kits, and cancels one by deleting its wrap and sign-in key from
     the bundle.
4. **Using a kit:**
   1. The holder signs in with **their own** account and scans the kit.
   2. Their device proves it holds the kit by signing the relay's challenge with the kit sign-in
      key. The relay then hands over the person's key bundle, and asks the platform to email the
      person: "Emergency kit 'Kit for Mai' was used by <holder>".
   3. The holder's device unwraps the ARK and opens the person's identity keys. **From here on
      the holder can act as the person in every way**: read and write every space, remove
      members, transfer or delete spaces. The app uses that power for one step only. It adds the
      holder's own account as a `reader` to each space the person owns, with `add` entries signed
      by the person's key, which the relay accepts only in a session that proved a kit. Nothing
      technical stops a holder who uses another client from doing more.
   4. From then on the holder syncs as an ordinary member. If the person is still able to, their
      devices force a rotation of the ARK and the identity keys on the next unlock (ADR 0003).
      That cancels every kit, and the person can then remove the holder.
5. **Plain words on the setup screens:**
   - A kit lets whoever holds it act as you, as your recovery key does, so give it only to
     someone you would trust with everything. If it's used, you'll get an email and must make new
     keys.
   - A trusted contact can read the spaces you chose once the waiting period passes without your
     answer.
   - Neither route lets us read your data.

## Consequences

- The relay gains an emergency module: requests, timers, release, kit challenges, and a call to
  the platform to email the person (a service binding, as `auth` already has to `intake`).
- The platform's email list gains two transactional emails: "someone asked for emergency access"
  and "an emergency kit was used". They are not marketing, so the product-update opt-in
  (auth ADR 0009) does not apply to them.
- The waiting period and "Deny" are enforced only by the relay. A malicious relay, or one
  colluding with the contact, could release the envelopes at once and ignore a denial. It can
  release them only to the contact the person chose, and it can't read them itself (ADR 0007).
- On a self-hosted relay the emails don't exist (ADR 0002): the request and the kit notice
  appear only in the person's apps, so a person who has stopped opening them learns nothing until
  the wait ends.
- The Sync page's FAQ answer on a lost password changes to "Use your recovery key. If you lose
  both and set up no emergency access, we can't recover your data, because we can't read it."
