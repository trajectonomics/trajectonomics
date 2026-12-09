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
