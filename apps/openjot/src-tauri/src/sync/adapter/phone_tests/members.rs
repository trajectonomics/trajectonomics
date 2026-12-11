//! The log step's journey: an existing member learns of a later admit from its run's log read, and so
//! can read what the new member wrote under the new epoch.

use super::*;

/// The note C writes under the new epoch, which the relay must never hold as text.
const C_NOTE: &str = "cids note the relay must not read";

#[test]
fn a_member_learns_a_later_admit_from_the_log_step() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household_id, invite_id, _link, b_safety, a_code) =
        household_before_admit(&root, &net);
    admit_b(&net, &a, &invite_id, &b_safety);
    ok(
        &net,
        &b,
        "accept",
        &json!({"spaceId": household_id, "code": a_code}),
    );
    ok0(&net, &b, "sync");
    assert_eq!(snapshot(&b), snapshot(&a), "B settled in the household");

    // A admits C from now on: the `add` starts a new epoch B does not hold yet.
    let c = root.phone("c");
    let invited = ok(
        &net,
        &a,
        "invite",
        &json!({"spaceId": household_id, "role": "writer", "history": "from-now"}),
    );
    let c_invite = invited["inviteId"]
        .as_str()
        .expect("an invite id")
        .to_string();
    let c_link = invited["link"]
        .as_str()
        .expect("the invitee's link")
        .to_string();
    turn_on_account(&net, &c, TOKEN_C);
    let joined = ok(
        &net,
        &c,
        "join-space",
        &json!({"link": c_link, "myName": "Cid C"}),
    );
    let c_safety = joined["safetyCode"]
        .as_str()
        .expect("C's safety code")
        .to_string();
    ok(
        &net,
        &a,
        "admit",
        &json!({"inviteId": c_invite, "code": c_safety}),
    );
    ok0(&net, &a, "sync");

    // C accepts, writes a record under the new epoch, and syncs.
    ok(
        &net,
        &c,
        "accept",
        &json!({"spaceId": household_id, "code": a_code}),
    );
    sql(
        &net,
        &c,
        &format!(
            "INSERT INTO accounts (id, name_en, name_th, kind, bank_code, color, uses_shared_album, enabled)
               VALUES ('bank_test', 'Test Bank', 'x', 'bank', '999', '#111111', 1, 1);
             INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)
               VALUES ('cat_test', 'Test cat', 'x', 'spending', 'x', '#222222', 0, 3, 0);
             INSERT INTO records (id, kind, amount_satang, currency, local_date, local_time, account_id, category_id,
                 payee_raw, payee_normalized, note, source, parse_status, is_reviewed, category_confirmed, created_at, updated_at)
               VALUES ('rec_c1', 'spending', 4321, 'THB', '2026-01-04', '08:30', 'bank_test', 'cat_test', 'Cafe', 'cafe',
                 '{C_NOTE}', 'manual', 'ok', 1, 1, '2026-01-04T01:30:00.000Z', '2026-01-04T01:30:00.000Z');"
        ),
    );
    ok0(&net, &c, "sync");

    // B's run reads the household's whole log in its log step and adopts the new epoch, so its pull
    // takes C's record. Before the log step, B held no epoch 2 keys and waited forever here.
    net.clear_read_logs();
    ok0(&net, &b, "sync");
    assert!(
        !net.read_logs_for(&[household_id.clone()]).is_empty(),
        "B's run read the household log"
    );
    assert!(
        snapshot(&b).contains(&format!("record|rec_c1|{C_NOTE}|4321")),
        "C's record reached B: {:?}",
        snapshot(&b)
    );
    assert!(
        !contains(&net.stored_bytes(), C_NOTE),
        "the relay holds C's note as text"
    );
}

/// The note A writes while B's log read is refused, which the relay must never hold as text.
const A_NOTE: &str = "anas note the relay must not read";

#[test]
fn the_log_step_stops_the_run_only_when_the_log_is_unreachable() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household_id, invite_id, _link, b_safety, a_code) =
        household_before_admit(&root, &net);
    admit_b(&net, &a, &invite_id, &b_safety);
    ok(
        &net,
        &b,
        "accept",
        &json!({"spaceId": household_id, "code": a_code}),
    );
    ok0(&net, &b, "sync");

    // A refused log read (403) keeps the stored log: B's pass goes on, and its pull still takes A's record.
    sql(
        &net,
        &a,
        &format!(
            "INSERT INTO accounts (id, name_en, name_th, kind, bank_code, color, uses_shared_album, enabled)
               VALUES ('bank_log', 'Log Bank', 'x', 'bank', '998', '#111111', 1, 1);
             INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)
               VALUES ('cat_log', 'Log cat', 'x', 'spending', 'x', '#222222', 0, 3, 0);
             INSERT INTO records (id, kind, amount_satang, currency, local_date, local_time, account_id, category_id,
                 payee_raw, payee_normalized, note, source, parse_status, is_reviewed, category_confirmed, created_at, updated_at)
               VALUES ('rec_log', 'spending', 1234, 'THB', '2026-01-05', '09:30', 'bank_log', 'cat_log', 'Shop', 'shop',
                 '{A_NOTE}', 'manual', 'ok', 1, 1, '2026-01-05T02:30:00.000Z', '2026-01-05T02:30:00.000Z');"
        ),
    );
    ok0(&net, &a, "sync");
    net.set_unreadable(&household_id, true);
    let refused = ok0(&net, &b, "sync");
    assert_ne!(
        refused["status"]["state"], "problem",
        "a refused log read does not stop the run: {}",
        refused["status"]
    );
    assert!(
        snapshot(&b).contains(&format!("record|rec_log|{A_NOTE}|1234")),
        "the pull still ran: {:?}",
        snapshot(&b)
    );
    net.set_unreadable(&household_id, false);

    // An unreachable log stops the run, and the next run with the log back has no problem.
    net.set_log_down(&household_id, true);
    let stopped = ok0(&net, &b, "sync");
    assert_eq!(
        stopped["status"]["state"], "problem",
        "{}",
        stopped["status"]
    );
    assert_eq!(
        stopped["status"]["problem"], "relay-unreachable",
        "{}",
        stopped["status"]
    );
    net.set_log_down(&household_id, false);
    let again = ok0(&net, &b, "sync");
    assert_ne!(again["status"]["state"], "problem", "{}", again["status"]);
    assert!(
        !contains(&net.stored_bytes(), A_NOTE),
        "the relay holds A's note as text"
    );
}

/// The note B writes in the household, which the relay must never hold as text.
const B_NOTE: &str = "bob-needle-1357";

/// The note a second phone of the same account writes in the personal space.
const PERSONAL_NOTE: &str = "personal note the relay must not read";

#[test]
fn a_phones_run_reads_its_personal_log_like_the_cli() {
    let root = Root::new();
    let net = share_net();
    let a = root.phone("a");
    turn_on_account(&net, &a, TOKEN_A);
    ok0(&net, &a, "sync");
    let personal_id = ok0(&net, &a, "spaces")["spaces"][0]["spaceId"]
        .as_str()
        .expect("the personal space first")
        .to_string();

    // A second phone of the same account joins the personal space and writes a record there.
    let a2 = root.phone("a2");
    ok(
        &net,
        &a2,
        "add-phone",
        &json!({"relayUrl": ORIGIN, "token": TOKEN_A, "password": PASSWORD}),
    );
    ok0(&net, &a2, "sync");
    sql(
        &net,
        &a2,
        &format!(
            "INSERT INTO accounts (id, name_en, name_th, kind, bank_code, color, uses_shared_album, enabled)
               VALUES ('bank_test', 'Test Bank', 'x', 'bank', '999', '#111111', 1, 1);
             INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)
               VALUES ('cat_test', 'Test cat', 'x', 'spending', 'x', '#222222', 0, 3, 0);
             INSERT INTO records (id, kind, amount_satang, currency, local_date, local_time, account_id, category_id,
                  payee_raw, payee_normalized, note, source, parse_status, is_reviewed, category_confirmed, created_at, updated_at)
               VALUES ('rec_p1', 'spending', 4321, 'THB', '2026-01-04', '08:30', 'bank_test', 'cat_test', 'Cafe', 'cafe',
                  '{PERSONAL_NOTE}', 'manual', 'ok', 1, 1, '2026-01-04T01:30:00.000Z', '2026-01-04T01:30:00.000Z');"
        ),
    );
    ok0(&net, &a2, "sync");
    ok0(&net, &a, "sync");

    // A's next run reads the personal space's whole log in its log step, as the CLI reads every
    // live space's log each cycle (#1520). Before the fix the personal pass skipped the log step.
    net.clear_read_logs();
    ok0(&net, &a, "sync");
    assert!(
        !net.read_logs_for(&[personal_id.clone()]).is_empty(),
        "A's run read the personal log"
    );
    assert!(
        snapshot(&a).contains(&format!("record|rec_p1|{PERSONAL_NOTE}|4321")),
        "the second phone's record reached A: {:?}",
        snapshot(&a)
    );

    // An unreachable personal log stops the run, like a shared space's; the next run recovers.
    net.set_log_down(&personal_id, true);
    let stopped = ok0(&net, &a, "sync");
    assert_eq!(
        stopped["status"]["problem"], "relay-unreachable",
        "{}",
        stopped["status"]
    );
    net.set_log_down(&personal_id, false);
    let again = ok0(&net, &a, "sync");
    assert_ne!(again["status"]["state"], "problem", "{}", again["status"]);
    assert!(
        !contains(&net.stored_bytes(), PERSONAL_NOTE),
        "the relay holds the personal note as text"
    );
}

/// A household with B admitted as a writer and settled in it, as A's phone holds it.
fn household_with_b(root: &Root, net: &Net) -> (PathBuf, PathBuf, String) {
    let (a, b, household_id, invite_id, _link, b_safety, a_code) =
        household_before_admit(root, net);
    admit_b(net, &a, &invite_id, &b_safety);
    ok(
        net,
        &b,
        "accept",
        &json!({"spaceId": household_id, "code": a_code}),
    );
    ok0(net, &b, "sync");
    ok0(net, &a, "sync");
    (a, b, household_id)
}

/// B writes its needle record in the household ledger and syncs it to the relay.
fn b_writes_bob_record(net: &Net, b: &Path) {
    // B's ledger already holds A's bank and category from the household sync.
    sql(
        net,
        b,
        &format!(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, local_time, account_id, category_id,
                 payee_raw, payee_normalized, note, source, parse_status, is_reviewed, category_confirmed, created_at, updated_at)
               VALUES ('rec_b1', 'spending', 1357, 'THB', '2026-01-05', '08:30', 'bank_test', 'cat_test', 'Cafe', 'cafe',
                 '{B_NOTE}', 'manual', 'ok', 1, 1, '2026-01-05T01:30:00.000Z', '2026-01-05T01:30:00.000Z');"
        ),
    );
    ok0(net, b, "sync");
}

/// The blind ids (base64url) the relay currently holds for one author in a space.
fn blinds_by_author(net: &Net, space: &str, author: &str) -> std::collections::BTreeSet<String> {
    let inner = net.inner.lock().unwrap();
    let page = inner.spaces[space].relay.pull(0, 1000);
    page["changes"]
        .as_array()
        .expect("a pull page of changes")
        .iter()
        .filter(|change| change["author"] == author)
        .map(|change| {
            change["blind_id"]
                .as_str()
                .expect("a blind id")
                .to_string()
        })
        .collect()
}

/// How many entries the relay's log holds for a space.
fn log_len(net: &Net, space: &str) -> usize {
    net.inner.lock().unwrap().spaces[space].relay.log().len()
}

/// The owed re-sign list a phone's database holds for a space, as text.
fn owed_json(dir: &Path, space: &str) -> String {
    read(
        dir,
        &format!(
            "SELECT COALESCE(resign_json, '<null>') FROM sync_spaces WHERE space_id = '{space}'"
        ),
    )
    .into_iter()
    .next()
    .expect("the space's row")
}

#[test]
fn remove_resigns_and_a_new_phone_of_the_remover_holds_the_records() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household_id) = household_with_b(&root, &net);

    // B pushes a tag edit first, so its device record exists in the household before the baseline:
    // the needle record below is then the one new blind id B authors.
    sql(&net, &b, "UPDATE tags SET name = 'Trip B' WHERE id = 'tag_test'");
    ok0(&net, &b, "sync");
    ok0(&net, &a, "sync");
    let bob_blinds_before = blinds_by_author(&net, &household_id, "acct-b");
    b_writes_bob_record(&net, &b);
    ok0(&net, &a, "sync");
    // B's record is the one new blind id B authored since (its device record kept its blind id).
    let bob_blinds_after = blinds_by_author(&net, &household_id, "acct-b");
    let new_blinds: Vec<&String> = bob_blinds_after.difference(&bob_blinds_before).collect();
    assert_eq!(
        new_blinds.len(),
        1,
        "B's record is the one new blind id since the baseline: {new_blinds:?} (before {bob_blinds_before:?}, after {bob_blinds_after:?})"
    );
    let bob_blind =
        crate::sync::core::base64url::from_base64url(new_blinds[0]).expect("base64url blind id");

    // The dry run lists B's transaction and writes no entry.
    let log_before = log_len(&net, &household_id);
    let dry = ok(
        &net,
        &a,
        "remove",
        &json!({"spaceId": household_id, "accountId": "acct-b", "dryRun": true}),
    );
    assert_eq!(dry["dryRun"], true, "{dry}");
    assert_eq!(dry["spaceId"], household_id);
    assert_eq!(dry["accountId"], "acct-b");
    assert!(
        dry["records"]
            .as_array()
            .expect("dry records")
            .iter()
            .any(|record| record
                == &json!({"type": "ledger.transaction", "id": "rec_b1", "deleted": false})),
        "the dry run lists B's transaction: {dry}"
    );
    assert_eq!(dry["skipped"], 0, "{dry}");
    assert_eq!(dry["unreadable"], 0, "{dry}");
    assert_eq!(log_len(&net, &household_id), log_before, "the dry run posts nothing");

    // The real remove posts the entry and re-signs in the same command.
    let removed = ok(
        &net,
        &a,
        "remove",
        &json!({"spaceId": household_id, "accountId": "acct-b"}),
    );
    assert_eq!(removed["spaceId"], household_id, "{removed}");
    assert_eq!(removed["accountId"], "acct-b");
    assert_eq!(removed["name"], "Bo B");
    assert_eq!(removed["resign"]["entry"], removed["n"], "{removed}");
    assert!(
        removed["resign"]["resigned"].as_u64().is_some_and(|count| count >= 1),
        "the remove re-signed at least B's record: {removed}"
    );

    // The relay's current change for B's blind id is now authored by A at the new epoch with cause = n.
    let (current, stored) = {
        let inner = net.inner.lock().unwrap();
        let relay = &inner.spaces[&household_id].relay;
        let current = relay.current(&bob_blind);
        let pulled = relay.pull(0, 1000);
        let stored = pulled["changes"]
            .as_array()
            .and_then(|changes| {
                changes
                    .iter()
                    .find(|change| change["blind_id"] == new_blinds[0].as_str())
                    .cloned()
            });
        (current, stored)
    };
    assert_eq!(
        current.map(|(author, _head)| author),
        Some("acct-a".to_string()),
        "B's blind id is re-signed by A"
    );
    let stored = stored.expect("B's re-signed change is present on the relay");
    assert_eq!(
        stored["epoch"], removed["epoch"],
        "the re-signed change carries the new epoch: {stored}"
    );
    assert_eq!(
        stored["cause"], removed["n"],
        "the re-signed change cites the remove entry as its cause: {stored}"
    );

    // A new phone of the remover's account holds B's records, re-signed.
    let a2 = root.phone("a2");
    ok(
        &net,
        &a2,
        "add-phone",
        &json!({"relayUrl": ORIGIN, "token": TOKEN_A, "password": PASSWORD}),
    );
    ok0(&net, &a2, "sync");
    ok0(&net, &a2, "sync");
    assert!(
        snapshot(&a2).contains(&format!("record|rec_b1|{B_NOTE}|1357")),
        "A's new phone holds B's record: {:?}",
        snapshot(&a2)
    );
    assert_eq!(snapshot(&a2), snapshot(&a), "A's new phone matches A's rows");
    assert!(
        !contains(&net.stored_bytes(), B_NOTE),
        "the relay holds B's note as text"
    );
}

#[test]
fn a_second_not_head_is_log_busy_and_owes_nothing() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household_id) = household_with_b(&root, &net);
    b_writes_bob_record(&net, &b);
    ok0(&net, &a, "sync");

    let log_before = log_len(&net, &household_id);
    net.set_not_head(&household_id, 2);
    fails(
        &net,
        &a,
        "remove",
        &json!({"spaceId": household_id, "accountId": "acct-b"}),
        "log-busy",
    );
    assert_eq!(
        log_len(&net, &household_id),
        log_before,
        "a second not-head posts nothing"
    );
    assert_eq!(
        owed_json(&a, &household_id),
        "<null>",
        "a second not-head owes nothing"
    );

    // One forced not-head still removes: the entry is re-drafted over the fresh head and re-signs.
    net.set_not_head(&household_id, 1);
    let removed = ok(
        &net,
        &a,
        "remove",
        &json!({"spaceId": household_id, "accountId": "acct-b"}),
    );
    assert_eq!(removed["resign"]["entry"], removed["n"], "{removed}");
    assert!(
        removed["resign"]["resigned"].as_u64().is_some_and(|count| count >= 1),
        "the retried remove re-signed: {removed}"
    );
    assert_eq!(log_len(&net, &household_id), log_before + 1);
    assert_eq!(owed_json(&a, &household_id), "<null>");
}

#[test]
fn a_lost_append_reply_keeps_the_item_until_a_run_drops_it() {
    // The entry landed but the reply was lost: the item is kept, and the next run re-signs it.
    {
        let root = Root::new();
        let net = share_net();
        let (a, b, household_id) = household_with_b(&root, &net);
        b_writes_bob_record(&net, &b);
        ok0(&net, &a, "sync");

        let next_n = log_len(&net, &household_id);
        net.set_lost_append_reply(&household_id, 1);
        fails(
            &net,
            &a,
            "remove",
            &json!({"spaceId": household_id, "accountId": "acct-b"}),
            "relay-unreachable",
        );
        assert_eq!(
            log_len(&net, &household_id),
            next_n + 1,
            "the lost reply's entry landed on the relay"
        );
        assert!(
            owed_json(&a, &household_id).contains(&format!("\"n\":{next_n}")),
            "the item is kept after the lost reply: {}",
            owed_json(&a, &household_id)
        );

        // A refused log read leaves the local log stale: the owed item must NOT be dropped on
        // `entry-missing`, and the run warns `resign-incomplete` until the log can be read.
        net.set_unreadable(&household_id, true);
        let stale = ok0(&net, &a, "sync");
        assert!(
            stale["status"]["warnings"]
                .as_array()
                .is_some_and(|w| w.iter().any(|code| code == "resign-incomplete")),
            "a stale log keeps the owed item and warns resign-incomplete: {stale}"
        );
        assert!(
            owed_json(&a, &household_id).contains(&format!("\"n\":{next_n}")),
            "the owed item stays on a stale log: {}",
            owed_json(&a, &household_id)
        );
        net.set_unreadable(&household_id, false);

        let synced = ok0(&net, &a, "sync");
        let resigned = synced["status"]["duties"]["resigned"]
            .as_array()
            .expect("the run's resigned duties");
        assert!(
            resigned.iter().any(|done| done["entry"] == next_n
                && done["resigned"].as_u64().is_some_and(|count| count >= 1)),
            "the next run re-signed the kept item: {synced}"
        );
        assert_eq!(owed_json(&a, &household_id), "<null>", "the item is dropped once done");
        assert!(
            !contains(&net.stored_bytes(), B_NOTE),
            "the relay holds B's note as text"
        );
    }

    // The entry never landed: the item is kept, and the next run drops it without re-signing.
    {
        let root = Root::new();
        let net = share_net();
        let (a, b, household_id) = household_with_b(&root, &net);
        b_writes_bob_record(&net, &b);
        ok0(&net, &a, "sync");

        let next_n = log_len(&net, &household_id);
        net.set_unreachable_append(&household_id, 1);
        fails(
            &net,
            &a,
            "remove",
            &json!({"spaceId": household_id, "accountId": "acct-b"}),
            "relay-unreachable",
        );
        assert_eq!(
            log_len(&net, &household_id),
            next_n,
            "the unreachable append stored nothing"
        );
        assert!(
            owed_json(&a, &household_id).contains(&format!("\"n\":{next_n}")),
            "the item is kept after the unreachable append: {}",
            owed_json(&a, &household_id)
        );

        // A refused log read leaves the local log stale: the owed item must NOT be dropped on
        // `entry-missing`, and the run warns `resign-incomplete` until the log can be read.
        net.set_unreadable(&household_id, true);
        let stale = ok0(&net, &a, "sync");
        assert!(
            stale["status"]["warnings"]
                .as_array()
                .is_some_and(|w| w.iter().any(|code| code == "resign-incomplete")),
            "a stale log keeps the owed item and warns resign-incomplete: {stale}"
        );
        assert!(
            owed_json(&a, &household_id).contains(&format!("\"n\":{next_n}")),
            "the owed item stays on a stale log: {}",
            owed_json(&a, &household_id)
        );
        net.set_unreadable(&household_id, false);

        let synced = ok0(&net, &a, "sync");
        assert_eq!(
            synced["status"]["duties"]["resigned"],
            json!([]),
            "nothing re-signed for an entry that never landed: {synced}"
        );
        assert_eq!(
            owed_json(&a, &household_id),
            "<null>",
            "the next run drops the item whose entry never landed"
        );
        assert_eq!(log_len(&net, &household_id), next_n);
    }
}

/// The note A writes after B has left, which the relay must never hold as text and B must never read.
const A_AFTER_LEAVE_NOTE: &str = "anna-after-leave-2468";

#[test]
fn leaving_a_household_moves_the_ledger_home_and_an_admins_next_sync_rotates_and_resigns() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household_id) = household_with_b(&root, &net);
    b_writes_bob_record(&net, &b);
    ok0(&net, &a, "sync");

    // B leaves: its ledger comes home to its personal space with its rows, and the household is gone from its spaces.
    let left = ok(&net, &b, "leave", &json!({"spaceId": household_id}));
    assert_eq!(left["spaceId"], household_id, "{left}");
    assert_eq!(left["kind"], "household", "{left}");
    assert_eq!(left["ledgerMoved"], true, "{left}");
    assert!(left["n"].as_i64().is_some_and(|n| n > 0), "{left}");
    assert!(
        snapshot(&b).contains(&format!("record|rec_b1|{B_NOTE}|1357")),
        "B's ledger holds its own rows after the move: {:?}",
        snapshot(&b)
    );
    let listed = ok0(&net, &b, "spaces");
    let spaces = listed["spaces"].as_array().expect("the spaces");
    assert!(
        !spaces.iter().any(|space| space["spaceId"] == household_id),
        "the household is gone from B's spaces: {listed}"
    );
    assert!(
        spaces.iter().any(|space| space["ledger"] == true),
        "B's ledger is on a space B still holds: {listed}"
    );

    // A's next sync posts the rotate B's leave owes, and re-signs B's record under the new epoch.
    let synced = ok0(&net, &a, "sync");
    assert!(
        synced["status"]["duties"]["rotated"]
            .as_array()
            .is_some_and(|rotated| !rotated.is_empty()),
        "A's sync posts the rotate: {synced}"
    );
    assert!(
        synced["status"]["duties"]["resigned"]
            .as_array()
            .is_some_and(|resigned| !resigned.is_empty()),
        "A's sync re-signs B's record: {synced}"
    );

    // A writes a note after the rotation. B, no longer in the household, cannot read it, and the relay holds it nowhere as text.
    sql(
        &net,
        &a,
        &format!(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, local_time, account_id, category_id,
                 payee_raw, payee_normalized, note, source, parse_status, is_reviewed, category_confirmed, created_at, updated_at)
               VALUES ('rec_a2', 'spending', 2468, 'THB', '2026-01-06', '09:00', 'bank_test', 'cat_test', 'Shop', 'shop',
                 '{A_AFTER_LEAVE_NOTE}', 'manual', 'ok', 1, 1, '2026-01-06T02:00:00.000Z', '2026-01-06T02:00:00.000Z');"
        ),
    );
    ok0(&net, &a, "sync");
    ok0(&net, &b, "sync");
    assert!(
        !snapshot(&b)
            .iter()
            .any(|row| row.contains(A_AFTER_LEAVE_NOTE)),
        "B cannot read A's note after it left: {:?}",
        snapshot(&b)
    );
    assert!(
        !contains(&net.stored_bytes(), A_AFTER_LEAVE_NOTE),
        "the relay holds A's note as text"
    );
}

#[test]
fn a_removed_members_next_sync_detaches_the_space_and_moves_the_ledger_home() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household_id) = household_with_b(&root, &net);
    b_writes_bob_record(&net, &b);
    ok0(&net, &a, "sync");

    // A removes B from the household.
    ok(
        &net,
        &a,
        "remove",
        &json!({"spaceId": household_id, "accountId": "acct-b"}),
    );

    // A bare relay refusal on the log step never departs the space.
    net.set_unreadable(&household_id, true);
    let refused = ok0(&net, &b, "sync");
    assert_eq!(
        refused["status"]["departed"],
        json!([]),
        "a refused log read does not depart the space: {refused}"
    );
    net.set_unreadable(&household_id, false);

    // B's next sync reads the household's log, sees the removal, and detaches the household: its ledger goes home with its rows.
    let synced = ok0(&net, &b, "sync");
    let departed = synced["status"]["departed"]
        .as_array()
        .expect("the departed spaces");
    assert!(
        departed
            .iter()
            .any(|gone| gone == &json!({"spaceId": household_id, "reason": "removed"})),
        "B's status names the household as removed: {synced}"
    );
    assert!(
        snapshot(&b).contains(&format!("record|rec_b1|{B_NOTE}|1357")),
        "B's rows remain intact on its personal space: {:?}",
        snapshot(&b)
    );
    let listed = ok0(&net, &b, "spaces");
    let spaces = listed["spaces"].as_array().expect("the spaces");
    assert!(
        !spaces.iter().any(|space| space["spaceId"] == household_id),
        "the household is gone from B's spaces: {listed}"
    );
    assert!(
        spaces.iter().any(|space| space["ledger"] == true),
        "B's ledger is on a space B still holds: {listed}"
    );
}

#[test]
fn leave_refuses_invalid_targets_and_tolerates_removal_meanwhile() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household_id) = household_with_b(&root, &net);
    b_writes_bob_record(&net, &b);
    ok0(&net, &a, "sync");

    // Preflight refusals: unknown space, personal space, and owner cannot leave.
    fails(
        &net,
        &a,
        "leave",
        &json!({"spaceId": "00000000000000000000000000000000"}),
        "space-unknown",
    );
    let a_spaces = ok0(&net, &a, "spaces");
    let personal_id = a_spaces["spaces"]
        .as_array()
        .expect("spaces")
        .iter()
        .find(|space| space["spaceId"] != household_id)
        .and_then(|space| space["spaceId"].as_str())
        .expect("personal space id")
        .to_string();
    fails(
        &net,
        &a,
        "leave",
        &json!({"spaceId": personal_id}),
        "personal-space",
    );
    fails(
        &net,
        &a,
        "leave",
        &json!({"spaceId": household_id}),
        "owner-cannot-leave",
    );

    // A removes B, then B runs `leave` without syncing first: tolerates removal meanwhile and moves B's ledger home.
    ok(
        &net,
        &a,
        "remove",
        &json!({"spaceId": household_id, "accountId": "acct-b"}),
    );
    let left = ok(&net, &b, "leave", &json!({"spaceId": household_id}));
    assert_eq!(left["spaceId"], household_id, "{left}");
    assert_eq!(left["ledgerMoved"], true, "{left}");
    assert!(
        snapshot(&b).contains(&format!("record|rec_b1|{B_NOTE}|1357")),
        "B's rows remain intact after leaving while removed: {:?}",
        snapshot(&b)
    );
    let b_spaces = ok0(&net, &b, "spaces");
    let spaces = b_spaces["spaces"].as_array().expect("spaces");
    assert!(
        !spaces.iter().any(|space| space["spaceId"] == household_id),
        "the household is gone from B's spaces: {b_spaces}"
    );
}

/// B's local edit: a row B writes on its phone and does not sync before A demotes it.
const B_LOCAL_NOTE: &str = "bob-local-edit-4242";
/// A's note after B is demoted: the household keeps moving, and B's pull from it, as a reader, still runs clean.
const A_AFTER_DEMOTION_NOTE: &str = "anna-after-demotion-8642";

/// B writes a local edit on its phone and does not sync it.
fn b_writes_local_edit(net: &Net, b: &Path) {
    sql(
        net,
        b,
        &format!(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, local_time, account_id, category_id,
                 payee_raw, payee_normalized, note, source, parse_status, is_reviewed, category_confirmed, created_at, updated_at)
               VALUES ('rec_b2', 'spending', 4242, 'THB', '2026-01-06', '10:15', 'bank_test', 'cat_test', 'Shop', 'shop',
                 '{B_LOCAL_NOTE}', 'manual', 'ok', 1, 1, '2026-01-06T03:15:00.000Z', '2026-01-06T03:15:00.000Z');"
        ),
    );
}

/// A writes a record into the household, which B's pull must take without a refusal once B is a reader.
fn a_writes_after_demotion(net: &Net, a: &Path) {
    sql(
        net,
        a,
        &format!(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, local_time, account_id, category_id,
                 payee_raw, payee_normalized, note, source, parse_status, is_reviewed, category_confirmed, created_at, updated_at)
               VALUES ('rec_a3', 'spending', 8642, 'THB', '2026-01-07', '09:30', 'bank_test', 'cat_test', 'Shop', 'shop',
                 '{A_AFTER_DEMOTION_NOTE}', 'manual', 'ok', 1, 1, '2026-01-07T02:30:00.000Z', '2026-01-07T02:30:00.000Z');"
        ),
    );
}

/// The id of a phone's personal space: the one of its spaces that is not the household. A `spaces` list labels the personal space
/// `household` (the kind its `sync.space` record gives), so the kind does not name it.
fn personal_space_id(net: &Net, dir: &Path, household_id: &str) -> String {
    let listed = ok0(net, dir, "spaces");
    listed["spaces"]
        .as_array()
        .expect("a spaces list")
        .iter()
        .find(|space| space["spaceId"] != household_id)
        .expect("the personal space")["spaceId"]
        .as_str()
        .expect("a space id")
        .to_string()
}

/// Whether a `spaces` reply gives the ledger to B's personal space: the ledger is on a space other than the household, held by this
/// account alone, so it is the personal space with its owner as the one member.
fn ledger_is_personal(listed: &Value, household_id: &str) -> bool {
    listed["spaces"]
        .as_array()
        .expect("a spaces list")
        .iter()
        .any(|space| {
            space["spaceId"] != household_id
                && space["ledger"] == true
                && space["role"] == "owner"
                && space["members"] == 1
        })
}

#[test]
fn a_demoted_ledger_holder_goes_home_and_stays_joined() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household_id) = household_with_b(&root, &net);
    b_writes_bob_record(&net, &b);
    ok0(&net, &a, "sync");
    // A writes a record before demoting B (B has not pulled it yet): the pull must land BEFORE B's ledger moves home.
    const A_BEFORE_DEMOTION_NOTE: &str = "anna-before-demotion-7331";
    sql(
        &net,
        &a,
        &format!(
            "INSERT INTO records (id, kind, amount_satang, currency, local_date, local_time, account_id, category_id,
                 payee_raw, payee_normalized, note, source, parse_status, is_reviewed, category_confirmed, created_at, updated_at)
               VALUES ('rec_a_pre', 'spending', 7331, 'THB', '2026-01-06', '09:00', 'bank_test', 'cat_test', 'Shop', 'shop',
                 '{A_BEFORE_DEMOTION_NOTE}', 'manual', 'ok', 1, 1, '2026-01-06T02:00:00.000Z', '2026-01-06T02:00:00.000Z');"
        ),
    );
    ok0(&net, &a, "sync");
    // B writes a row it does not sync before A demotes it: the edit is on B's phone only.
    b_writes_local_edit(&net, &b);

    // A demotes B from writer to reader. A demotion that takes writing away starts a new epoch and re-signs B's records.
    let changed = ok(
        &net,
        &a,
        "set-role",
        &json!({"spaceId": household_id, "accountId": "acct-b", "role": "reader"}),
    );
    assert_eq!(changed["spaceId"], household_id, "{changed}");
    assert_eq!(changed["accountId"], "acct-b", "{changed}");
    assert_eq!(changed["from"], "writer", "{changed}");
    assert_eq!(changed["to"], "reader", "{changed}");
    assert_eq!(changed["newEpoch"], true, "{changed}");
    assert!(
        changed["resign"]["resigned"]
            .as_u64()
            .is_some_and(|count| count >= 1),
        "the demotion re-signed at least B's record: {changed}"
    );

    // Record B's personal space change count on the relay before the demotion sync.
    let b_personal_id = ok0(&net, &b, "spaces")["spaces"]
        .as_array()
        .expect("B's spaces")
        .iter()
        .find(|space| space["spaceId"] != household_id)
        .and_then(|space| space["spaceId"].as_str())
        .expect("B's personal space id")
        .to_string();
    let b_personal_before = blinds_by_author(&net, &b_personal_id, "acct-b").len();

    // B's next sync sees the demotion. Its ledger goes home with its rows, including the local edit, and the run is clean:
    // a reader's pass pulls from the household and pushes nothing there. The household stays joined as a reader.
    let synced = ok0(&net, &b, "sync");
    assert!(
        synced["status"]["problem"].is_null(),
        "B's sync runs clean, with no refused push: {synced}"
    );
    let rows = snapshot(&b);
    assert!(
        rows.contains(&format!("record|rec_b1|{B_NOTE}|1357")),
        "B's record moved home: {rows:?}"
    );
    assert!(
        rows.contains(&format!("record|rec_b2|{B_LOCAL_NOTE}|4242")),
        "B's local edit moved home: {rows:?}"
    );
    assert!(
        rows.contains(&format!("record|rec_a_pre|{A_BEFORE_DEMOTION_NOTE}|7331")),
        "A's pre-demotion record landed before B's ledger moved home: {rows:?}"
    );
    // Confirm B's personal space on the relay actually received the moved rows and pointer tombstone.
    let b_personal_after = blinds_by_author(&net, &b_personal_id, "acct-b").len();
    assert!(
        b_personal_after >= b_personal_before + 3,
        "B's personal space on the relay received the moved rows (before {b_personal_before}, after {b_personal_after})"
    );
    let listed = ok0(&net, &b, "spaces");
    let spaces = listed["spaces"].as_array().expect("the spaces");
    assert!(
        spaces.iter().any(|space| space["spaceId"] == household_id
            && space["role"] == "reader"
            && space["ledger"] == false),
        "the household stays joined as a reader, and is not the ledger: {listed}"
    );
    assert!(
        ledger_is_personal(&listed, &household_id),
        "B's ledger is its personal space: {listed}"
    );

    // A writes after the demotion. B's next pull from the household is clean, and the ledger stays home.
    a_writes_after_demotion(&net, &a);
    ok0(&net, &a, "sync");
    let after = ok0(&net, &b, "sync");
    assert!(
        after["status"]["problem"].is_null(),
        "B's pull from the household is clean as a reader: {after}"
    );
    let listed = ok0(&net, &b, "spaces");
    assert!(
        ledger_is_personal(&listed, &household_id),
        "the ledger does not move back to the household: {listed}"
    );

    // The relay holds none of the notes as text.
    for needle in [B_NOTE, B_LOCAL_NOTE, A_AFTER_DEMOTION_NOTE] {
        assert!(
            !contains(&net.stored_bytes(), needle),
            "the relay holds {needle} as text"
        );
    }
}

#[test]
fn a_reader_promoted_back_keeps_its_ledger_home_and_bad_role_changes_are_refused() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household_id) = household_with_b(&root, &net);
    b_writes_bob_record(&net, &b);
    ok0(&net, &a, "sync");
    ok(
        &net,
        &a,
        "set-role",
        &json!({"spaceId": household_id, "accountId": "acct-b", "role": "reader"}),
    );
    ok0(&net, &b, "sync");

    // A promotes B back to writer. Nothing is taken away, so the change starts no epoch and owes no re-sign.
    let promoted = ok(
        &net,
        &a,
        "set-role",
        &json!({"spaceId": household_id, "accountId": "acct-b", "role": "writer"}),
    );
    assert_eq!(promoted["from"], "reader", "{promoted}");
    assert_eq!(promoted["to"], "writer", "{promoted}");
    assert_eq!(promoted["newEpoch"], false, "{promoted}");
    assert_eq!(promoted["resign"], Value::Null, "{promoted}");

    // The promotion does not move B's ledger back to the household.
    let synced = ok0(&net, &b, "sync");
    assert!(synced["status"]["problem"].is_null(), "{synced}");
    let listed = ok0(&net, &b, "spaces");
    let spaces = listed["spaces"].as_array().expect("the spaces");
    assert!(
        spaces.iter().any(|space| space["spaceId"] == household_id
            && space["role"] == "writer"
            && space["ledger"] == false),
        "the household is joined as a writer, not the ledger: {listed}"
    );
    assert!(
        ledger_is_personal(&listed, &household_id),
        "B's ledger stays on its personal space: {listed}"
    );

    // Each refusal names its code, and posts no entry.
    let personal = personal_space_id(&net, &a, &household_id);
    let log_before = log_len(&net, &household_id);
    for role in ["owner", "emergency", "root"] {
        fails(
            &net,
            &a,
            "set-role",
            &json!({"spaceId": household_id, "accountId": "acct-b", "role": role}),
            "bad-role",
        );
    }
    fails(
        &net,
        &a,
        "set-role",
        &json!({"spaceId": household_id, "accountId": "acct-b", "role": "writer"}),
        "same-role",
    );
    fails(
        &net,
        &a,
        "set-role",
        &json!({"spaceId": household_id, "accountId": "acct-a", "role": "reader"}),
        "self-role",
    );
    fails(
        &net,
        &a,
        "set-role",
        &json!({"spaceId": personal, "accountId": "acct-b", "role": "reader"}),
        "personal-space",
    );
    fails(
        &net,
        &a,
        "set-role",
        &json!({"spaceId": "no-such-space", "accountId": "acct-b", "role": "reader"}),
        "space-unknown",
    );
    fails(
        &net,
        &a,
        "set-role",
        &json!({"spaceId": household_id, "accountId": "acct-c", "role": "reader"}),
        "member-unknown",
    );
    assert_eq!(
        log_len(&net, &household_id),
        log_before,
        "the refusals post no entry"
    );
}

/// The books of a summary journey's owner: one account and one spending category, written before the first sync.
const SUMMARY_BOOKS: &str = "
INSERT INTO accounts (id, name_en, name_th, kind, bank_code, color, uses_shared_album, enabled)
  VALUES ('acct_summary', 'Summary bank', 'ธนาคาร', 'bank', '999', '#111111', 0, 1);
INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)
  VALUES ('cat_summary_food', 'Summary food', 'อาหาร', 'spending', 'x', '#222222', 0, 1, 0);
";

/// A note the owner writes on its records: it must never reach the relay as text.
const SUMMARY_NOTE: &str = "summary-note the relay must not read";

/// Writes one record through the app's own record writer (`upsert-record`) into the owner's account, and gives its id.
fn write_summary_record(
    net: &Net,
    dir: &Path,
    kind: &str,
    minor: i64,
    date: &str,
    category: Option<&str>,
) -> String {
    let saved = ok(
        net,
        dir,
        "upsert-record",
        &json!({
            "kind": kind,
            "amountSatang": minor,
            "localDate": date,
            "accountId": "acct_summary",
            "categoryId": category,
            "note": SUMMARY_NOTE,
            "tagIds": [],
        }),
    );
    saved["id"].as_str().expect("a record id").to_string()
}

/// The summary spaces a phone reads (`shared`).
fn shared_views(net: &Net, dir: &Path) -> Vec<Value> {
    ok0(net, dir, "shared")["shared"]
        .as_array()
        .expect("a shared list")
        .clone()
}

#[test]
fn a_summary_space_shares_its_month_summaries_with_a_reader_and_follows_their_changes() {
    let root = Root::new();
    let net = share_net();
    let (a, c) = (root.phone("a"), root.phone("c"));
    turn_on_account(&net, &a, TOKEN_A);
    sql(&net, &a, SUMMARY_BOOKS);
    ok0(&net, &a, "sync");
    let created = ok(
        &net,
        &a,
        "space-create",
        &json!({"kind": "summary", "name": "Summary", "myName": "Ana A"}),
    );
    let space = created["spaceId"].as_str().expect("a space id").to_string();
    ok0(&net, &a, "sync");
    // The plan summary is on by default: switching to the month summary takes it off, and no plan record exists to delete.
    let switched = ok(
        &net,
        &a,
        "summaries",
        &json!({"spaceId": space, "summaries": ["openjot.month-summary"]}),
    );
    assert_eq!(switched["summaries"], json!(["openjot.month-summary"]));
    assert_eq!(switched["deleted"], 0);
    assert_eq!(space_view(&net, &a, &space)["kind"], "summary");

    // A invites C as a reader, C joins by the link, and A admits C with C's safety code.
    let invited = ok(
        &net,
        &a,
        "invite",
        &json!({"spaceId": space, "role": "reader"}),
    );
    let invite_id = invited["inviteId"].as_str().expect("an invite id").to_string();
    let link = invited["link"].as_str().expect("a link").to_string();
    turn_on_account(&net, &c, TOKEN_C);
    let joined = ok(
        &net,
        &c,
        "join-space",
        &json!({"link": link, "myName": "Cora C"}),
    );
    let c_safety = joined["safetyCode"]
        .as_str()
        .expect("a safety code")
        .to_string();
    let requests = ok0(&net, &a, "requests");
    let ready = requests["requests"]
        .as_array()
        .expect("a requests list")
        .iter()
        .find(|request| request["inviteId"] == invite_id)
        .expect("C's request waits")
        .clone();
    assert_eq!(ready["status"], "ready");
    assert_eq!(ready["name"], "Cora C");
    ok(
        &net,
        &a,
        "admit",
        &json!({"inviteId": invite_id, "code": c_safety}),
    );
    let a_code = member_code(&net, &a, &space, "acct-a");
    ok(
        &net,
        &c,
        "accept",
        &json!({"spaceId": space, "code": a_code}),
    );
    ok0(&net, &c, "sync");
    ok0(&net, &a, "sync");

    // C reads the space as a reader with no month yet. A reads no shared space, and C cannot change the summaries.
    let views = shared_views(&net, &c);
    assert_eq!(views.len(), 1);
    assert_eq!(views[0]["spaceId"], space.as_str());
    assert_eq!(views[0]["name"], "Summary");
    assert_eq!(
        views[0]["owner"],
        json!({"accountId": "acct-a", "name": "Ana A"})
    );
    assert_eq!(views[0]["role"], "reader");
    assert_eq!(views[0]["months"], json!([]));
    assert_eq!(shared_views(&net, &a), Vec::<Value>::new());
    fails(
        &net,
        &c,
        "summaries",
        &json!({"spaceId": space, "summaries": []}),
        "not-allowed",
    );
    fails(
        &net,
        &a,
        "summaries",
        &json!({"spaceId": space, "summaries": ["sync.card"]}),
        "bad-summary",
    );
    fails(
        &net,
        &a,
        "summaries",
        &json!({"spaceId": "no-such-space", "summaries": []}),
        "space-unknown",
    );
    let personal = personal_space_id(&net, &a, &space);
    fails(
        &net,
        &a,
        "summaries",
        &json!({"spaceId": personal, "summaries": []}),
        "not-summary-space",
    );

    // A writes this month's spending and income, and syncs: Duty 3 writes one month summary, and the status reports it.
    let month = crate::sync::adapter::share::summaries::current_month();
    write_summary_record(
        &net,
        &a,
        "spending",
        98_765,
        &format!("{month}-02"),
        Some("cat_summary_food"),
    );
    write_summary_record(&net, &a, "income", 150_000, &format!("{month}-01"), None);
    let synced = ok0(&net, &a, "sync");
    assert_eq!(
        synced["status"]["duties"]["summaries"],
        json!([{"spaceId": space, "written": 1, "deleted": 0}])
    );
    ok0(&net, &c, "sync");
    let views = shared_views(&net, &c);
    assert_eq!(views[0]["invalid"], 0);
    assert_eq!(
        views[0]["months"],
        json!([{
            "month": month,
            "currency": "THB",
            "income": "1500.00",
            "spending": "987.65",
            "categories": [{"name": "Summary food", "amount": "987.65"}]
        }])
    );

    // A adds another spending: the next sync writes the month again, and a sync with no change writes nothing.
    write_summary_record(
        &net,
        &a,
        "spending",
        12_345,
        &format!("{month}-03"),
        Some("cat_summary_food"),
    );
    let changed = ok0(&net, &a, "sync");
    assert_eq!(
        changed["status"]["duties"]["summaries"],
        json!([{"spaceId": space, "written": 1, "deleted": 0}])
    );
    let unchanged = ok0(&net, &a, "sync");
    assert_eq!(unchanged["status"]["duties"]["summaries"], json!([]));
    // C pulls the owner's updated month summary without hitting the mass-change hold (#1593).
    ok0(&net, &c, "sync");
    let views = shared_views(&net, &c);
    assert_eq!(views[0]["invalid"], 0);
    assert_eq!(
        views[0]["months"],
        json!([{
            "month": month,
            "currency": "THB",
            "income": "1500.00",
            "spending": "1111.10",
            "categories": [{"name": "Summary food", "amount": "1111.10"}]
        }])
    );

    // A switches the month summaries off: its record is tombstoned, nothing is written after, and C sees no months.
    let off = ok(
        &net,
        &a,
        "summaries",
        &json!({"spaceId": space, "summaries": []}),
    );
    assert_eq!(off["summaries"], json!([]));
    assert_eq!(off["deleted"], 1);
    let after_off = ok0(&net, &a, "sync");
    assert_eq!(after_off["status"]["duties"]["summaries"], json!([]));
    ok0(&net, &c, "sync");
    assert_eq!(shared_views(&net, &c)[0]["months"], json!([]));

    // Switching month summaries back on revives the tombstoned month cleanly: A writes once (no rewrite loop), and C sees it again.
    let back_on = ok(
        &net,
        &a,
        "summaries",
        &json!({"spaceId": space, "summaries": ["openjot.month-summary"]}),
    );
    assert_eq!(back_on["summaries"], json!(["openjot.month-summary"]));
    let after_on = ok0(&net, &a, "sync");
    assert_eq!(
        after_on["status"]["duties"]["summaries"],
        json!([]),
        "revived month does not rewrite on the next sync: {after_on}"
    );
    ok0(&net, &c, "sync");
    let revived = shared_views(&net, &c);
    assert_eq!(revived[0]["invalid"], 0);
    assert_eq!(
        revived[0]["months"],
        json!([{
            "month": month,
            "currency": "THB",
            "income": "1500.00",
            "spending": "1111.10",
            "categories": [{"name": "Summary food", "amount": "1111.10"}]
        }])
    );

    // The relay holds no note, category name or summary amount as text.
    for needle in [SUMMARY_NOTE, "Summary food", "987.65", "1111.10", "1500.00"] {
        assert!(
            !contains(&net.stored_bytes(), needle),
            "the relay holds {needle} as text"
        );
    }
}
