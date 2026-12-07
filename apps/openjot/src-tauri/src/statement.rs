//! Local credit-card e-statement import.
//!
//! PDFs are decrypted and read on device. The password is used only for this
//! call and is never written to the database, logs, or the import report.
//! Parsers are fed text, so tests use synthetic statements only.

use std::collections::HashMap;

use chrono::{Local, NaiveDate};
use lopdf::{Document, LoadOptions};
use regex::Regex;
use rusqlite::{Connection, params};
use serde::Serialize;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::categorizer::classify_local;
use crate::db::normalize_payee;

const MAX_PDF_BYTES: usize = 8 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Issuer {
    KBank,
    Scb,
    Ktc,
    Krungsri,
    Bbl,
    Ttb,
    Uob,
    Aeon,
}

impl Issuer {
    pub const ALL: [Issuer; 8] = [
        Issuer::KBank,
        Issuer::Scb,
        Issuer::Ktc,
        Issuer::Krungsri,
        Issuer::Bbl,
        Issuer::Ttb,
        Issuer::Uob,
        Issuer::Aeon,
    ];

    fn as_str(self) -> &'static str {
        match self {
            Self::KBank => "kbank",
            Self::Scb => "scb",
            Self::Ktc => "ktc",
            Self::Krungsri => "krungsri",
            Self::Bbl => "bbl",
            Self::Ttb => "ttb",
            Self::Uob => "uob",
            Self::Aeon => "aeon",
        }
    }

    /// The card wallet this issuer's lines are filed on (ADR 0020 section 6).
    pub fn card_account_id(self) -> &'static str {
        crate::cards::card_for_issuer(self).id
    }

    /// The bank account this issuer's lines were filed on before cards (ADR 0020 section 8).
    pub(crate) fn legacy_bank_account(self) -> Option<&'static str> {
        match self {
            Self::KBank => Some("kbank"),
            Self::Scb => Some("scb"),
            Self::Ktc => Some("ktb"),
            Self::Krungsri => Some("bay"),
            Self::Bbl => Some("bbl"),
            Self::Ttb => Some("ttb"),
            Self::Uob => Some("uob"),
            Self::Aeon => None,
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::KBank => "KBank",
            Self::Scb => "SCB",
            Self::Ktc => "KTC",
            Self::Krungsri => "Krungsri",
            Self::Bbl => "BBL",
            Self::Ttb => "ttb",
            Self::Uob => "UOB",
            Self::Aeon => "AEON",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct StatementLine {
    local_date: String,
    payee: String,
    amount_satang: i64,
    credit: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportStatementReport {
    pub issuer: Option<String>,
    pub imported: usize,
    pub duplicates: usize,
    /// Lines that claimed records or check adjustments which already stood for them, without
    /// being duplicates: an absorbed transfer or purchase, a slip turned into a bill payment, or
    /// a part taken from a check adjustment (ADR 0020 section 6).
    pub matched: usize,
    pub skipped: usize,
    pub needs_password: bool,
    pub wrong_password: bool,
    pub message: Option<String>,
}

impl ImportStatementReport {
    fn flags(needs_password: bool, wrong_password: bool, message: &str) -> Self {
        Self {
            issuer: None,
            imported: 0,
            duplicates: 0,
            matched: 0,
            skipped: 0,
            needs_password,
            wrong_password,
            message: Some(message.to_string()),
        }
    }
}

/// Map legacy Thai PDF CMaps that emit the UPC private-use block back to Thai.
///
/// U+F700.. lines up with U+0E01 (ก). A second block at U+E000 lines up with U+0E00.
pub fn repair_thai_pua(text: &str) -> String {
    text.chars()
        .map(|ch| {
            let code = ch as u32;
            if (0xF700..=0xF77E).contains(&code) {
                char::from_u32(code - 0xF700 + 0x0E01).unwrap_or(ch)
            } else if (0xE000..=0xE07F).contains(&code) {
                char::from_u32(code - 0xE000 + 0x0E00).unwrap_or(ch)
            } else {
                ch
            }
        })
        .collect()
}

pub fn detect_issuer(text: &str) -> Option<Issuer> {
    let header = text
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .take(12)
        .collect::<Vec<_>>()
        .join("\n")
        .to_lowercase();

    if header.contains("aeon") || header.contains("อิออน") {
        return Some(Issuer::Aeon);
    }
    if header.contains("krungthai card") || header.contains("ktc") {
        return Some(Issuer::Ktc);
    }
    if header.contains("first choice")
        || header.contains("krungsri")
        || header.contains("ayudhya")
        || header.contains("กรุงศรี")
    {
        return Some(Issuer::Krungsri);
    }
    if header.contains("cardx")
        || header.contains("siam commercial")
        || header.contains("ไทยพาณิชย์")
        || header.contains("scb credit")
        || header.contains("scb card")
    {
        return Some(Issuer::Scb);
    }
    if header.contains("kasikorn") || header.contains("kbank") || header.contains("กสิกร")
    {
        return Some(Issuer::KBank);
    }
    if header.contains("united overseas") || has_word(&header, "uob") {
        return Some(Issuer::Uob);
    }
    if header.contains("tmbthanachart") || header.contains("ทีทีบี") || has_word(&header, "ttb")
    {
        return Some(Issuer::Ttb);
    }
    if header.contains("bangkok bank")
        || header.contains("bualuang")
        || header.contains("ธนาคารกรุงเทพ")
    {
        return Some(Issuer::Bbl);
    }
    None
}

fn has_word(text: &str, word: &str) -> bool {
    text.split(|ch: char| !ch.is_ascii_alphanumeric())
        .any(|part| part == word)
}

fn parse_kbank(text: &str) -> Vec<StatementLine> {
    parse_dated_lines(text)
}

fn parse_scb(text: &str) -> Vec<StatementLine> {
    parse_dated_lines(text)
}

fn parse_ktc(text: &str) -> Vec<StatementLine> {
    parse_dated_lines(text)
}

fn parse_krungsri(text: &str) -> Vec<StatementLine> {
    parse_dated_lines(text)
}

fn parse_bbl(text: &str) -> Vec<StatementLine> {
    parse_dated_lines(text)
}

fn parse_ttb(text: &str) -> Vec<StatementLine> {
    parse_dated_lines(text)
}

fn parse_uob(text: &str) -> Vec<StatementLine> {
    parse_dated_lines(text)
}

fn parse_aeon(text: &str) -> Vec<StatementLine> {
    parse_dated_lines(text)
}

fn parse_for_issuer(issuer: Issuer, text: &str) -> Vec<StatementLine> {
    match issuer {
        Issuer::KBank => parse_kbank(text),
        Issuer::Scb => parse_scb(text),
        Issuer::Ktc => parse_ktc(text),
        Issuer::Krungsri => parse_krungsri(text),
        Issuer::Bbl => parse_bbl(text),
        Issuer::Ttb => parse_ttb(text),
        Issuer::Uob => parse_uob(text),
        Issuer::Aeon => parse_aeon(text),
    }
}

/// Split statement text into a header plus one row per transaction.
///
/// PDF text extraction often joins lines with spaces. A row starts at a date.
/// A second date counts as part of the same row only when a few spaces separate them,
/// which is how posting-date columns show up.
fn statement_rows(text: &str) -> Vec<String> {
    let date_re = Regex::new(r"\d{1,2}[/-]\d{1,2}[/-]\d{2,4}").expect("date pattern");
    let dates: Vec<(usize, usize)> = date_re
        .find_iter(text)
        .map(|item| (item.start(), item.end()))
        .collect();
    if dates.is_empty() {
        return text
            .lines()
            .map(|line| line.trim().to_string())
            .filter(|line| !line.is_empty())
            .collect();
    }

    let mut rows = Vec::new();
    let header = text[..dates[0].0].trim();
    if !header.is_empty() {
        rows.extend(
            header
                .lines()
                .map(|line| line.trim().to_string())
                .filter(|line| !line.is_empty()),
        );
    }

    let mut index = 0;
    while index < dates.len() {
        let row_start = dates[index].0;
        if let Some(next) = dates.get(index + 1) {
            let gap = &text[dates[index].1..next.0];
            if gap.trim().is_empty() && gap.chars().count() <= 4 {
                index += 1;
            }
        }
        let stop = dates
            .get(index + 1)
            .map(|item| item.0)
            .unwrap_or(text.len());
        let row = text[row_start..stop].trim();
        if !row.is_empty() {
            rows.push(row.to_string());
        }
        index += 1;
    }
    rows
}

fn parse_dated_lines(text: &str) -> Vec<StatementLine> {
    let line_re = Regex::new(
        r"(?x)
        ^\s*
        (?P<d1>\d{1,2}[/-]\d{1,2}[/-]\d{2,4})
        (?:\s+(?P<d2>\d{1,2}[/-]\d{1,2}[/-]\d{2,4}))?
        \s+
        (?P<rest>.+?)
        \s*$
        ",
    )
    .expect("statement line pattern");
    let amount_re = Regex::new(
        r"(?xi)
        ^(?P<desc>.*\S)
        \s+
        (?P<amt>\(?\d{1,3}(?:,\d{3})*\.\d{2}\)?)
        (?:\s*(?P<flag>CR|DR|บาท|THB))?
        \s*$
        ",
    )
    .expect("statement amount pattern");

    let mut lines = Vec::new();
    for raw in statement_rows(text) {
        let raw = raw.trim();
        if raw.is_empty() {
            continue;
        }
        let Some(caps) = line_re.captures(raw) else {
            continue;
        };
        let Some(posted) = parse_statement_date(&caps["d1"]) else {
            continue;
        };
        let rest = caps.name("rest").map(|m| m.as_str()).unwrap_or("");
        let Some(amount_caps) = amount_re.captures(rest) else {
            continue;
        };
        let desc = amount_caps
            .name("desc")
            .map(|m| m.as_str().trim())
            .unwrap_or("");
        if desc.is_empty() || is_summary_row(desc) {
            continue;
        }
        let amt_raw = amount_caps.name("amt").map(|m| m.as_str()).unwrap_or("");
        let Some(amount_satang) = baht_to_satang(amt_raw) else {
            continue;
        };
        if amount_satang == 0 {
            continue;
        }
        let flag = amount_caps
            .name("flag")
            .map(|m| m.as_str().to_ascii_lowercase())
            .unwrap_or_default();
        let credit = flag == "cr" || amt_raw.contains('(') || looks_like_payment(desc);
        lines.push(StatementLine {
            local_date: posted.format("%Y-%m-%d").to_string(),
            payee: collapse_ws(desc),
            amount_satang,
            credit,
        });
    }
    lines
}

fn is_summary_row(desc: &str) -> bool {
    let lower = desc.to_lowercase();
    const SKIP: &[&str] = &[
        "total",
        "grand total",
        "previous balance",
        "new balance",
        "minimum payment",
        "credit limit",
        "ยอดรวม",
        "ยอดคงเหลือ",
        "วงเงิน",
    ];
    SKIP.iter()
        .any(|label| lower == *label || lower.starts_with(&format!("{label} ")))
}

fn looks_like_payment(desc: &str) -> bool {
    let lower = desc.to_lowercase();
    lower.starts_with("payment")
        || lower.starts_with("refund")
        || lower.starts_with("cashback")
        || lower.starts_with("ชำระ")
        || lower.starts_with("เงินคืน")
}

/// The issuer of a statement line filed before cards: its note's label (`KTC · stmt:`), else the
/// bank account it was filed on (ADR 0020 section 8).
pub(crate) fn legacy_issuer(note: Option<&str>, account_id: Option<&str>) -> Option<Issuer> {
    let by_label = note.and_then(|note| {
        Issuer::ALL
            .into_iter()
            .find(|issuer| note.starts_with(&format!("{} · stmt:", issuer.label())))
    });
    by_label.or_else(|| {
        let account = account_id?;
        Issuer::ALL
            .into_iter()
            .find(|issuer| issuer.legacy_bank_account() == Some(account))
    })
}

/// A credit line that is a bill payment: `payment` or `ชำระ` (ADR 0020 section 6). Other
/// credits (refunds, cashback, `CR`, brackets) are income on the card when nothing matches them.
pub(crate) fn is_payment_line(desc: &str) -> bool {
    let lower = desc.to_lowercase();
    lower.starts_with("payment") || lower.starts_with("ชำระ")
}

fn collapse_ws(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn parse_statement_date(raw: &str) -> Option<NaiveDate> {
    let parts: Vec<&str> = raw.split(['/', '-']).collect();
    if parts.len() != 3 {
        return None;
    }
    let day: u32 = parts[0].parse().ok()?;
    let month: u32 = parts[1].parse().ok()?;
    let year = crate::slip_parser::year_to_ce(parts[2].parse().ok()?, false);
    NaiveDate::from_ymd_opt(year, month, day)
}

fn baht_to_satang(raw: &str) -> Option<i64> {
    let mut whole = String::new();
    let mut frac = String::new();
    let mut saw_dot = false;
    for ch in raw.chars() {
        if ch.is_ascii_digit() {
            if saw_dot {
                if frac.len() < 2 {
                    frac.push(ch);
                }
            } else {
                whole.push(ch);
            }
        } else if ch == '.' && !saw_dot {
            saw_dot = true;
        }
    }
    if !saw_dot || frac.len() != 2 || whole.is_empty() {
        return None;
    }
    let baht: i64 = whole.parse().ok()?;
    let satang: i64 = frac.parse().ok()?;
    baht.checked_mul(100)?.checked_add(satang)
}

#[derive(Debug)]
enum PdfText {
    Ready(String),
    NeedsPassword,
    WrongPassword,
}

/// Decrypt when needed, then extract text. `password` is not retained.
fn extract_pdf_text(bytes: &[u8], password: Option<&str>) -> Result<PdfText, String> {
    if bytes.len() > MAX_PDF_BYTES {
        return Err("pdf is larger than 8 MB".to_string());
    }
    let password = password.map(str::trim).filter(|value| !value.is_empty());
    let doc = if let Some(password) = password {
        match Document::load_mem_with_options(bytes, LoadOptions::with_password(password)) {
            Ok(doc) => doc,
            Err(lopdf::Error::InvalidPassword) => return Ok(PdfText::WrongPassword),
            Err(error) => return Err(format!("could not read pdf: {error}")),
        }
    } else {
        match Document::load_mem(bytes) {
            Ok(doc) => doc,
            Err(lopdf::Error::InvalidPassword) => return Ok(PdfText::NeedsPassword),
            Err(error) => return Err(format!("could not read pdf: {error}")),
        }
    };

    if doc.is_encrypted() {
        return Ok(if password.is_some() {
            PdfText::WrongPassword
        } else {
            PdfText::NeedsPassword
        });
    }

    let mut page_numbers: Vec<u32> = doc.get_pages().keys().copied().collect();
    page_numbers.sort_unstable();
    if page_numbers.is_empty() {
        return Err("pdf has no pages".to_string());
    }
    let mut text = String::new();
    for page in page_numbers {
        match doc.extract_text(&[page]) {
            Ok(page_text) => {
                text.push_str(&page_text);
                text.push('\n');
            }
            Err(error) => return Err(format!("could not read pdf text: {error}")),
        }
    }
    Ok(PdfText::Ready(repair_thai_pua(&text)))
}

pub fn import_statement_pdf(
    conn: &Connection,
    pdf_bytes: &[u8],
    password: Option<&str>,
) -> Result<ImportStatementReport, String> {
    let text = match extract_pdf_text(pdf_bytes, password)? {
        PdfText::NeedsPassword => {
            return Ok(ImportStatementReport::flags(
                true,
                false,
                "This statement needs a password.",
            ));
        }
        PdfText::WrongPassword => {
            return Ok(ImportStatementReport::flags(
                false,
                true,
                "That password did not open the PDF.",
            ));
        }
        PdfText::Ready(text) => text,
    };
    import_statement_text(conn, &text)
}

pub fn import_statement_text(
    conn: &Connection,
    text: &str,
) -> Result<ImportStatementReport, String> {
    let text = repair_thai_pua(text);
    let Some(issuer) = detect_issuer(&text) else {
        return Ok(ImportStatementReport {
            issuer: None,
            imported: 0,
            duplicates: 0,
            matched: 0,
            skipped: 0,
            needs_password: false,
            wrong_password: false,
            message: Some("Unrecognized credit-card statement.".to_string()),
        });
    };

    let parsed = parse_for_issuer(issuer, &text);
    if parsed.is_empty() {
        return Ok(ImportStatementReport {
            issuer: Some(issuer.as_str().to_string()),
            imported: 0,
            duplicates: 0,
            matched: 0,
            skipped: 0,
            needs_password: false,
            wrong_password: false,
            message: Some("No statement lines found.".to_string()),
        });
    }

    let card = issuer.card_account_id();
    let tx = conn
        .unchecked_transaction()
        .map_err(|error| format!("begin statement import: {error}"))?;
    tx.execute(
        "UPDATE accounts SET enabled = 1 WHERE id = ?1",
        params![card],
    )
    .map_err(|error| format!("enable card wallet: {error}"))?;

    let now = Local::now().to_rfc3339();
    let mut occurrence: HashMap<(String, i64, String), i64> = HashMap::new();
    let mut keyed = Vec::with_capacity(parsed.len());
    for line in &parsed {
        let payee_norm = normalize_payee(&line.payee);
        let key = (
            line.local_date.clone(),
            line.amount_satang,
            payee_norm.clone(),
        );
        let seen = occurrence.entry(key).or_insert(0);
        *seen += 1;
        let fingerprint = line_fingerprint(issuer, line, *seen);
        keyed.push((line, payee_norm, fingerprint));
    }

    // Duplicates first (ADR 0020 section 6): a known fingerprint, or an exact record no statement
    // has claimed, writes nothing. Every other line is filed below.
    let mut duplicates = 0usize;
    let mut pending = Vec::new();
    for (index, (line, payee_norm, fingerprint)) in keyed.iter().enumerate() {
        if fingerprint_exists(&tx, fingerprint)? {
            duplicates += 1;
        } else if let Some((record, created_at)) = exact_match(&tx, card, line, payee_norm)? {
            claim(
                &tx,
                &format!("stmt:{fingerprint}"),
                &record,
                line.amount_satang,
            )?;
            if !line.credit {
                shrink_covering_spending(
                    &tx,
                    card,
                    &line.local_date,
                    line.amount_satang,
                    Some(&created_at),
                    fingerprint,
                    &now,
                )?;
            }
            duplicates += 1;
        } else {
            pending.push(index);
        }
    }

    // Payment lines are matched before the other credits, and credits before debits.
    pending.sort_by_key(|&index| {
        let line = keyed[index].0;
        match (line.credit, is_payment_line(&line.payee)) {
            (true, true) => 0,
            (true, false) => 1,
            (false, _) => 2,
        }
    });
    let mut imported = 0usize;
    let mut matched = 0usize;
    for index in pending {
        let (line, payee_norm, fingerprint) = &keyed[index];
        let filed = if line.credit {
            file_credit(&tx, issuer, line, payee_norm, fingerprint, &now)?
        } else {
            file_debit(&tx, issuer, line, payee_norm, fingerprint, &now)?
        };
        imported += usize::from(filed.written);
        matched += usize::from(filed.matched);
    }

    tx.commit()
        .map_err(|error| format!("commit statement import: {error}"))?;

    Ok(ImportStatementReport {
        issuer: Some(issuer.as_str().to_string()),
        imported,
        duplicates,
        matched,
        skipped: 0,
        needs_password: false,
        wrong_password: false,
        message: None,
    })
}

/// What filing one statement line did: a record was written, and/or the line claimed records or
/// check adjustments that already stood for it.
#[derive(Default)]
struct Filed {
    written: bool,
    matched: bool,
}

impl Filed {
    fn matched() -> Self {
        Self {
            written: false,
            matched: true,
        }
    }

    fn written() -> Self {
        Self {
            written: true,
            matched: false,
        }
    }
}

/// A credit line of amount `A` (ADR 0020 section 6): absorbed by a transfer into the card, else
/// spread over covering transfer check adjustments, else turned into an unreviewed card-bill
/// slip, else written. The rest of a spread line is claimed by a transfer or written.
fn file_credit(
    conn: &Connection,
    issuer: Issuer,
    line: &StatementLine,
    payee_norm: &str,
    fingerprint: &str,
    now: &str,
) -> Result<Filed, String> {
    let card = issuer.card_account_id();
    let claim_key = format!("stmt:{fingerprint}");
    if let Some(record) = absorbing_transfer(conn, card, line.amount_satang, &line.local_date)? {
        claim(conn, &claim_key, &record, line.amount_satang)?;
        return Ok(Filed::matched());
    }
    let taken = spread_over_transfer_adjustments(conn, card, &claim_key, line)?;
    if taken > 0 {
        let rest = line.amount_satang - taken;
        if rest == 0 {
            return Ok(Filed::matched());
        }
        if let Some(record) = absorbing_transfer(conn, card, rest, &line.local_date)? {
            claim(conn, &claim_key, &record, rest)?;
            return Ok(Filed::matched());
        }
        write_credit(conn, issuer, line, payee_norm, fingerprint, rest, now)?;
        return Ok(Filed {
            written: true,
            matched: true,
        });
    }
    if let Some(record) = slip_bill(conn, issuer, line)? {
        conn.execute(
            "UPDATE records SET kind = 'transfer', to_account_id = ?2, to_pocket_id = NULL, category_id = NULL
             WHERE id = ?1",
            params![record, card],
        )
        .map_err(|error| format!("turn slip into a bill payment: {error}"))?;
        conn.execute(
            "DELETE FROM record_legs WHERE record_id = ?1",
            params![record],
        )
        .map_err(|error| format!("clear a bill payment's parts: {error}"))?;
        claim(conn, &claim_key, &record, line.amount_satang)?;
        return Ok(Filed::matched());
    }
    write_credit(
        conn,
        issuer,
        line,
        payee_norm,
        fingerprint,
        line.amount_satang,
        now,
    )?;
    Ok(Filed::written())
}

/// A debit of amount `A`: absorbed by an unclaimed purchase, else written as spending on the
/// card. Either way it shrinks the spending check adjustments that cover it (section 5).
fn file_debit(
    conn: &Connection,
    issuer: Issuer,
    line: &StatementLine,
    payee_norm: &str,
    fingerprint: &str,
    now: &str,
) -> Result<Filed, String> {
    let card = issuer.card_account_id();
    let claim_key = format!("stmt:{fingerprint}");
    if let Some((record, created_at)) = absorbing_spending(conn, card, line)? {
        claim(conn, &claim_key, &record, line.amount_satang)?;
        shrink_covering_spending(
            conn,
            card,
            &line.local_date,
            line.amount_satang,
            Some(&created_at),
            fingerprint,
            now,
        )?;
        return Ok(Filed::matched());
    }
    let category_id = classify_local(conn, Some(&line.payee), None, None);
    let parse_status = if category_id.is_none() {
        "needs_review"
    } else {
        "ok"
    };
    let note = format!("{} · stmt:{fingerprint}", issuer.label());
    insert_line_record(
        conn,
        &LineRecord {
            kind: "spending",
            amount_satang: line.amount_satang,
            local_date: &line.local_date,
            account_id: Some(card),
            to_account_id: None,
            category_id: category_id.as_deref(),
            payee: &line.payee,
            payee_norm,
            note: &note,
            parse_status,
            counts_as_income: true,
        },
        now,
    )?;
    shrink_covering_spending(
        conn,
        card,
        &line.local_date,
        line.amount_satang,
        None,
        fingerprint,
        now,
    )?;
    Ok(Filed::written())
}

/// Writes a credit line's own record: a payment placeholder when it is a bill payment, else
/// income on the card that does not count as income (section 6).
fn write_credit(
    conn: &Connection,
    issuer: Issuer,
    line: &StatementLine,
    payee_norm: &str,
    fingerprint: &str,
    amount_satang: i64,
    now: &str,
) -> Result<(), String> {
    let card = issuer.card_account_id();
    let note = format!("{} · stmt:{fingerprint}", issuer.label());
    let record = if is_payment_line(&line.payee) {
        LineRecord {
            kind: "transfer",
            amount_satang,
            local_date: &line.local_date,
            account_id: None,
            to_account_id: Some(card),
            category_id: None,
            payee: &line.payee,
            payee_norm,
            note: &note,
            parse_status: "needs_review",
            counts_as_income: true,
        }
    } else {
        LineRecord {
            kind: "income",
            amount_satang,
            local_date: &line.local_date,
            account_id: Some(card),
            to_account_id: None,
            category_id: None,
            payee: &line.payee,
            payee_norm,
            note: &note,
            parse_status: "ok",
            counts_as_income: false,
        }
    };
    insert_line_record(conn, &record, now)
}

/// A row for a record the importer writes (`source = 'pdf_statement'`).
struct LineRecord<'a> {
    kind: &'a str,
    amount_satang: i64,
    local_date: &'a str,
    account_id: Option<&'a str>,
    to_account_id: Option<&'a str>,
    category_id: Option<&'a str>,
    payee: &'a str,
    payee_norm: &'a str,
    note: &'a str,
    parse_status: &'a str,
    counts_as_income: bool,
}

fn insert_line_record(conn: &Connection, record: &LineRecord, now: &str) -> Result<(), String> {
    let id = Uuid::new_v4().to_string();
    let reviewed = i64::from(record.parse_status == "ok");
    conn.execute(
        "INSERT INTO records (
            id, kind, amount_satang, currency, local_date, local_time,
            account_id, to_account_id, category_id, payee_raw, payee_normalized, note,
            source, parse_status, is_reviewed, counts_as_income, recurring_rule_id, created_at, updated_at
         ) VALUES (?1, ?2, ?3, 'THB', ?4, NULL, ?5, ?6, ?7, ?8, ?9, ?10, 'pdf_statement', ?11, ?12, ?13, NULL, ?14, ?14)",
        params![
            id,
            record.kind,
            record.amount_satang,
            record.local_date,
            record.account_id,
            record.to_account_id,
            record.category_id,
            record.payee,
            record.payee_norm,
            record.note,
            record.parse_status,
            reviewed,
            i64::from(record.counts_as_income),
            now
        ],
    )
    .map_err(|error| format!("insert statement line: {error}"))?;
    Ok(())
}

/// A record no statement has claimed (ADR 0020 section 6): no `stmt:` claim and no statement
/// fingerprint in its note. Queries use the alias `r` for `records`.
const UNCLAIMED: &str = "NOT EXISTS (SELECT 1 FROM record_claims c WHERE c.record_id = r.id AND c.claim_key LIKE 'stmt:%') AND instr(ifnull(r.note, ''), 'stmt:') = 0";

fn claim(
    conn: &Connection,
    claim_key: &str,
    record_id: &str,
    amount_satang: i64,
) -> Result<(), String> {
    conn.execute(
        "INSERT INTO record_claims (claim_key, record_id, amount_satang) VALUES (?1, ?2, ?3)",
        params![claim_key, record_id, amount_satang],
    )
    .map_err(|error| format!("claim statement line: {error}"))?;
    Ok(())
}

/// The `(id, created_at)` rows of a candidate query, oldest first.
fn candidates(
    conn: &Connection,
    sql: &str,
    params: impl rusqlite::Params,
) -> Result<Vec<(String, String)>, String> {
    let mut stmt = conn
        .prepare(sql)
        .map_err(|error| format!("prepare statement match: {error}"))?;
    let rows = stmt
        .query_map(params, |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| format!("query statement match: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())
}

/// The first candidate with no debt links (ADR 0013): a record with debts is never absorbed,
/// rewritten or deleted.
fn first_free(conn: &Connection, rows: Vec<(String, String)>) -> Option<(String, String)> {
    rows.into_iter()
        .find(|(id, _)| !crate::debts::has_debt_links(conn, id))
}

/// The oldest unclaimed record that equals the line: same date, amount and payee, on this card
/// and moving it the line's way (a debit takes spending or a buy paid from the card; a credit
/// takes income on the card or a transfer into it). It is not a check adjustment. A record with
/// debt links may be claimed, because a claim changes nothing on the record (ADR 0020 section 5).
fn exact_match(
    conn: &Connection,
    card: &str,
    line: &StatementLine,
    payee_norm: &str,
) -> Result<Option<(String, String)>, String> {
    let moves = if line.credit {
        "(r.kind = 'income' AND r.account_id = ?4) OR (r.kind = 'transfer' AND r.to_account_id = ?4)"
    } else {
        "(r.kind = 'spending' AND r.account_id = ?4) OR (r.kind = 'transfer' AND r.account_id = ?4 AND r.to_holding_id IS NOT NULL)"
    };
    let rows = candidates(
        conn,
        &format!(
            "SELECT r.id, r.created_at FROM records r
             WHERE r.local_date = ?1 AND r.amount_satang = ?2 AND r.payee_normalized = ?3
               AND r.adjusts_since IS NULL AND {UNCLAIMED} AND ({moves})
             ORDER BY r.created_at, r.id"
        ),
        params![line.local_date, line.amount_satang, payee_norm, card],
    )?;
    Ok(rows.into_iter().next())
}

/// The oldest unclaimed transfer into the card from a wallet, of the same amount within 5 days
/// either side (ADR 0020 section 6). Check adjustments are not candidates: they are spread by
/// their windows instead.
fn absorbing_transfer(
    conn: &Connection,
    card: &str,
    amount_satang: i64,
    local_date: &str,
) -> Result<Option<String>, String> {
    let rows = candidates(
        conn,
        &format!(
            "SELECT r.id, r.created_at FROM records r
             WHERE r.kind = 'transfer' AND r.to_account_id = ?1 AND r.account_id IS NOT NULL
               AND r.adjusts_since IS NULL AND r.source != 'pdf_statement'
               AND r.amount_satang = ?2
               AND r.local_date >= date(?3, '-5 days') AND r.local_date <= date(?3, '+5 days')
               AND {UNCLAIMED}
             ORDER BY r.created_at, r.id"
        ),
        params![card, amount_satang, local_date],
    )?;
    Ok(first_free(conn, rows).map(|(id, _)| id))
}

/// The oldest unclaimed purchase on the card of the debit's amount, dated 3 days before the
/// line through its day (ADR 0020 section 6). Its payee is not compared, and a purchase with debt
/// links may be claimed, as in `exact_match`.
fn absorbing_spending(
    conn: &Connection,
    card: &str,
    line: &StatementLine,
) -> Result<Option<(String, String)>, String> {
    let rows = candidates(
        conn,
        &format!(
            "SELECT r.id, r.created_at FROM records r
             WHERE r.account_id = ?1 AND r.kind = 'spending' AND r.amount_satang = ?2
               AND r.local_date >= date(?3, '-3 days') AND r.local_date <= ?3
               AND r.source != 'pdf_statement' AND r.adjusts_since IS NULL AND {UNCLAIMED}
             ORDER BY r.created_at, r.id"
        ),
        params![card, line.amount_satang, line.local_date],
    )?;
    Ok(rows.into_iter().next())
}

/// The oldest unreviewed card-bill slip of the same amount within 5 days, whose receiver names
/// this card (ADR 0020 section 7). Its rewrite into a bill payment is the caller's.
fn slip_bill(
    conn: &Connection,
    issuer: Issuer,
    line: &StatementLine,
) -> Result<Option<String>, String> {
    let card = crate::cards::card_for_issuer(issuer);
    let rows = candidates(
        conn,
        &format!(
            "SELECT r.id, ifnull(r.payee_raw, '') FROM records r
             WHERE r.kind = 'spending' AND r.source = 'slip_auto' AND r.is_reviewed = 0
               AND r.amount_satang = ?1
               AND r.local_date >= date(?2, '-5 days') AND r.local_date <= date(?2, '+5 days')
               AND {UNCLAIMED}
             ORDER BY r.created_at, r.id"
        ),
        params![line.amount_satang, line.local_date],
    )?;
    Ok(rows
        .into_iter()
        .find(|(id, payee)| {
            crate::cards::receiver_names_card(card, payee)
                && !crate::debts::has_debt_links(conn, id)
        })
        .map(|(id, _)| id))
}

/// Spreads a credit line over the transfer check adjustments into the card whose windows hold
/// its date, oldest first. Each part is a `stmt:` claim. An adjustment's room is its amount less
/// its `stmt:` claims, and its amount does not change. Returns what was taken.
fn spread_over_transfer_adjustments(
    conn: &Connection,
    card: &str,
    claim_key: &str,
    line: &StatementLine,
) -> Result<i64, String> {
    let mut stmt = conn
        .prepare(
            "SELECT r.id, r.amount_satang FROM records r
             WHERE r.kind = 'transfer' AND r.to_account_id = ?1 AND r.account_id IS NOT NULL
               AND r.adjusts_since IS NOT NULL
               AND r.adjusts_since < ?2 AND ?2 <= r.local_date
             ORDER BY r.created_at, r.id",
        )
        .map_err(|error| format!("prepare transfer adjustments: {error}"))?;
    let adjustments = stmt
        .query_map(params![card, line.local_date], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
        })
        .map_err(|error| format!("query transfer adjustments: {error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())?;

    let mut left = line.amount_satang;
    for (id, amount) in adjustments {
        if left == 0 {
            break;
        }
        if crate::debts::has_debt_links(conn, &id) {
            continue;
        }
        let room = amount - statement_claimed(conn, &id)?;
        if room <= 0 {
            continue;
        }
        let part = room.min(left);
        claim(conn, claim_key, &id, part)?;
        left -= part;
    }
    Ok(line.amount_satang - left)
}

/// The amount of a record's `stmt:` claims.
fn statement_claimed(conn: &Connection, record_id: &str) -> Result<i64, String> {
    conn.query_row(
        "SELECT COALESCE(SUM(amount_satang), 0) FROM record_claims
         WHERE record_id = ?1 AND claim_key LIKE 'stmt:%'",
        params![record_id],
        |row| row.get(0),
    )
    .map_err(|error| format!("read statement claims: {error}"))
}

/// Shrinks the spending check adjustments on the card whose windows hold the date, oldest first,
/// by up to `amount_satang` (ADR 0020 section 5). An adjustment that reaches 0 is deleted, which
/// takes its claim with it. With `record_created`, only adjustments created before that record
/// count: a purchase made before the check was already part of the difference.
fn shrink_covering_spending(
    conn: &Connection,
    card: &str,
    local_date: &str,
    amount_satang: i64,
    record_created: Option<&str>,
    fingerprint: &str,
    now: &str,
) -> Result<(), String> {
    let mut stmt = conn
        .prepare(
            "SELECT r.id, r.amount_satang, r.created_at FROM records r
             WHERE r.kind = 'spending' AND r.account_id = ?1 AND r.adjusts_since IS NOT NULL
               AND r.adjusts_since < ?2 AND ?2 <= r.local_date
             ORDER BY r.created_at, r.id",
        )
        .map_err(|error| format!("prepare spending adjustments: {error}"))?;
    let adjustments = stmt
        .query_map(params![card, local_date], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, i64>(1)?,
                row.get::<_, String>(2)?,
            ))
        })
        .map_err(|error| format!("query spending adjustments: {error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())?;

    let claim_key = format!("stmt:{fingerprint}");
    let mut left = amount_satang;
    for (id, room, created_at) in adjustments {
        if left == 0 {
            break;
        }
        if record_created.is_some_and(|record| created_at.as_str() >= record)
            || crate::debts::has_debt_links(conn, &id)
        {
            continue;
        }
        let part = room.min(left);
        if part == room {
            conn.execute("DELETE FROM records WHERE id = ?1", params![id])
                .map_err(|error| format!("delete spent check adjustment: {error}"))?;
        } else {
            conn.execute(
                "UPDATE records SET amount_satang = amount_satang - ?2, updated_at = ?3 WHERE id = ?1",
                params![id, part, now],
            )
            .map_err(|error| format!("shrink check adjustment: {error}"))?;
            claim(conn, &claim_key, &id, part)?;
        }
        left -= part;
    }
    Ok(())
}

fn line_fingerprint(issuer: Issuer, line: &StatementLine, nth: i64) -> String {
    let mut hasher = Sha256::new();
    hasher.update(issuer.as_str().as_bytes());
    hasher.update(b"|");
    hasher.update(line.local_date.as_bytes());
    hasher.update(b"|");
    hasher.update(line.amount_satang.to_string().as_bytes());
    hasher.update(b"|");
    hasher.update(normalize_payee(&line.payee).as_bytes());
    hasher.update(b"|");
    hasher.update(nth.to_string().as_bytes());
    hex::encode(hasher.finalize())[..16].to_string()
}

/// Whether a line was already filed: its fingerprint is in a record's note, or it is a claim.
fn fingerprint_exists(conn: &Connection, fingerprint: &str) -> Result<bool, String> {
    let needle = format!("stmt:{fingerprint}");
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM records WHERE instr(ifnull(note, ''), ?1) > 0)
             OR EXISTS(SELECT 1 FROM record_claims WHERE claim_key = ?1)",
        params![needle],
        |row| row.get(0),
    )
    .map_err(|error| format!("check statement fingerprint: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::init_db;
    use lopdf::{
        Document, EncryptionState, EncryptionVersion, Object, Permissions, Stream, dictionary,
    };

    fn temp_db() -> (Connection, std::path::PathBuf) {
        let path = std::env::temp_dir().join(format!("moojot-stmt-{}.sqlite3", Uuid::new_v4()));
        let conn = init_db(&path).expect("init db");
        (conn, path)
    }

    fn cleanup(path: &std::path::Path) {
        let _ = std::fs::remove_file(path);
        let _ = std::fs::remove_file(path.with_extension("sqlite3-wal"));
        let mut wal = path.to_path_buf();
        wal.set_extension("sqlite3-wal");
        let _ = std::fs::remove_file(wal);
        let mut shm = path.as_os_str().to_os_string();
        shm.push("-shm");
        let _ = std::fs::remove_file(shm);
    }

    #[test]
    fn repairs_upc_private_use_to_thai() {
        let pua: String = "กสิกร"
            .chars()
            .map(|ch| char::from_u32((ch as u32) - 0x0E01 + 0xF700).unwrap())
            .collect();
        assert_ne!(pua, "กสิกร");
        assert_eq!(repair_thai_pua(&pua), "กสิกร");

        let legacy: String = "ไทย"
            .chars()
            .map(|ch| char::from_u32((ch as u32) - 0x0E00 + 0xE000).unwrap())
            .collect();
        assert_eq!(repair_thai_pua(&legacy), "ไทย");
        assert_eq!(repair_thai_pua("7-ELEVEN"), "7-ELEVEN");
    }

    #[test]
    fn two_digit_be_year_in_a_statement_is_not_read_as_2069() {
        assert_eq!(
            parse_statement_date("15/10/69"),
            NaiveDate::from_ymd_opt(2026, 10, 15)
        );
        assert_eq!(
            parse_statement_date("15/10/26"),
            NaiveDate::from_ymd_opt(2026, 10, 15)
        );
        assert_eq!(
            parse_statement_date("02/11/2569"),
            NaiveDate::from_ymd_opt(2026, 11, 2)
        );
    }

    #[test]
    fn detects_each_issuer_from_its_header() {
        let samples = [
            ("KASIKORNBANK\nCREDIT CARD STATEMENT\n", Issuer::KBank),
            ("Siam Commercial Bank\nCardX STATEMENT\n", Issuer::Scb),
            ("Krungthai Card\nKTC CREDIT CARD\n", Issuer::Ktc),
            ("Bank of Ayudhya\nKRUNGSRI FIRST CHOICE\n", Issuer::Krungsri),
            ("Bangkok Bank\nCREDIT CARD STATEMENT\n", Issuer::Bbl),
            ("TMBThanachart\nttb CREDIT CARD\n", Issuer::Ttb),
            ("United Overseas Bank\nUOB CREDIT CARD\n", Issuer::Uob),
            ("AEON THAILAND\nCREDIT CARD STATEMENT\n", Issuer::Aeon),
        ];
        for (text, issuer) in samples {
            assert_eq!(detect_issuer(text), Some(issuer), "{text}");
        }
    }

    #[test]
    fn parses_each_issuer_fixture_without_real_statements() {
        let kbank = "\
KASIKORNBANK
CREDIT CARD STATEMENT
15/10/2026 7-ELEVEN BANGKOK 89.00
16/10/2026 GRABFOOD 250.50
20/10/2026 PAYMENT THANK YOU 300.00 CR
";
        let lines = parse_kbank(kbank);
        assert_eq!(lines.len(), 3);
        assert_eq!(lines[0].amount_satang, 8900);
        assert!(!lines[0].credit);
        assert_eq!(lines[1].amount_satang, 25050);
        assert!(lines[2].credit);
        assert_eq!(lines[2].local_date, "2026-10-20");

        let scb = "\
Siam Commercial Bank
CardX STATEMENT
15/10/2026 16/10/2026 NETFLIX 419.00
18/10/2026 18/10/2026 7-ELEVEN 45.00
";
        let scb_lines = parse_scb(scb);
        assert_eq!(scb_lines.len(), 2);
        assert_eq!(scb_lines[0].payee, "NETFLIX");
        assert_eq!(scb_lines[0].local_date, "2026-10-15");
        assert_eq!(scb_lines[0].amount_satang, 41900);

        let ktc = "\
Krungthai Card
KTC CREDIT CARD
15/10/26 SPOTIFY 129.00
";
        assert_eq!(parse_ktc(ktc)[0].local_date, "2026-10-15");
        assert_eq!(parse_ktc(ktc)[0].amount_satang, 12900);

        let krungsri = "\
Bank of Ayudhya
KRUNGSRI FIRST CHOICE
15/10/2026 BIG C 1,500.00
";
        assert_eq!(parse_krungsri(krungsri)[0].amount_satang, 150_000);

        let bbl = "\
Bangkok Bank
CREDIT CARD STATEMENT
15/10/2026 MAJOR CINEPLEX 280.00
";
        assert_eq!(parse_bbl(bbl)[0].payee, "MAJOR CINEPLEX");

        let ttb = "\
TMBThanachart
ttb CREDIT CARD
15/10/2026 PTT STATION 1,500.50
";
        assert_eq!(parse_ttb(ttb)[0].amount_satang, 150_050);

        let uob = "\
United Overseas Bank
UOB CREDIT CARD
15/10/2026 LAZADA 999.00
";
        assert_eq!(parse_uob(uob)[0].payee, "LAZADA");

        let aeon = "\
AEON THAILAND
CREDIT CARD STATEMENT
15/10/2026 SHOPEE 150.00
02/11/2569 ชำระเงิน (80.00)
";
        let aeon_lines = parse_aeon(aeon);
        assert_eq!(aeon_lines.len(), 2);
        assert_eq!(aeon_lines[0].payee, "SHOPEE");
        assert!(aeon_lines[1].credit);
        assert_eq!(aeon_lines[1].local_date, "2026-11-02");
        assert_eq!(aeon_lines[1].amount_satang, 8000);
    }

    #[test]
    fn import_categorizes_dedups_and_keeps_password_out_of_rows() {
        let (conn, path) = temp_db();
        let text = "\
KASIKORNBANK
CREDIT CARD STATEMENT
15/10/2026 7-ELEVEN BANGKOK 89.00
16/10/2026 UNKNOWN MERCHANT 12.00
20/10/2026 PAYMENT THANK YOU 300.00 CR
";
        let first = import_statement_text(&conn, text).unwrap();
        assert_eq!(first.issuer.as_deref(), Some("kbank"));
        assert_eq!(first.imported, 3);
        assert_eq!(first.duplicates, 0);
        assert!(first.message.is_none());

        let food: String = conn
            .query_row(
                "SELECT category_id FROM records WHERE payee_raw LIKE '7-ELEVEN%'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(food, "cat_food");

        let review: String = conn
            .query_row(
                "SELECT parse_status FROM records WHERE payee_raw = 'UNKNOWN MERCHANT'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(review, "needs_review");

        // A statement line's category is a rule match, even when reviewed; only a person's
        // choice may train the suggester.
        let confirmed: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM records WHERE category_confirmed != 0",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(confirmed, 0);

        let kind: String = conn
            .query_row(
                "SELECT kind FROM records WHERE payee_raw = 'PAYMENT THANK YOU'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(kind, "transfer");

        let source: String = conn
            .query_row("SELECT source FROM records LIMIT 1", [], |row| row.get(0))
            .unwrap();
        assert_eq!(source, "pdf_statement");

        let notes: String = conn
            .query_row(
                "SELECT group_concat(ifnull(note, ''), '\n') FROM records",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert!(!notes.to_lowercase().contains("password"));

        let second = import_statement_text(&conn, text).unwrap();
        assert_eq!(second.imported, 0);
        assert_eq!(second.duplicates, 3);

        conn.execute(
            "INSERT INTO records (
                id, kind, amount_satang, currency, local_date, local_time,
                account_id, category_id, payee_raw, payee_normalized, note,
                source, parse_status, is_reviewed, created_at, updated_at
             ) VALUES ('slip-1', 'spending', 4500, 'THB', '2026-10-21', NULL,
                'card_kbank', 'cat_food', '7-ELEVEN', '7-eleven', NULL,
                'slip_auto', 'ok', 1, '2026-10-21T00:00:00+07:00', '2026-10-21T00:00:00+07:00')",
            [],
        )
        .unwrap();
        let with_slip = "\
KASIKORNBANK
CREDIT CARD STATEMENT
21/10/2026 7-ELEVEN 45.00
21/10/2026 7-ELEVEN 45.00
";
        let third = import_statement_text(&conn, with_slip).unwrap();
        assert_eq!(third.duplicates, 1);
        assert_eq!(third.imported, 1);

        drop(conn);
        cleanup(&path);
    }

    fn pdf_with_lines(lines: &[&str]) -> Document {
        let mut doc = Document::with_version("1.5");
        doc.trailer.set(
            "ID",
            Object::Array(vec![
                Object::string_literal(b"0123456789abcdef".to_vec()),
                Object::string_literal(b"fedcba9876543210".to_vec()),
            ]),
        );
        let pages_id = doc.new_object_id();
        let font_id = doc.add_object(dictionary! {
            "Type" => "Font",
            "Subtype" => "Type1",
            "BaseFont" => "Helvetica",
        });
        let mut content = String::from("BT\n/F1 12 Tf\n50 780 Td\n");
        for (index, line) in lines.iter().enumerate() {
            if index > 0 {
                content.push_str("0 -16 Td\n");
            }
            let escaped = line
                .replace('\\', "\\\\")
                .replace('(', "\\(")
                .replace(')', "\\)");
            content.push_str(&format!("({escaped}) Tj\n"));
        }
        content.push_str("ET\n");
        let contents_id = doc.add_object(Stream::new(dictionary! {}, content.into_bytes()));
        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
            "Resources" => dictionary! {
                "Font" => dictionary! {
                    "F1" => font_id,
                },
            },
            "Contents" => contents_id,
        });
        doc.objects.insert(
            pages_id,
            Object::Dictionary(dictionary! {
                "Type" => "Pages",
                "Kids" => vec![Object::Reference(page_id)],
                "Count" => 1,
            }),
        );
        let catalog_id = doc.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => pages_id,
        });
        doc.trailer.set("Root", catalog_id);
        doc
    }

    fn save_pdf(doc: &mut Document) -> Vec<u8> {
        let mut bytes = Vec::new();
        doc.save_to(&mut bytes).unwrap();
        bytes
    }

    #[test]
    fn an_encrypted_pdf_asks_for_its_password_before_importing() {
        let mut doc = pdf_with_lines(&["KASIKORNBANK", "15/10/2026 7-ELEVEN 89.00"]);
        let state = EncryptionState::try_from(EncryptionVersion::V2 {
            document: &doc,
            owner_password: "owner-pass",
            user_password: "01012500",
            key_length: 128,
            permissions: Permissions::all(),
        })
        .unwrap();
        doc.encrypt(&state).unwrap();
        let bytes = save_pdf(&mut doc);
        let (conn, path) = temp_db();

        let locked = import_statement_pdf(&conn, &bytes, None).unwrap();
        assert!(locked.needs_password);
        assert!(!locked.wrong_password);
        assert_eq!(
            locked.message.as_deref(),
            Some("This statement needs a password.")
        );
        assert_eq!(locked.imported, 0);

        let wrong = import_statement_pdf(&conn, &bytes, Some("nope")).unwrap();
        assert!(!wrong.needs_password);
        assert!(wrong.wrong_password);
        assert_eq!(
            wrong.message.as_deref(),
            Some("That password did not open the PDF.")
        );
        assert_eq!(wrong.imported, 0);

        // Neither answer wrote a row.
        let rows: i64 = conn
            .query_row("SELECT COUNT(*) FROM records", [], |row| row.get(0))
            .unwrap();
        assert_eq!(rows, 0);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_plain_pdf_imports_and_a_broken_one_is_refused() {
        let (conn, path) = temp_db();
        let mut doc = pdf_with_lines(&[
            "KASIKORNBANK",
            "CREDIT CARD STATEMENT",
            "15/10/2026 7-ELEVEN 89.00",
        ]);
        let bytes = save_pdf(&mut doc);
        let report = import_statement_pdf(&conn, &bytes, None).unwrap();
        assert_eq!(report.imported, 1);
        assert_eq!(report.issuer.as_deref(), Some("kbank"));
        assert!(!report.needs_password && !report.wrong_password);
        assert!(report.message.is_none());

        // A blank password is no password: the same lines come back as duplicates.
        let blank = import_statement_pdf(&conn, &bytes, Some("   ")).unwrap();
        assert_eq!(blank.duplicates, 1);
        assert_eq!(blank.imported, 0);

        let too_big = vec![0u8; MAX_PDF_BYTES + 1];
        assert_eq!(
            import_statement_pdf(&conn, &too_big, None).unwrap_err(),
            "pdf is larger than 8 MB"
        );
        let broken = import_statement_pdf(&conn, b"this is not a pdf", None).unwrap_err();
        assert!(broken.starts_with("could not read pdf: "), "{broken}");

        // A well-formed PDF whose page tree is empty has nothing to read.
        let mut empty = Document::with_version("1.5");
        let pages_id = empty.new_object_id();
        empty.objects.insert(
            pages_id,
            Object::Dictionary(dictionary! {
                "Type" => "Pages",
                "Kids" => Vec::<Object>::new(),
                "Count" => 0,
            }),
        );
        let catalog_id = empty.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => pages_id,
        });
        empty.trailer.set("Root", catalog_id);
        let bytes = save_pdf(&mut empty);
        assert_eq!(
            import_statement_pdf(&conn, &bytes, None).unwrap_err(),
            "pdf has no pages"
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_statement_it_cannot_read_says_what_it_found() {
        let (conn, path) = temp_db();
        let none = import_statement_text(&conn, "Some random receipt\nTotal 45.00\n").unwrap();
        assert_eq!(none.issuer, None);
        assert_eq!(none.imported, 0);
        assert_eq!(
            none.message.as_deref(),
            Some("Unrecognized credit-card statement.")
        );

        let recognized =
            import_statement_text(&conn, "KASIKORNBANK\nCREDIT CARD STATEMENT\n").unwrap();
        assert_eq!(recognized.issuer.as_deref(), Some("kbank"));
        assert_eq!(recognized.imported, 0);
        assert_eq!(
            recognized.message.as_deref(),
            Some("No statement lines found.")
        );

        let rows: i64 = conn
            .query_row("SELECT COUNT(*) FROM records", [], |row| row.get(0))
            .unwrap();
        assert_eq!(rows, 0);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn summary_rows_zero_amounts_and_unreadable_dates_are_skipped() {
        let text = "\
KASIKORNBANK
CREDIT CARD STATEMENT
15/10/2026 TOTAL 1,000.00
15/10/2026 GRAND TOTAL 1,000.00
15/10/2026 PREVIOUS BALANCE 500.00
15/10/2026 NEW BALANCE 1,500.00
15/10/2026 MINIMUM PAYMENT 100.00
15/10/2026 CREDIT LIMIT 50,000.00
15/10/2026 ยอดรวม 1,000.00
15/10/2026 7-ELEVEN 0.00
40/13/2026 7-ELEVEN 45.00
15/10/2026 7-ELEVEN no amount
16/10/2026 REFUND FROM SHOP 25.00
";
        let lines = parse_kbank(text);
        assert_eq!(lines.len(), 1);
        assert_eq!(lines[0].payee, "REFUND FROM SHOP");
        assert!(lines[0].credit);
        assert_eq!(lines[0].amount_satang, 2500);
    }

    #[test]
    fn rows_without_a_date_and_rows_with_a_posting_date_stay_whole() {
        // No date at all: one row per non-empty line.
        assert_eq!(
            statement_rows("KASIKORNBANK\nCREDIT CARD STATEMENT"),
            ["KASIKORNBANK", "CREDIT CARD STATEMENT"]
        );

        // A posting date a few spaces after the transaction date is the same row.
        let rows = statement_rows(
            "KASIKORNBANK\n15/10/2026  16/10/2026 NETFLIX 419.00\n18/10/2026 SHOP 1.00",
        );
        assert_eq!(
            rows,
            [
                "KASIKORNBANK",
                "15/10/2026  16/10/2026 NETFLIX 419.00",
                "18/10/2026 SHOP 1.00"
            ]
        );

        // A gap too wide to be a date column starts a row of its own.
        assert_eq!(
            statement_rows("15/10/2026 SHOP 1.00        16/10/2026 SHOP 2.00").len(),
            2
        );
    }

    #[test]
    fn the_scb_statement_reads_and_names_itself() {
        assert_eq!(Issuer::Scb.as_str(), "scb");
        assert_eq!(Issuer::Scb.card_account_id(), "card_scb");
        assert_eq!(Issuer::Scb.label(), "SCB");

        let text = "Siam Commercial Bank\nCardX STATEMENT\n15/10/2026 16/10/2026 NETFLIX 419.00\n";
        assert_eq!(parse_for_issuer(Issuer::Scb, text).len(), 1);

        let (conn, path) = temp_db();
        let report = import_statement_text(&conn, text).unwrap();
        assert_eq!(report.issuer.as_deref(), Some("scb"));
        assert_eq!(report.imported, 1);
        let account: String = conn
            .query_row("SELECT account_id FROM records", [], |row| row.get(0))
            .unwrap();
        assert_eq!(account, "card_scb");
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn every_issuer_names_itself_and_reads_a_dated_line() {
        let cases = [
            (Issuer::KBank, "kbank", "card_kbank", "KBank"),
            (Issuer::Scb, "scb", "card_scb", "SCB"),
            (Issuer::Ktc, "ktc", "card_ktc", "KTC"),
            (Issuer::Krungsri, "krungsri", "card_krungsri", "Krungsri"),
            (Issuer::Bbl, "bbl", "card_bbl", "BBL"),
            (Issuer::Ttb, "ttb", "card_ttb", "ttb"),
            (Issuer::Uob, "uob", "card_uob", "UOB"),
            (Issuer::Aeon, "aeon", "card_aeon", "AEON"),
        ];
        for (issuer, id, account, label) in cases {
            assert_eq!(issuer.as_str(), id);
            assert_eq!(issuer.card_account_id(), account, "{id}");
            assert_eq!(issuer.label(), label);
            let lines = parse_for_issuer(issuer, "15/10/2026 7-ELEVEN 89.00\n");
            assert_eq!(lines.len(), 1, "{id}");
            assert_eq!(lines[0].payee, "7-ELEVEN");
            assert_eq!(lines[0].amount_satang, 8_900);
        }
    }

    #[test]
    fn a_password_on_a_file_that_is_not_a_pdf_reports_the_read_error() {
        let error = extract_pdf_text(b"not a pdf at all", Some("01012500")).unwrap_err();
        assert!(error.starts_with("could not read pdf: "), "{error}");
    }

    #[test]
    fn bualuang_and_thai_headers_detect_their_bank_and_a_plain_receipt_does_not() {
        assert_eq!(detect_issuer("Bualuang Credit Card\n"), Some(Issuer::Bbl));
        assert_eq!(detect_issuer("ธนาคารกรุงศรี\n"), Some(Issuer::Krungsri));
        assert_eq!(detect_issuer("Corner Shop\nReceipt\n"), None);
    }

    #[test]
    fn amounts_and_dates_are_read_only_from_the_closed_shape() {
        assert_eq!(baht_to_satang("1,234.56"), Some(123_456));
        assert_eq!(baht_to_satang("(80.00)"), Some(8_000));
        // A fraction that is not two digits, no fraction, or no whole baht.
        assert_eq!(baht_to_satang("1.2"), None);
        assert_eq!(baht_to_satang("1,234"), None);
        assert_eq!(baht_to_satang(".50"), None);
        assert_eq!(baht_to_satang("free"), None);
        assert_eq!(parse_statement_date("2026-10"), None);
        assert_eq!(parse_statement_date("15/10/abc"), None);
    }

    #[test]
    fn decrypts_a_synthetic_statement_and_rejects_a_bad_password() {
        let mut doc = pdf_with_lines(&[
            "KASIKORNBANK",
            "CREDIT CARD STATEMENT",
            "15/10/2026 7-ELEVEN 89.00",
        ]);
        let state = EncryptionState::try_from(EncryptionVersion::V2 {
            document: &doc,
            owner_password: "owner-pass",
            user_password: "01012500",
            key_length: 128,
            permissions: Permissions::all(),
        })
        .unwrap();
        doc.encrypt(&state).unwrap();
        let bytes = save_pdf(&mut doc);

        let locked = extract_pdf_text(&bytes, None).unwrap();
        assert!(matches!(locked, PdfText::NeedsPassword));

        let wrong = extract_pdf_text(&bytes, Some("nope")).unwrap();
        assert!(matches!(wrong, PdfText::WrongPassword));

        let opened = extract_pdf_text(&bytes, Some("01012500")).unwrap();
        match opened {
            PdfText::Ready(text) => {
                assert!(text.contains("7-ELEVEN"));
                assert!(text.contains("KASIKORNBANK"));
                assert!(!text.contains("01012500"));
            }
            other => panic!("expected decrypted text, got {other:?}"),
        }

        let (conn, path) = temp_db();
        let report = import_statement_pdf(&conn, &bytes, Some("01012500")).unwrap();
        assert_eq!(report.imported, 1);
        assert!(!report.needs_password);
        assert!(!report.wrong_password);
        let stored_note: String = conn
            .query_row("SELECT note FROM records", [], |row| row.get(0))
            .unwrap();
        assert!(!stored_note.contains("01012500"));
        drop(conn);
        cleanup(&path);
    }

    const KTC: &str = "Krungthai Card\nKTC CREDIT CARD\n";
    const AEON: &str = "AEON THAILAND\nCREDIT CARD STATEMENT\n";

    fn count(conn: &Connection, sql: &str) -> i64 {
        conn.query_row(sql, [], |row| row.get(0)).unwrap()
    }

    fn claims(conn: &Connection, record_id: &str) -> i64 {
        count(
            conn,
            &format!("SELECT COUNT(*) FROM record_claims WHERE record_id = '{record_id}'"),
        )
    }

    /// A record typed by hand, as the app stores one: `manual` and reviewed.
    fn typed(
        conn: &Connection,
        id: &str,
        kind: &str,
        amount: i64,
        local_date: &str,
        account: Option<&str>,
        to: Option<&str>,
        payee: &str,
        created_at: &str,
    ) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, account_id, to_account_id,
                                  payee_raw, payee_normalized, source, parse_status, is_reviewed,
                                  created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'manual', 'ok', 1, ?9, ?9)",
            params![
                id,
                kind,
                amount,
                local_date,
                account,
                to,
                payee,
                normalize_payee(payee),
                created_at
            ],
        )
        .expect("insert record");
    }

    /// A balance check's adjustment: the record that explains the window `(since, local_date]`.
    fn adjustment(
        conn: &Connection,
        id: &str,
        kind: &str,
        amount: i64,
        local_date: &str,
        since: &str,
        account: Option<&str>,
        to: Option<&str>,
        created_at: &str,
    ) {
        typed(
            conn,
            id,
            kind,
            amount,
            local_date,
            account,
            to,
            "Balance adjustment",
            created_at,
        );
        conn.execute(
            "UPDATE records SET adjusts_since = ?2 WHERE id = ?1",
            params![id, since],
        )
        .expect("mark adjustment window");
    }

    /// An unreviewed or reviewed slip record of a spending from `kbank`, as the slip import saves.
    fn slip(
        conn: &Connection,
        id: &str,
        amount: i64,
        local_date: &str,
        payee: &str,
        reviewed: i64,
    ) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, account_id, payee_raw,
                                  payee_normalized, source, parse_status, is_reviewed, created_at, updated_at)
             VALUES (?1, 'spending', ?2, ?3, 'kbank', ?4, ?5, 'slip_auto', 'ok', ?6,
                     '2026-10-18T10:00:00+07:00', '2026-10-18T10:00:00+07:00')",
            params![id, amount, local_date, payee, normalize_payee(payee), reviewed],
        )
        .expect("insert slip record");
    }

    fn anchor(conn: &Connection, account: &str, balance: i64, local_date: &str, set_at: &str) {
        conn.execute(
            "INSERT INTO balance_anchors (id, account_id, pocket_id, balance_satang, local_date, set_at)
             VALUES (?1, ?2, NULL, ?3, ?4, ?5)",
            params![Uuid::new_v4().to_string(), account, balance, local_date, set_at],
        )
        .expect("insert anchor");
    }

    fn debt_on(conn: &Connection, record_id: &str) {
        conn.execute(
            "INSERT INTO people (id, name, created_at) VALUES ('ann', 'Ann', '2026-10-01T10:00:00+07:00')",
            [],
        )
        .expect("insert person");
        conn.execute(
            "INSERT INTO debts (id, record_id, person_id, kind, amount_satang, created_at)
             VALUES ('debt', ?1, 'ann', 'lent', 1000, '2026-10-01T10:00:00+07:00')",
            params![record_id],
        )
        .expect("insert debt");
    }

    fn card_balance(conn: &Connection, card: &str) -> Option<i64> {
        crate::wallet::slot_balance(conn, card, None)
            .unwrap()
            .balance_satang
    }

    #[test]
    fn a_ktc_statement_files_its_lines_on_the_ktc_card_and_enables_it() {
        let (conn, path) = temp_db();
        assert_eq!(
            count(&conn, "SELECT enabled FROM accounts WHERE id = 'card_ktc'"),
            0
        );
        let report =
            import_statement_text(&conn, &format!("{KTC}15/10/26 SPOTIFY 129.00\n")).unwrap();
        assert_eq!(report.imported, 1);
        assert_eq!(
            count(&conn, "SELECT enabled FROM accounts WHERE id = 'card_ktc'"),
            1
        );
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM records WHERE account_id = 'card_ktc' AND kind = 'spending'"
            ),
            1
        );
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM records WHERE account_id = 'ktb'"
            ),
            0
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn an_aeon_statement_files_on_the_aeon_card() {
        let (conn, path) = temp_db();
        let report =
            import_statement_text(&conn, &format!("{AEON}15/10/2026 SHOPEE 150.00\n")).unwrap();
        assert_eq!(report.issuer.as_deref(), Some("aeon"));
        assert_eq!(report.imported, 1);
        assert_eq!(
            count(&conn, "SELECT enabled FROM accounts WHERE id = 'card_aeon'"),
            1
        );
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM records WHERE account_id = 'card_aeon' AND payee_raw = 'SHOPEE'"
            ),
            1
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_bank_record_with_the_same_date_amount_and_payee_is_not_a_duplicate() {
        let (conn, path) = temp_db();
        typed(
            &conn,
            "bank",
            "spending",
            8_900,
            "2026-10-15",
            Some("kbank"),
            None,
            "7-ELEVEN",
            "2026-10-15T10:00:00+07:00",
        );
        let report =
            import_statement_text(&conn, &format!("{KTC}15/10/26 7-ELEVEN 89.00\n")).unwrap();
        assert_eq!(report.imported, 1);
        assert_eq!(report.duplicates, 0);
        assert_eq!(report.matched, 0);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_payment_line_matching_a_transfer_into_the_card_is_claimed_by_it_and_not_written() {
        let (conn, path) = temp_db();
        typed(
            &conn,
            "transfer",
            "transfer",
            500_000,
            "2026-10-15",
            Some("kbank"),
            Some("card_ktc"),
            "KBANK TRANSFER",
            "2026-10-15T10:00:00+07:00",
        );
        let report = import_statement_text(
            &conn,
            &format!("{KTC}20/10/26 PAYMENT THANK YOU 5,000.00 CR\n"),
        )
        .unwrap();
        assert_eq!(report.imported, 0);
        assert_eq!(report.matched, 1);
        assert_eq!(claims(&conn, "transfer"), 1);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM records"), 1);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_credit_without_a_payment_prefix_still_matches_a_bill_payment() {
        let (conn, path) = temp_db();
        typed(
            &conn,
            "transfer",
            "transfer",
            500_000,
            "2026-10-20",
            Some("kbank"),
            Some("card_ktc"),
            "BANK TRANSFER",
            "2026-10-20T10:00:00+07:00",
        );
        let report =
            import_statement_text(&conn, &format!("{KTC}20/10/26 KTC ONLINE 5,000.00 CR\n"))
                .unwrap();
        assert_eq!(report.imported, 0);
        assert_eq!(report.matched, 1);
        assert_eq!(claims(&conn, "transfer"), 1);
        assert_eq!(
            count(&conn, "SELECT COUNT(*) FROM records WHERE kind = 'income'"),
            0
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_payment_line_turns_an_unreviewed_card_bill_slip_into_a_transfer() {
        let (conn, path) = temp_db();
        slip(&conn, "slip", 500_000, "2026-10-18", "KTC", 0);
        let report = import_statement_text(
            &conn,
            &format!("{KTC}20/10/26 PAYMENT THANK YOU 5,000.00 CR\n"),
        )
        .unwrap();
        assert_eq!(report.imported, 0);
        assert_eq!(report.matched, 1);
        let (kind, to, account, category): (String, Option<String>, Option<String>, Option<String>) = conn
            .query_row(
                "SELECT kind, to_account_id, account_id, category_id FROM records WHERE id = 'slip'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .unwrap();
        assert_eq!(kind, "transfer");
        assert_eq!(to.as_deref(), Some("card_ktc"));
        assert_eq!(account.as_deref(), Some("kbank"));
        assert_eq!(category, None);
        assert_eq!(claims(&conn, "slip"), 1);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_payment_line_drops_the_parts_of_a_bill_slip() {
        let (conn, path) = temp_db();
        slip(&conn, "slip", 500_000, "2026-10-18", "KTC", 0);
        conn.execute(
            "INSERT INTO record_legs (record_id, position, kind, category_id, label, amount_satang)
             VALUES ('slip', 0, 'category', 'cat_necessities', NULL, 40000)",
            [],
        )
        .expect("split the slip");
        let report = import_statement_text(
            &conn,
            &format!("{KTC}20/10/26 PAYMENT THANK YOU 5,000.00 CR\n"),
        )
        .unwrap();
        assert_eq!(report.matched, 1);
        assert_eq!(
            count(&conn, "SELECT COUNT(*) FROM record_legs WHERE record_id = 'slip'"),
            0
        );
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM records WHERE id = 'slip' AND kind = 'transfer'"
            ),
            1
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_payment_line_leaves_a_reviewed_slip_alone() {
        let (conn, path) = temp_db();
        slip(&conn, "slip", 500_000, "2026-10-18", "KTC", 1);
        let report = import_statement_text(
            &conn,
            &format!("{KTC}20/10/26 PAYMENT THANK YOU 5,000.00 CR\n"),
        )
        .unwrap();
        assert_eq!(report.imported, 1);
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM records WHERE id = 'slip' AND kind = 'spending'"
            ),
            1
        );
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM records WHERE account_id IS NULL AND to_account_id = 'card_ktc'"
            ),
            1
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_payment_line_leaves_a_slip_with_a_debt_alone() {
        let (conn, path) = temp_db();
        slip(&conn, "slip", 500_000, "2026-10-18", "KTC", 0);
        debt_on(&conn, "slip");
        let report = import_statement_text(
            &conn,
            &format!("{KTC}20/10/26 PAYMENT THANK YOU 5,000.00 CR\n"),
        )
        .unwrap();
        assert_eq!(report.imported, 1);
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM records WHERE id = 'slip' AND kind = 'spending'"
            ),
            1
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn an_unmatched_payment_line_is_a_placeholder_needing_review() {
        let (conn, path) = temp_db();
        let report = import_statement_text(
            &conn,
            &format!("{KTC}20/10/26 PAYMENT THANK YOU 5,000.00 CR\n"),
        )
        .unwrap();
        assert_eq!(report.imported, 1);
        let (kind, account, parse_status, reviewed, counts): (
            String,
            Option<String>,
            String,
            i64,
            i64,
        ) = conn
            .query_row(
                "SELECT kind, account_id, parse_status, is_reviewed, counts_as_income
                 FROM records WHERE source = 'pdf_statement'",
                [],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                    ))
                },
            )
            .unwrap();
        assert_eq!(kind, "transfer");
        assert_eq!(account, None);
        assert_eq!(parse_status, "needs_review");
        assert_eq!(reviewed, 0);
        assert_eq!(counts, 1);
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM records WHERE to_account_id = 'card_ktc' AND account_id IS NULL"
            ),
            1
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn an_unmatched_refund_line_is_income_that_does_not_count_as_income() {
        let (conn, path) = temp_db();
        let report =
            import_statement_text(&conn, &format!("{KTC}16/10/26 REFUND FROM SHOP 25.00\n"))
                .unwrap();
        assert_eq!(report.imported, 1);
        let (kind, account, category, counts): (String, String, Option<String>, i64) = conn
            .query_row(
                "SELECT kind, account_id, category_id, counts_as_income FROM records WHERE source = 'pdf_statement'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .unwrap();
        assert_eq!(kind, "income");
        assert_eq!(account, "card_ktc");
        assert_eq!(category, None);
        assert_eq!(counts, 0);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_hand_typed_card_purchase_absorbs_its_statement_line_and_is_claimed() {
        let (conn, path) = temp_db();
        typed(
            &conn,
            "grab",
            "spending",
            12_000,
            "2026-10-14",
            Some("card_ktc"),
            None,
            "GRAB",
            "2026-10-14T09:00:00+07:00",
        );
        let report =
            import_statement_text(&conn, &format!("{KTC}16/10/26 GRABFOOD 120.00\n")).unwrap();
        assert_eq!(report.imported, 0);
        assert_eq!(report.matched, 1);
        assert_eq!(claims(&conn, "grab"), 1);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM records"), 1);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_card_purchase_with_a_debt_claims_its_statement_line() {
        for line in ["14/10/26 DINNER 3,000.00", "16/10/26 GRABFOOD 3,000.00"] {
            let (conn, path) = temp_db();
            anchor(&conn, "card_ktc", 0, "2026-10-01", "2026-10-01T10:00:00+07:00");
            typed(
                &conn,
                "dinner",
                "spending",
                300_000,
                "2026-10-14",
                Some("card_ktc"),
                None,
                "DINNER",
                "2026-10-14T19:00:00+07:00",
            );
            debt_on(&conn, "dinner");
            let report = import_statement_text(&conn, &format!("{KTC}{line}\n")).unwrap();
            assert_eq!(report.imported, 0, "{line}: the claim writes nothing");
            assert_eq!(claims(&conn, "dinner"), 1, "{line}");
            assert_eq!(card_balance(&conn, "card_ktc"), Some(-300_000), "{line}: 3,000 owed once");
            assert_eq!(
                count(&conn, "SELECT COUNT(*) FROM debts WHERE record_id = 'dinner'"),
                1,
                "{line}: the debt is unchanged"
            );
            assert_eq!(count(&conn, "SELECT COUNT(*) FROM records"), 1, "{line}");
            drop(conn);
            cleanup(&path);
        }
    }

    #[test]
    fn a_payment_line_larger_than_a_transfer_adjustments_room_carries_the_rest_on() {
        let (conn, path) = temp_db();
        anchor(&conn, "card_ktc", 0, "2026-10-01", "2026-10-01T10:00:00+07:00");
        adjustment(
            &conn,
            "adj",
            "transfer",
            200_000,
            "2026-10-15",
            "2026-10-01",
            Some("kbank"),
            Some("card_ktc"),
            "2026-10-15T10:00:00+07:00",
        );
        let report = import_statement_text(
            &conn,
            &format!("{KTC}15/10/26 PAYMENT THANK YOU 5,000.00 CR\n"),
        )
        .unwrap();
        assert_eq!(report.imported, 1, "the 3,000 the adjustment cannot take is written");
        assert_eq!(
            count(
                &conn,
                "SELECT amount_satang FROM records WHERE account_id IS NULL AND to_account_id = 'card_ktc' AND source = 'pdf_statement'"
            ),
            300_000
        );
        assert_eq!(
            count(&conn, "SELECT SUM(amount_satang) FROM record_claims WHERE record_id = 'adj'"),
            200_000,
            "the adjustment takes only its room"
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_purchase_typed_before_the_check_does_not_shrink_it() {
        let (conn, path) = temp_db();
        anchor(&conn, "card_ktc", 0, "2026-10-01", "2026-10-01T10:00:00+07:00");
        typed(
            &conn,
            "cafe",
            "spending",
            100_000,
            "2026-10-05",
            Some("card_ktc"),
            None,
            "CAFE",
            "2026-10-05T09:00:00+07:00",
        );
        adjustment(
            &conn,
            "adj",
            "spending",
            100_000,
            "2026-10-15",
            "2026-10-01",
            Some("card_ktc"),
            None,
            "2026-10-15T10:00:00+07:00",
        );
        let report =
            import_statement_text(&conn, &format!("{KTC}06/10/26 SHOP 1,000.00\n")).unwrap();
        assert_eq!(report.imported, 0);
        assert_eq!(claims(&conn, "cafe"), 1, "the line is the purchase's");
        assert_eq!(
            count(&conn, "SELECT amount_satang FROM records WHERE id = 'adj'"),
            100_000,
            "the check already counted that purchase"
        );
        assert_eq!(claims(&conn, "adj"), 0);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_record_whose_note_holds_a_statement_fingerprint_is_not_free_to_claim() {
        let (conn, path) = temp_db();
        typed(
            &conn,
            "note_only",
            "spending",
            300_000,
            "2026-10-14",
            Some("card_ktc"),
            None,
            "DINNER",
            "2026-10-14T19:00:00+07:00",
        );
        conn.execute(
            "UPDATE records SET note = 'KTC · stmt:deadbeef' WHERE id = 'note_only'",
            [],
        )
        .unwrap();
        let report =
            import_statement_text(&conn, &format!("{KTC}14/10/26 DINNER 3,000.00\n")).unwrap();
        assert_eq!(report.imported, 1, "the line is written, not claimed");
        assert_eq!(report.duplicates, 0);
        assert_eq!(claims(&conn, "note_only"), 0);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn an_exact_duplicate_claims_its_record_so_the_next_days_line_is_written() {
        let (conn, path) = temp_db();
        typed(
            &conn,
            "typed",
            "spending",
            15_000,
            "2026-10-05",
            Some("card_ktc"),
            None,
            "STARBUCKS",
            "2026-10-05T09:00:00+07:00",
        );
        let report = import_statement_text(
            &conn,
            &format!("{KTC}05/10/26 STARBUCKS 150.00\n06/10/26 STARBUCKS 150.00\n"),
        )
        .unwrap();
        assert_eq!(report.duplicates, 1);
        assert_eq!(report.imported, 1);
        assert_eq!(claims(&conn, "typed"), 1);
        assert_eq!(
            count(
                &conn,
                "SELECT SUM(amount_satang) FROM records WHERE account_id = 'card_ktc' AND kind = 'spending'"
            ),
            30_000,
            "the card owes 300, not 150"
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_claimed_purchase_never_absorbs_a_line_from_a_second_statement() {
        let (conn, path) = temp_db();
        typed(
            &conn,
            "typed",
            "spending",
            15_000,
            "2026-10-05",
            Some("card_ktc"),
            None,
            "SHOP A",
            "2026-10-05T09:00:00+07:00",
        );
        let first =
            import_statement_text(&conn, &format!("{KTC}05/10/26 SHOP B 150.00\n")).unwrap();
        assert_eq!(first.imported, 0);
        assert_eq!(first.matched, 1);
        let second =
            import_statement_text(&conn, &format!("{KTC}06/10/26 SHOP C 150.00\n")).unwrap();
        assert_eq!(second.imported, 1);
        assert_eq!(second.matched, 0);
        assert_eq!(claims(&conn, "typed"), 1);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn deleting_a_claimed_record_releases_its_line_to_the_next_import() {
        let (conn, path) = temp_db();
        typed(
            &conn,
            "typed",
            "spending",
            15_000,
            "2026-10-05",
            Some("card_ktc"),
            None,
            "SHOP A",
            "2026-10-05T09:00:00+07:00",
        );
        let text = format!("{KTC}05/10/26 SHOP B 150.00\n");
        assert_eq!(import_statement_text(&conn, &text).unwrap().matched, 1);
        conn.execute("DELETE FROM records WHERE id = 'typed'", [])
            .unwrap();
        assert_eq!(claims(&conn, "typed"), 0);
        let again = import_statement_text(&conn, &text).unwrap();
        assert_eq!(again.imported, 1, "the person said that record was wrong");
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn two_equal_lines_and_one_typed_purchase_write_one_line() {
        let (conn, path) = temp_db();
        typed(
            &conn,
            "typed",
            "spending",
            15_000,
            "2026-10-05",
            Some("card_ktc"),
            None,
            "SHOP",
            "2026-10-05T09:00:00+07:00",
        );
        let report = import_statement_text(
            &conn,
            &format!("{KTC}05/10/26 SHOP 150.00\n05/10/26 SHOP 150.00\n"),
        )
        .unwrap();
        assert_eq!(report.duplicates, 1);
        assert_eq!(report.imported, 1);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn reimporting_a_statement_writes_nothing() {
        let (conn, path) = temp_db();
        let text = format!("{KTC}15/10/26 SPOTIFY 129.00\n20/10/26 PAYMENT THANK YOU 300.00 CR\n");
        let first = import_statement_text(&conn, &text).unwrap();
        assert_eq!(first.imported, 2);
        let second = import_statement_text(&conn, &text).unwrap();
        assert_eq!(second.imported, 0);
        assert_eq!(second.duplicates, 2);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM records"), 2);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_matched_window_is_five_days_for_payments_and_three_for_purchases() {
        let (conn, path) = temp_db();
        typed(
            &conn,
            "pay_in",
            "transfer",
            500_000,
            "2026-10-15",
            Some("kbank"),
            Some("card_ktc"),
            "BANK",
            "2026-10-15T10:00:00+07:00",
        );
        typed(
            &conn,
            "pay_out",
            "transfer",
            300_000,
            "2026-10-10",
            Some("kbank"),
            Some("card_ktc"),
            "BANK 2",
            "2026-10-10T10:00:00+07:00",
        );
        typed(
            &conn,
            "buy_before",
            "spending",
            12_000,
            "2026-10-13",
            Some("card_ktc"),
            None,
            "SHOP X",
            "2026-10-13T10:00:00+07:00",
        );
        typed(
            &conn,
            "buy_too_early",
            "spending",
            10_000,
            "2026-10-12",
            Some("card_ktc"),
            None,
            "SHOP Z",
            "2026-10-12T10:00:00+07:00",
        );
        typed(
            &conn,
            "buy_after",
            "spending",
            9_000,
            "2026-10-17",
            Some("card_ktc"),
            None,
            "SHOP V",
            "2026-10-17T10:00:00+07:00",
        );

        // Five days after the transfer: absorbed. Six days after: a placeholder.
        let five =
            import_statement_text(&conn, &format!("{KTC}20/10/26 PAYMENT 5,000.00 CR\n")).unwrap();
        assert_eq!((five.imported, five.matched), (0, 1));
        let six =
            import_statement_text(&conn, &format!("{KTC}16/10/26 PAYMENT 3,000.00 CR\n")).unwrap();
        assert_eq!((six.imported, six.matched), (1, 0));
        // Three days before the line: absorbed. Four days before, or a day after: written.
        let three =
            import_statement_text(&conn, &format!("{KTC}16/10/26 SHOP Y 120.00\n")).unwrap();
        assert_eq!((three.imported, three.matched), (0, 1));
        let four = import_statement_text(&conn, &format!("{KTC}16/10/26 SHOP W 100.00\n")).unwrap();
        assert_eq!((four.imported, four.matched), (1, 0));
        let after = import_statement_text(&conn, &format!("{KTC}16/10/26 SHOP U 90.00\n")).unwrap();
        assert_eq!((after.imported, after.matched), (1, 0));
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn statement_purchases_shrink_a_spending_check_adjustment_and_delete_it_at_zero() {
        let (conn, path) = temp_db();
        anchor(
            &conn,
            "card_ktc",
            0,
            "2026-10-01",
            "2026-10-01T10:00:00+07:00",
        );
        adjustment(
            &conn,
            "adj",
            "spending",
            100_000,
            "2026-10-15",
            "2026-10-01",
            Some("card_ktc"),
            None,
            "2026-10-15T10:00:00+07:00",
        );
        let report =
            import_statement_text(&conn, &format!("{KTC}14/10/26 SHOP 1,000.00\n")).unwrap();
        assert_eq!(report.imported, 1);
        assert_eq!(
            count(&conn, "SELECT COUNT(*) FROM records WHERE id = 'adj'"),
            0
        );
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM records WHERE account_id = 'card_ktc' AND kind = 'spending' AND amount_satang = 100000 AND source = 'pdf_statement'"
            ),
            1
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn two_same_day_adjustments_shrink_by_each_line_once_oldest_first() {
        let (conn, path) = temp_db();
        adjustment(
            &conn,
            "morning",
            "spending",
            300_000,
            "2026-10-15",
            "2026-10-01",
            Some("card_ktc"),
            None,
            "2026-10-15T09:00:00+07:00",
        );
        adjustment(
            &conn,
            "evening",
            "spending",
            50_000,
            "2026-10-15",
            "2026-10-01",
            Some("card_ktc"),
            None,
            "2026-10-15T18:00:00+07:00",
        );
        let report =
            import_statement_text(&conn, &format!("{KTC}14/10/26 SHOP 1,000.00\n")).unwrap();
        assert_eq!(report.imported, 1);
        assert_eq!(
            count(
                &conn,
                "SELECT amount_satang FROM records WHERE id = 'morning'"
            ),
            200_000
        );
        assert_eq!(
            count(
                &conn,
                "SELECT amount_satang FROM records WHERE id = 'evening'"
            ),
            50_000
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_line_larger_than_the_oldest_adjustment_carries_its_rest_to_the_next() {
        let (conn, path) = temp_db();
        adjustment(
            &conn,
            "morning",
            "spending",
            30_000,
            "2026-10-15",
            "2026-10-01",
            Some("card_ktc"),
            None,
            "2026-10-15T09:00:00+07:00",
        );
        adjustment(
            &conn,
            "evening",
            "spending",
            300_000,
            "2026-10-15",
            "2026-10-01",
            Some("card_ktc"),
            None,
            "2026-10-15T18:00:00+07:00",
        );
        let text = format!("{KTC}14/10/26 SHOP 1,000.00\n");
        assert_eq!(import_statement_text(&conn, &text).unwrap().imported, 1);
        assert_eq!(
            count(&conn, "SELECT COUNT(*) FROM records WHERE id = 'morning'"),
            0
        );
        assert_eq!(
            count(
                &conn,
                "SELECT amount_satang FROM records WHERE id = 'evening'"
            ),
            230_000
        );
        assert_eq!(
            count(
                &conn,
                "SELECT amount_satang FROM record_claims WHERE record_id = 'evening'"
            ),
            70_000
        );
        let again = import_statement_text(&conn, &text).unwrap();
        assert_eq!(again.imported, 0);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn deleting_a_written_line_and_reimporting_never_shrinks_an_adjustment_twice() {
        let (conn, path) = temp_db();
        adjustment(
            &conn,
            "adj",
            "spending",
            300_000,
            "2026-10-15",
            "2026-10-01",
            Some("card_ktc"),
            None,
            "2026-10-15T10:00:00+07:00",
        );
        let text = format!("{KTC}14/10/26 SHOP 1,000.00\n");
        assert_eq!(import_statement_text(&conn, &text).unwrap().imported, 1);
        assert_eq!(
            count(&conn, "SELECT amount_satang FROM records WHERE id = 'adj'"),
            200_000
        );
        conn.execute(
            "DELETE FROM records WHERE source = 'pdf_statement' AND kind = 'spending'",
            [],
        )
        .unwrap();
        let again = import_statement_text(&conn, &text).unwrap();
        assert_eq!(again.imported, 0);
        assert_eq!(again.duplicates, 1);
        assert_eq!(
            count(&conn, "SELECT amount_satang FROM records WHERE id = 'adj'"),
            200_000
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_line_absorbed_by_a_purchase_typed_after_the_check_shrinks_the_adjustment() {
        let (conn, path) = temp_db();
        adjustment(
            &conn,
            "adj",
            "spending",
            100_000,
            "2026-10-15",
            "2026-10-01",
            Some("card_ktc"),
            None,
            "2026-10-15T10:00:00+07:00",
        );
        typed(
            &conn,
            "typed",
            "spending",
            100_000,
            "2026-10-13",
            Some("card_ktc"),
            None,
            "SHOP",
            "2026-10-15T12:00:00+07:00",
        );
        let report =
            import_statement_text(&conn, &format!("{KTC}14/10/26 SHOP 1,000.00\n")).unwrap();
        assert_eq!(report.imported, 0);
        assert_eq!(report.matched, 1);
        assert_eq!(
            count(&conn, "SELECT COUNT(*) FROM records WHERE id = 'adj'"),
            0
        );
        assert_eq!(claims(&conn, "typed"), 1);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_line_exact_matched_by_a_purchase_typed_after_the_check_shrinks_the_adjustment() {
        let (conn, path) = temp_db();
        adjustment(
            &conn,
            "adj",
            "spending",
            100_000,
            "2026-10-15",
            "2026-10-01",
            Some("card_ktc"),
            None,
            "2026-10-15T10:00:00+07:00",
        );
        typed(
            &conn,
            "typed",
            "spending",
            100_000,
            "2026-10-14",
            Some("card_ktc"),
            None,
            "SHOP",
            "2026-10-15T12:00:00+07:00",
        );
        let report =
            import_statement_text(&conn, &format!("{KTC}14/10/26 SHOP 1,000.00\n")).unwrap();
        assert_eq!(report.duplicates, 1);
        assert_eq!(report.imported, 0);
        assert_eq!(
            count(&conn, "SELECT COUNT(*) FROM records WHERE id = 'adj'"),
            0
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_payment_line_is_spread_over_two_same_day_transfer_adjustments() {
        let (conn, path) = temp_db();
        adjustment(
            &conn,
            "first",
            "transfer",
            500_000,
            "2026-10-15",
            "2026-10-01",
            Some("kbank"),
            Some("card_ktc"),
            "2026-10-15T09:00:00+07:00",
        );
        adjustment(
            &conn,
            "second",
            "transfer",
            100_000,
            "2026-10-15",
            "2026-10-01",
            Some("kbank"),
            Some("card_ktc"),
            "2026-10-15T18:00:00+07:00",
        );
        let report = import_statement_text(
            &conn,
            &format!("{KTC}14/10/26 PAYMENT THANK YOU 6,000.00 CR\n"),
        )
        .unwrap();
        assert_eq!(report.imported, 0);
        assert_eq!(report.matched, 1);
        assert_eq!(claims(&conn, "first"), 1);
        assert_eq!(claims(&conn, "second"), 1);
        assert_eq!(
            count(
                &conn,
                "SELECT amount_satang FROM record_claims WHERE record_id = 'second'"
            ),
            100_000
        );
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM records WHERE account_id IS NULL AND to_account_id = 'card_ktc'"
            ),
            0,
            "no placeholder: the card is credited once"
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn shrinking_a_check_adjustment_leaves_the_card_balance_unchanged() {
        let (conn, path) = temp_db();
        anchor(
            &conn,
            "card_ktc",
            -100_000,
            "2026-10-15",
            "2026-10-15T11:00:00+07:00",
        );
        adjustment(
            &conn,
            "adj",
            "spending",
            100_000,
            "2026-10-15",
            "2026-10-01",
            Some("card_ktc"),
            None,
            "2026-10-15T10:00:00+07:00",
        );
        let before = card_balance(&conn, "card_ktc");
        assert_eq!(before, Some(-100_000));
        let report =
            import_statement_text(&conn, &format!("{KTC}14/10/26 SHOP 1,000.00\n")).unwrap();
        assert_eq!(report.imported, 1);
        assert_eq!(card_balance(&conn, "card_ktc"), before);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_payment_line_in_a_transfer_check_adjustments_window_is_absorbed() {
        let (conn, path) = temp_db();
        adjustment(
            &conn,
            "adj",
            "transfer",
            500_000,
            "2026-10-15",
            "2026-10-01",
            Some("kbank"),
            Some("card_ktc"),
            "2026-10-15T10:00:00+07:00",
        );
        let report =
            import_statement_text(&conn, &format!("{KTC}14/10/26 PAYMENT 5,000.00 CR\n")).unwrap();
        assert_eq!(report.imported, 0);
        assert_eq!(report.matched, 1);
        assert_eq!(claims(&conn, "adj"), 1);
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM records WHERE account_id IS NULL AND to_account_id = 'card_ktc'"
            ),
            0
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn one_transfer_check_adjustment_absorbs_a_bill_paid_in_two_lines_and_a_reimport_writes_nothing()
     {
        let (conn, path) = temp_db();
        adjustment(
            &conn,
            "adj",
            "transfer",
            1_000_000,
            "2026-10-15",
            "2026-10-01",
            Some("kbank"),
            Some("card_ktc"),
            "2026-10-15T10:00:00+07:00",
        );
        let text = format!("{KTC}12/10/26 PAYMENT 5,000.00 CR\n14/10/26 PAYMENT 5,000.00 CR\n");
        let first = import_statement_text(&conn, &text).unwrap();
        assert_eq!(first.imported, 0);
        assert_eq!(first.matched, 2);
        assert_eq!(claims(&conn, "adj"), 2);
        assert_eq!(
            count(
                &conn,
                "SELECT SUM(amount_satang) FROM record_claims WHERE record_id = 'adj'"
            ),
            1_000_000
        );
        let second = import_statement_text(&conn, &text).unwrap();
        assert_eq!(second.imported, 0);
        assert_eq!(second.duplicates, 2);
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_slip_then_its_payment_line_claims_the_slips_transfer_for_the_rest() {
        let (conn, path) = temp_db();
        adjustment(
            &conn,
            "adj",
            "transfer",
            500_000,
            "2026-10-15",
            "2026-10-01",
            Some("kbank"),
            Some("card_ktc"),
            "2026-10-15T10:00:00+07:00",
        );
        // The slip paid 5,000 of the adjustment (a `slip:` claim) and wrote its 1,000 rest.
        conn.execute(
            "INSERT INTO record_claims (claim_key, record_id, amount_satang) VALUES ('slip:s1', 'adj', 500000)",
            [],
        )
        .unwrap();
        typed(
            &conn,
            "slip_rest",
            "transfer",
            100_000,
            "2026-10-15",
            Some("kbank"),
            Some("card_ktc"),
            "KTC",
            "2026-10-15T10:30:00+07:00",
        );
        let report =
            import_statement_text(&conn, &format!("{KTC}14/10/26 PAYMENT 6,000.00 CR\n")).unwrap();
        assert_eq!(report.imported, 0);
        assert_eq!(report.matched, 1);
        assert_eq!(claims(&conn, "adj"), 2, "the slip's claim and the line's");
        assert_eq!(claims(&conn, "slip_rest"), 1);
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM records WHERE account_id IS NULL AND to_account_id = 'card_ktc'"
            ),
            0
        );
        drop(conn);
        cleanup(&path);
    }

    #[test]
    fn a_check_adjustment_with_a_debt_is_never_shrunk_or_deleted() {
        let (conn, path) = temp_db();
        anchor(
            &conn,
            "card_ktc",
            0,
            "2026-10-01",
            "2026-10-01T10:00:00+07:00",
        );
        adjustment(
            &conn,
            "adj",
            "spending",
            100_000,
            "2026-10-15",
            "2026-10-01",
            Some("card_ktc"),
            None,
            "2026-10-15T10:00:00+07:00",
        );
        debt_on(&conn, "adj");
        let report =
            import_statement_text(&conn, &format!("{KTC}14/10/26 SHOP 1,000.00\n")).unwrap();
        assert_eq!(report.imported, 1, "the line is still written");
        assert_eq!(
            count(&conn, "SELECT amount_satang FROM records WHERE id = 'adj'"),
            100_000
        );
        assert_eq!(claims(&conn, "adj"), 0);
        drop(conn);
        cleanup(&path);
    }

    /// One line per record a step can move, and the card's amount owed after it.
    fn proof_state(conn: &Connection) -> Vec<String> {
        let mut stmt = conn
            .prepare(
                "SELECT id, kind, account_id, to_account_id, amount_satang FROM records
                 WHERE source = 'pdf_statement' OR id IN ('typed-buy', 'adj', 'slip') ORDER BY id",
            )
            .unwrap();
        let mut lines: Vec<String> = stmt
            .query_map([], |r| {
                Ok(format!(
                    "  {:<12} {:<9} account={:<10} to={:<10} {:>9}",
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, Option<String>>(2)?.unwrap_or("-".into()),
                    r.get::<_, Option<String>>(3)?.unwrap_or("-".into()),
                    r.get::<_, i64>(4)?
                ))
            })
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        lines.push(format!(
            "  owedSatang = {}",
            crate::wallet::build_wallets(conn).unwrap().owed_satang
        ));
        lines
    }

    /// The Card PR 1 proof (credit-cards.md, "Proof"): a fixture of KTC lines on Krungthai and an
    /// AEON line on no account, opened with `init_db`, then a KTC statement imported twice with a
    /// typed purchase, a card-bill slip and a spending check adjustment in place.
    #[test]
    fn the_card_pr1_proof_replays_a_ktc_statement_twice() {
        let path = std::env::temp_dir().join(format!("moojot-proof-{}.sqlite3", Uuid::new_v4()));
        {
            // The fixture is a database the importer wrote before cards: no migration key yet.
            let conn = init_db(&path).expect("init fixture");
            for (id, amount, date, account, note) in [
                ("old-ktc", 120_000_i64, "2026-09-20", Some("ktb"), "KTC · stmt:f-old-ktc"),
                ("old-aeon", 80_000, "2026-09-22", None, "AEON · stmt:f-old-aeon"),
            ] {
                conn.execute(
                    "INSERT INTO records (id, kind, amount_satang, currency, local_date, account_id, note,
                                          source, parse_status, is_reviewed, created_at, updated_at)
                     VALUES (?1, 'spending', ?2, 'THB', ?3, ?4, ?5, 'pdf_statement', 'ok', 1,
                             '2026-09-22T10:00:00+07:00', '2026-09-22T10:00:00+07:00')",
                    params![id, amount, date, account, note],
                )
                .expect("old statement line");
            }
            anchor(&conn, "card_ktc", -1_300_000, "2026-10-15", "2026-10-15T10:00:00+07:00");
            adjustment(
                &conn,
                "adj",
                "spending",
                300_000,
                "2026-10-15",
                "2026-10-01",
                Some("card_ktc"),
                None,
                "2026-10-15T09:00:00+07:00",
            );
            // Typed after the check, dated in its window: it is the purchase the adjustment guessed at.
            typed(
                &conn,
                "typed-buy",
                "spending",
                15_000,
                "2026-10-12",
                Some("card_ktc"),
                None,
                "SHOP X",
                "2026-10-16T09:00:00+07:00",
            );
            slip(&conn, "slip", 500_000, "2026-10-18", "KTC", 0);
            conn.execute("DELETE FROM app_settings WHERE key = 'cards_migrated'", [])
                .expect("unset the migration key");
        }

        let conn = init_db(&path).expect("open the fixture with init_db");
        println!("step 0: init_db ran the migration on the fixture");
        for line in proof_state(&conn) {
            println!("{line}");
        }
        assert_eq!(
            count(&conn, "SELECT COUNT(*) FROM records WHERE id = 'old-ktc' AND account_id = 'card_ktc'"),
            1
        );
        assert_eq!(
            count(&conn, "SELECT COUNT(*) FROM records WHERE id = 'old-aeon' AND account_id = 'card_aeon'"),
            1
        );
        assert_eq!(crate::wallet::build_wallets(&conn).unwrap().owed_satang, 1_300_000);

        let text = format!(
            "{KTC}05/10/26 COFFEE 60.00\n12/10/26 SHOP X 150.00\n18/10/26 SPOTIFY 129.00\n\
             20/10/26 PAYMENT THANK YOU 5,000.00 CR\n"
        );
        let first = import_statement_text(&conn, &text).unwrap();
        println!(
            "step 1: first import: imported {} duplicates {} matched {}",
            first.imported, first.duplicates, first.matched
        );
        for line in proof_state(&conn) {
            println!("{line}");
        }
        // The typed purchase is an exact match, which counts as a duplicate (ADR 0020 section 6);
        // the card-bill slip absorbs the payment line, which counts as matched.
        assert_eq!((first.imported, first.duplicates, first.matched), (2, 1, 1));
        assert_eq!(claims(&conn, "typed-buy"), 1);
        assert_eq!(
            count(&conn, "SELECT COUNT(*) FROM records WHERE id = 'slip' AND kind = 'transfer' AND to_account_id = 'card_ktc'"),
            1
        );
        // 3,000 less the 150 typed purchase and the 60 written line, both dated in its window.
        assert_eq!(count(&conn, "SELECT amount_satang FROM records WHERE id = 'adj'"), 279_000);
        // 13,000 owed, plus the 129 spent after the check, less the 5,000 bill paid.
        assert_eq!(crate::wallet::build_wallets(&conn).unwrap().owed_satang, 812_900);

        let second = import_statement_text(&conn, &text).unwrap();
        println!(
            "step 2: second import: imported {} duplicates {} matched {}",
            second.imported, second.duplicates, second.matched
        );
        for line in proof_state(&conn) {
            println!("{line}");
        }
        assert_eq!((second.imported, second.duplicates, second.matched), (0, 4, 0));
        assert_eq!(count(&conn, "SELECT amount_satang FROM records WHERE id = 'adj'"), 279_000);
        assert_eq!(crate::wallet::build_wallets(&conn).unwrap().owed_satang, 812_900);
        drop(conn);
        cleanup(&path);
    }
}
