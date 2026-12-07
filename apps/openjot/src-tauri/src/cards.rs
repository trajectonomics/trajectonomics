//! Registry of the credit-card wallets: one per statement issuer (ADR 0020 section 2).
//!
//! Each card is a Wallet whose `accounts.kind` is `card`. They are seeded disabled (db.rs), so
//! they appear in Add wallet until the person enables one or a statement enables it. Each entry
//! carries `payee_marks`, the receiver names a bank slip prints when it pays this card's bill
//! (ADR 0020 section 7). See docs/design/credit-cards.md, "Starting payee marks".

use chrono::{DateTime, Duration};
use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

use crate::statement::Issuer;
use crate::wallet::{counts_from, latest_anchor, LedgerMovement};

/// One credit-card wallet: the account for one statement issuer.
#[derive(Debug, Clone)]
pub struct CardIssuerDef {
    /// Stable slug, e.g. `"card_ktc"`. Also the account id.
    pub id: &'static str,
    pub issuer: Issuer,
    pub name_en: &'static str,
    pub name_th: &'static str,
    /// Brand colour as a `#RRGGBB` hex string.
    pub color: &'static str,
    /// Lowercase receiver names that identify this card's bill payment (see `mark_in`).
    pub payee_marks: &'static [&'static str],
}

/// Every credit-card wallet, one per statement issuer.
pub const ALL_CARD_ISSUERS: &[CardIssuerDef] = &[
    CardIssuerDef {
        id: "card_kbank",
        issuer: Issuer::KBank,
        name_en: "KBank credit card",
        name_th: "บัตรเครดิตกสิกรไทย",
        color: "#138F2D",
        payee_marks: &["kbank plustinum", "kbank platinum", "บัตรเครดิตกสิกร"],
    },
    CardIssuerDef {
        id: "card_scb",
        issuer: Issuer::Scb,
        name_en: "CardX (SCB)",
        name_th: "บัตรเครดิตคาร์ดเอ็กซ์",
        color: "#4E2A84",
        payee_marks: &["cardx", "scb card"],
    },
    CardIssuerDef {
        id: "card_ktc",
        issuer: Issuer::Ktc,
        name_en: "KTC",
        name_th: "เคทีซี",
        color: "#0B4F9C",
        payee_marks: &["ktc", "krungthai card", "เคทีซี", "บัตรกรุงไทย"],
    },
    CardIssuerDef {
        id: "card_krungsri",
        issuer: Issuer::Krungsri,
        name_en: "Krungsri credit card",
        name_th: "บัตรเครดิตกรุงศรี",
        color: "#FEC43B",
        payee_marks: &["krungsri card", "krungsri first choice", "central the1"],
    },
    CardIssuerDef {
        id: "card_bbl",
        issuer: Issuer::Bbl,
        name_en: "Bangkok Bank credit card",
        name_th: "บัตรเครดิตกรุงเทพ",
        color: "#1E4598",
        payee_marks: &["bbl card", "bangkok bank card"],
    },
    CardIssuerDef {
        id: "card_ttb",
        issuer: Issuer::Ttb,
        name_en: "ttb credit card",
        name_th: "บัตรเครดิตทีทีบี",
        color: "#F26B21",
        payee_marks: &["ttb card"],
    },
    CardIssuerDef {
        id: "card_uob",
        issuer: Issuer::Uob,
        name_en: "UOB credit card",
        name_th: "บัตรเครดิตยูโอบี",
        color: "#0A2A6B",
        payee_marks: &["uob card"],
    },
    CardIssuerDef {
        id: "card_aeon",
        issuer: Issuer::Aeon,
        name_en: "AEON",
        name_th: "อิออน",
        color: "#E60012",
        payee_marks: &[
            "aeon thana sinsap",
            "aeon credit",
            "aeon card",
            "อิออน ธนสินทรัพย์",
        ],
    },
];

/// The card wallet for a statement issuer. Every issuer has one (a test checks it), so this
/// never returns `None` (ADR 0020 section 2).
pub fn card_for_issuer(issuer: Issuer) -> &'static CardIssuerDef {
    ALL_CARD_ISSUERS
        .iter()
        .find(|card| card.issuer == issuer)
        .expect("every statement issuer has a card wallet")
}

/// `accounts.kind` of a credit-card wallet.
pub fn is_card_kind(kind: &str) -> bool {
    kind == "card"
}

/// Whether an account is a credit card.
pub fn is_card_account(conn: &Connection, account_id: &str) -> Result<bool, String> {
    let kind: Option<String> = conn
        .query_row(
            "SELECT kind FROM accounts WHERE id = ?1",
            params![account_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("read account kind: {e}"))?;
    Ok(kind.is_some_and(|kind| is_card_kind(&kind)))
}

/// Runs `write`, a save of a record that stands for a payment a card's placeholder already
/// shows (ADR 0020 section 6). The oldest unreviewed placeholder of this card and amount, dated
/// after `dated_after` and through `dated_through`, is deleted first, unless it has debt links.
/// The card's latest anchor decides whether a kept anchor is needed: only the placeholder
/// (`P`) and the saved record (`R`) are compared, each by whether it counts from that anchor.
/// Returns `write`'s result and whether a placeholder was replaced.
pub fn replace_placeholder<T>(
    conn: &Connection,
    card_id: &str,
    amount_satang: i64,
    dated_after: &str,
    dated_through: &str,
    saved_id: impl Fn(&T) -> String,
    write: impl FnOnce() -> Result<T, String>,
) -> Result<(T, bool), String> {
    let Some(placeholder) =
        unreviewed_placeholder(conn, card_id, amount_satang, dated_after, dated_through)?
    else {
        return Ok((write()?, false));
    };
    let placeholder_movement = movement_of(conn, &placeholder)?;
    conn.execute("DELETE FROM records WHERE id = ?1", params![placeholder])
        .map_err(|e| format!("delete payment placeholder: {e}"))?;
    let value = write()?;
    let record_movement = movement_of(conn, &saved_id(&value))?;
    if let Some(anchor) = latest_anchor(conn, card_id, None)? {
        match (
            counts_from(&anchor, &placeholder_movement),
            counts_from(&anchor, &record_movement),
        ) {
            (false, true) => keep_balance(conn, card_id, amount_satang)?,
            (true, false) => keep_balance(conn, card_id, -amount_satang)?,
            _ => {}
        }
    }
    Ok((value, true))
}

/// One record as the card's balance reads it.
fn movement_of(conn: &Connection, record_id: &str) -> Result<LedgerMovement, String> {
    conn.query_row(
        "SELECT kind, amount_satang, local_date, created_at, account_id, pocket_id,
                to_account_id, to_pocket_id, to_holding_id
         FROM records WHERE id = ?1",
        params![record_id],
        |r| {
            Ok(LedgerMovement {
                kind: r.get(0)?,
                amount_satang: r.get(1)?,
                local_date: r.get(2)?,
                created_at: r.get(3)?,
                account_id: r.get(4)?,
                pocket_id: r.get(5)?,
                to_account_id: r.get(6)?,
                to_pocket_id: r.get(7)?,
                to_holding_id: r.get(8)?,
            })
        },
    )
    .map_err(|e| format!("read record for the card balance: {e}"))
}

/// The oldest unreviewed payment placeholder for this card and amount that has no debt links.
fn unreviewed_placeholder(
    conn: &Connection,
    card_id: &str,
    amount_satang: i64,
    dated_after: &str,
    dated_through: &str,
) -> Result<Option<String>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id FROM records
             WHERE kind = 'transfer' AND account_id IS NULL AND to_account_id = ?1
               AND to_holding_id IS NULL AND source = 'pdf_statement'
               AND parse_status = 'needs_review' AND is_reviewed = 0
               AND amount_satang = ?2 AND local_date > ?3 AND local_date <= ?4
             ORDER BY created_at, id",
        )
        .map_err(|e| format!("prepare placeholders: {e}"))?;
    let ids = stmt
        .query_map(
            params![card_id, amount_satang, dated_after, dated_through],
            |r| r.get::<_, String>(0),
        )
        .map_err(|e| format!("query placeholders: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(ids
        .into_iter()
        .find(|id| !crate::debts::has_debt_links(conn, id)))
}

/// Writes a kept anchor on the card, dated as its latest anchor and 1 ms after it, at that
/// anchor's balance less `shift` (ADR 0020 section 6). Records that counted from the latest
/// anchor still count from this one, so the card keeps the balance it showed.
fn keep_balance(conn: &Connection, card_id: &str, shift: i64) -> Result<(), String> {
    let Some(latest) = latest_anchor(conn, card_id, None)? else {
        return Ok(());
    };
    let set_at = DateTime::parse_from_rfc3339(&latest.set_at)
        .map_err(|e| format!("read anchor time: {e}"))?
        + Duration::milliseconds(1);
    conn.execute(
        "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at, kept)
         VALUES (?1, ?2, NULL, ?3, ?4, ?5, 1)",
        params![
            Uuid::now_v7().to_string(),
            card_id,
            latest.balance_satang - shift,
            latest.local_date,
            set_at.to_rfc3339()
        ],
    )
    .map_err(|e| format!("insert kept anchor: {e}"))?;
    Ok(())
}

/// Lowercases a receiver name and collapses its whitespace.
fn normalize_receiver(name: &str) -> String {
    name.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

/// Whether one payee mark matches a normalized receiver name. An ASCII mark matches only where
/// it starts and ends at the start or end of the name, or next to a character that is not a
/// letter or digit, so `ktc` matches `KTC PAYMENT` and not `BKTC`. A Thai mark matches as a
/// substring, because Thai has no word spaces and each mark is a whole company or product name.
fn mark_in(receiver: &str, mark: &str) -> bool {
    if !mark.is_ascii() {
        return receiver.contains(mark);
    }
    receiver.match_indices(mark).any(|(start, _)| {
        let end = start + mark.len();
        let before = receiver[..start].chars().next_back();
        let after = receiver[end..].chars().next();
        !before.is_some_and(char::is_alphanumeric) && !after.is_some_and(char::is_alphanumeric)
    })
}

/// Whether a receiver name carries one of this card's payee marks (ADR 0020 section 7).
pub fn receiver_names_card(card: &CardIssuerDef, receiver: &str) -> bool {
    let normalized = normalize_receiver(receiver);
    card.payee_marks
        .iter()
        .any(|mark| mark_in(&normalized, mark))
}

/// The card whose payee mark names this receiver, when exactly one card does. A receiver that
/// matches no card, or two, is no card payee (ADR 0020 section 7).
pub fn card_for_payee(receiver: &str) -> Option<&'static CardIssuerDef> {
    let normalized = normalize_receiver(receiver);
    let mut found = ALL_CARD_ISSUERS.iter().filter(|card| {
        card.payee_marks
            .iter()
            .any(|mark| mark_in(&normalized, mark))
    });
    let first = found.next()?;
    found.next().is_none().then_some(first)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::statement::Issuer;

    #[test]
    fn registry_has_one_card_per_statement_issuer() {
        for issuer in Issuer::ALL {
            let cards: Vec<_> = ALL_CARD_ISSUERS
                .iter()
                .filter(|card| card.issuer == issuer)
                .collect();
            assert_eq!(cards.len(), 1, "{issuer:?} has one card wallet");
            assert_eq!(card_for_issuer(issuer).id, cards[0].id);
        }
        assert_eq!(ALL_CARD_ISSUERS.len(), Issuer::ALL.len());
        let mut ids: Vec<&str> = ALL_CARD_ISSUERS.iter().map(|card| card.id).collect();
        ids.sort_unstable();
        ids.dedup();
        assert_eq!(ids.len(), ALL_CARD_ISSUERS.len());
        assert!(
            ALL_CARD_ISSUERS
                .iter()
                .all(|card| card.id.starts_with("card_"))
        );
    }

    #[test]
    fn no_payee_mark_matches_two_issuers() {
        for card in ALL_CARD_ISSUERS {
            for mark in card.payee_marks {
                let matching: Vec<&str> = ALL_CARD_ISSUERS
                    .iter()
                    .filter(|other| {
                        other
                            .payee_marks
                            .iter()
                            .any(|m| mark_in(&normalize_receiver(mark), m))
                    })
                    .map(|other| other.id)
                    .collect();
                assert_eq!(matching, vec![card.id], "mark {mark:?}");
                assert_eq!(card_for_payee(mark).map(|c| c.id), Some(card.id));
            }
        }
    }

    #[test]
    fn an_ascii_mark_matches_only_on_word_boundaries() {
        assert_eq!(
            card_for_payee("KTC PAYMENT").map(|c| c.id),
            Some("card_ktc")
        );
        assert_eq!(card_for_payee("  ktc  ").map(|c| c.id), Some("card_ktc"));
        assert_eq!(card_for_payee("BKTC").map(|c| c.id), None);
        assert_eq!(card_for_payee("KTCX").map(|c| c.id), None);
        assert_eq!(
            card_for_payee("PAY KTC-ONLINE").map(|c| c.id),
            Some("card_ktc")
        );
    }

    #[test]
    fn the_bare_aeon_brand_is_not_a_card_payee() {
        assert_eq!(card_for_payee("อิออน").map(|c| c.id), None);
        assert_eq!(
            card_for_payee("AEON Thana Sinsap").map(|c| c.id),
            Some("card_aeon")
        );
        assert_eq!(
            card_for_payee("อิออน ธนสินทรัพย์").map(|c| c.id),
            Some("card_aeon")
        );
    }

    #[test]
    fn a_shop_named_first_choice_is_not_a_card_payee() {
        assert_eq!(card_for_payee("First Choice").map(|c| c.id), None);
        assert_eq!(
            card_for_payee("KRUNGSRI FIRST CHOICE").map(|c| c.id),
            Some("card_krungsri")
        );
    }

    #[test]
    fn a_card_kind_is_only_card() {
        assert!(is_card_kind("card"));
        assert!(!is_card_kind("bank"));
        assert!(!is_card_kind("wallet"));
    }
}
