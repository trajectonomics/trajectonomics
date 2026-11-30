//! On-device category suggestions from the person's own confirmed history.
//!
//! The categorizer (`categorizer.rs`) only fills a category when a rule matches. The model
//! here guesses for the records no rule matched, and the person confirms with a tap. It is a
//! multinomial Naive Bayes over character trigrams of the payee and a manual note plus coarse
//! amount, time-of-day and account buckets. Everything happens in this module: no network, no
//! model file, same data in, same suggestion out.
//!
//! A guess needs text to carry it. The amount, time and account buckets only shape a posterior
//! that the payee already earned: they can never open the gate for an unrelated payee, and a
//! near-tie between two categories is not a guess at all.

use std::collections::{BTreeMap, BTreeSet};

use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

use crate::categorizer::normalize;

/// Laplace smoothing, so a token a category never saw still has a small probability.
const ALPHA: f64 = 1.0;
/// Fewer confirmed examples than this cannot support a guess.
const MIN_EXAMPLES: usize = 5;
/// A single category is not a prediction, only a rule.
const MIN_CATEGORIES: usize = 2;
/// At or below this posterior probability the dots read as a weak guess, so we stay quiet.
const MIN_CONFIDENCE: f64 = 0.5;
/// The winner must beat the runner-up by this much; anything closer is a coin flip.
const MIN_MARGIN: f64 = 0.2;
/// Newest confirmed spending records used for training. Older history is dropped first.
const TRAIN_LIMIT: i64 = 2000;
/// Trigram length; Thai has no spaces, so character trigrams work for both scripts.
const GRAM: usize = 3;

/// Words that say who a payee is rather than what was bought, so they carry no signal.
/// They are removed as whole words after normalizing. Thai titles that are written onto a name
/// with no space are stripped from the first word by [`strip_thai_prefix`].
const BOILERPLATE: &[&str] = &[
    "นาย", "นาง", "นางสาว", "น.ส.", "ด.ช.", "ด.ญ.", "คุณ", "บริษัท", "บจก.", "จำกัด", "มหาชน",
    "หจก.", "ห้างหุ้นส่วน", "ร้าน", "mr", "mrs", "ms", "miss", "dr", "co", "ltd", "limited",
    "company", "inc", "plc", "corp", "the",
];

/// Thai title prefixes, longest first so `นางสาว` is not read as `นาง`.
const THAI_PREFIXES: &[&str] = &["นางสาว", "นาย", "นาง", "น.ส."];

/// The parts of a record the model looks at. Kept separate from the DB row so `train` and
/// `predict` stay pure and the tests can build examples by hand.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Features {
    pub payee_raw: Option<String>,
    pub note: Option<String>,
    /// Where the record came from (`manual`, `slip_auto`, `recurring`, ...). Importer notes
    /// describe the import, so only a manual record's note becomes a feature.
    pub source: String,
    pub amount_satang: i64,
    pub local_time: Option<String>,
    pub account_id: Option<String>,
}

/// One confirmed record the model learns from.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Example {
    pub features: Features,
    pub category_id: String,
}

/// One guess and how sure the model is (the top class's posterior probability).
#[derive(Debug, Clone, PartialEq)]
pub struct Suggestion {
    pub category_id: String,
    pub confidence: f64,
}

/// A suggestion as the frontend receives it, in camelCase JSON.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordSuggestion {
    pub record_id: String,
    pub category_id: String,
    pub confidence: f64,
    /// 1, 2 or 3 filled dots, from the same confidence the screenshot shows.
    pub dots: u8,
}

/// Multinomial Naive Bayes state. Every map is ordered, so a prediction never depends on
/// hash iteration order.
#[derive(Debug, Clone)]
pub struct Model {
    class_counts: BTreeMap<String, usize>,
    token_counts: BTreeMap<String, BTreeMap<String, usize>>,
    total_tokens: BTreeMap<String, usize>,
    vocabulary: BTreeSet<String>,
    examples: usize,
}

/// Tokenizes one record in a fixed order (payee, manual note, amount, time, account), dropping
/// duplicate tokens so a repeated feature is not counted twice for the same record.
pub fn features_of(features: &Features) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut seen = BTreeSet::new();
    push_text_tokens(&mut tokens, &mut seen, "p:", features.payee_raw.as_deref());
    // Slips and statements write their own notes ("E-slip has no QR code (OCR fallback)").
    // Those describe the import, not the purchase, so only a manual note is evidence.
    if features.source == "manual" {
        push_text_tokens(&mut tokens, &mut seen, "n:", features.note.as_deref());
    }
    push_token(
        &mut tokens,
        &mut seen,
        amount_bucket(features.amount_satang),
    );
    if let Some(bucket) = features.local_time.as_deref().and_then(time_bucket) {
        push_token(&mut tokens, &mut seen, bucket);
    }
    if let Some(account) = features.account_id.as_deref().filter(|a| !a.is_empty()) {
        push_token(&mut tokens, &mut seen, format!("acc:{account}"));
    }
    tokens
}

/// Normalizes and trigram-tokenizes `raw` under `prefix`. A string shorter than three
/// characters becomes one token instead of vanishing.
fn push_text_tokens(
    tokens: &mut Vec<String>,
    seen: &mut BTreeSet<String>,
    prefix: &str,
    raw: Option<&str>,
) {
    let Some(raw) = raw else { return };
    let text = text_for_tokens(raw);
    if text.is_empty() {
        return;
    }
    for gram in trigrams(&text) {
        push_token(tokens, seen, format!("{prefix}{gram}"));
    }
}

/// Normalizes `raw` and removes what names the payee rather than the purchase. Words are
/// split on whitespace and `.`, `,`, `(` and `)`; the kept words are rejoined with single
/// spaces. A Thai title written onto the first word is stripped first (with no space:
/// `นายสมชาย`), when at least two characters remain.
fn text_for_tokens(raw: &str) -> String {
    let normalized = normalize(raw);
    let mut words = Vec::new();
    for (index, word) in normalized.split_whitespace().enumerate() {
        let word = if index == 0 {
            strip_thai_prefix(word)
        } else {
            word
        };
        for part in word.split([' ', '.', ',', '(', ')']) {
            if part.is_empty() || BOILERPLATE.contains(&part) {
                continue;
            }
            words.push(part);
        }
    }
    words.join(" ")
}

fn strip_thai_prefix(word: &str) -> &str {
    THAI_PREFIXES
        .iter()
        .filter_map(|prefix| word.strip_prefix(prefix))
        .find(|rest| rest.chars().count() >= 2)
        .unwrap_or(word)
}

fn push_token(tokens: &mut Vec<String>, seen: &mut BTreeSet<String>, token: String) {
    if seen.insert(token.clone()) {
        tokens.push(token);
    }
}

/// Character trigrams in order; short text stays whole.
fn trigrams(text: &str) -> Vec<String> {
    let chars: Vec<char> = text.chars().collect();
    if chars.len() < GRAM {
        return vec![text.to_string()];
    }
    chars
        .windows(GRAM)
        .map(|window| window.iter().collect())
        .collect()
}

/// `a:<floor(log2(baht))>`, so 1-2 baht, 2-4 baht, ... share a bucket without pinning the
/// exact price. Works for amounts under one baht too.
fn amount_bucket(amount_satang: i64) -> String {
    let baht = amount_satang.max(1) as f64 / 100.0;
    format!("a:{}", baht.log2().floor() as i64)
}

/// `t:<0..3>` for 00-06, 06-12, 12-18 and 18-24.
fn time_bucket(local_time: &str) -> Option<String> {
    let hour: u32 = local_time.split(':').next()?.parse().ok()?;
    Some(format!("t:{}", (hour / 6).min(3)))
}

/// Learns from confirmed examples. Deterministic: the same slice always yields the same model.
pub fn train(examples: &[Example]) -> Model {
    let mut model = Model {
        class_counts: BTreeMap::new(),
        token_counts: BTreeMap::new(),
        total_tokens: BTreeMap::new(),
        vocabulary: BTreeSet::new(),
        examples: 0,
    };
    for example in examples {
        *model
            .class_counts
            .entry(example.category_id.clone())
            .or_default() += 1;
        model.examples += 1;
        let tokens = features_of(&example.features);
        let counts = model
            .token_counts
            .entry(example.category_id.clone())
            .or_default();
        let total = model
            .total_tokens
            .entry(example.category_id.clone())
            .or_default();
        for token in tokens {
            *counts.entry(token.clone()).or_default() += 1;
            *total += 1;
            model.vocabulary.insert(token);
        }
    }
    model
}

/// Predicts one category, or `None` when the history is too thin, the text has nothing the
/// model knows, or the winning class is not likely enough.
///
/// The query's text tokens (`p:` and, for a manual record, `n:`) are the gate: the winning
/// class must have seen at least half of them. Amount, time and account still shape the
/// posterior, but they can never carry a guess on their own. The winner must also be clear of
/// the runner-up and above [`MIN_CONFIDENCE`], so a near-tie stays quiet.
pub fn predict(model: &Model, query: &Features) -> Option<Suggestion> {
    if model.examples < MIN_EXAMPLES || model.class_counts.len() < MIN_CATEGORIES {
        return None;
    }
    let tokens = features_of(query);
    let text_tokens: Vec<&String> = tokens
        .iter()
        .filter(|token| token.starts_with("p:") || token.starts_with("n:"))
        .collect();
    if text_tokens.is_empty() {
        return None;
    }

    let vocabulary = model.vocabulary.len() as f64;
    let mut scores: Vec<(f64, &str)> = Vec::with_capacity(model.class_counts.len());
    for (category, count) in &model.class_counts {
        let prior = *count as f64 / model.examples as f64;
        let total = model.total_tokens.get(category).copied().unwrap_or(0) as f64;
        let counts = model.token_counts.get(category);
        let mut score = prior.ln();
        for token in &tokens {
            if !model.vocabulary.contains(token) {
                continue;
            }
            let seen = counts
                .and_then(|counts| counts.get(token))
                .copied()
                .unwrap_or(0) as f64;
            score += ((seen + ALPHA) / (total + ALPHA * vocabulary)).ln();
        }
        scores.push((score, category.as_str()));
    }

    // Softmax in log space. `scores` is category-id ascending, and a strict comparison keeps
    // the first of equal scores, which is the tie-break this module promises.
    let max = scores
        .iter()
        .map(|(score, _)| *score)
        .fold(f64::NEG_INFINITY, f64::max);
    let sum: f64 = scores.iter().map(|(score, _)| (score - max).exp()).sum();
    let mut best = f64::NEG_INFINITY;
    let mut second = f64::NEG_INFINITY;
    let mut category = "";
    for (score, candidate) in &scores {
        if *score > best {
            second = best;
            best = *score;
            category = candidate;
        } else if *score > second {
            second = *score;
        }
    }
    let confidence = (best - max).exp() / sum;
    let runner_up = (second - max).exp() / sum;
    if confidence <= MIN_CONFIDENCE || confidence - runner_up < MIN_MARGIN {
        return None;
    }

    // Text must carry the guess: the winning class has itself seen at least half the query's
    // text tokens. A single familiar trigram in an unrelated payee is not enough.
    let counts = model.token_counts.get(category)?;
    let seen = text_tokens
        .iter()
        .filter(|token| counts.contains_key(**token))
        .count();
    if (seen as f64) / (text_tokens.len() as f64) < 0.5 {
        return None;
    }

    Some(Suggestion {
        category_id: category.to_string(),
        confidence,
    })
}

/// 3 dots for a near-certain guess, 2 for a fair one, 1 for a weak one.
fn dots_for(confidence: f64) -> u8 {
    if confidence >= 0.85 {
        3
    } else if confidence >= 0.7 {
        2
    } else {
        1
    }
}

/// Trains on the person's confirmed spending history and guesses for the requested records.
///
/// Only spending records that are still uncategorized and whose category is still active can
/// receive a suggestion; the result is in the order of `record_ids`.
pub fn suggest_for_records(
    conn: &Connection,
    record_ids: &[String],
) -> Result<Vec<RecordSuggestion>, String> {
    let examples = load_examples(conn)?;
    let model = train(&examples);

    let mut suggestions = Vec::new();
    for record_id in record_ids {
        let Some(features) = load_uncategorized_spending(conn, record_id)? else {
            continue;
        };
        let Some(suggestion) = predict(&model, &features) else {
            continue;
        };
        let category_is_active = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM categories
                               WHERE id = ?1 AND kind = 'spending' AND archived = 0)",
                params![suggestion.category_id],
                |row| row.get::<_, bool>(0),
            )
            .map_err(|e| format!("check suggested category: {e}"))?;
        if !category_is_active {
            continue;
        }
        suggestions.push(RecordSuggestion {
            record_id: record_id.clone(),
            category_id: suggestion.category_id,
            confidence: suggestion.confidence,
            dots: dots_for(suggestion.confidence),
        });
    }
    Ok(suggestions)
}

/// The newest confirmed (`is_reviewed = 1`) spending records, at most [`TRAIN_LIMIT`]. Archived
/// and income categories are excluded so the model can never learn a category it cannot
/// suggest.
fn load_examples(conn: &Connection) -> Result<Vec<Example>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT r.payee_raw, r.note, r.source, r.amount_satang, r.local_time, r.account_id,
                    r.category_id
             FROM records r
             JOIN categories c ON c.id = r.category_id
             WHERE r.kind = 'spending' AND r.category_id IS NOT NULL AND r.is_reviewed = 1
               AND c.kind = 'spending' AND c.archived = 0
             ORDER BY r.local_date DESC, COALESCE(r.local_time, '') DESC, r.id DESC
             LIMIT ?1",
        )
        .map_err(|e| format!("prepare training query: {e}"))?;
    let rows = stmt
        .query_map(params![TRAIN_LIMIT], |row| {
            Ok(Example {
                features: Features {
                    payee_raw: row.get(0)?,
                    note: row.get(1)?,
                    source: row.get(2)?,
                    amount_satang: row.get(3)?,
                    local_time: row.get(4)?,
                    account_id: row.get(5)?,
                },
                category_id: row.get(6)?,
            })
        })
        .map_err(|e| format!("query training rows: {e}"))?;
    rows.collect::<rusqlite::Result<_>>()
        .map_err(|e| format!("read training rows: {e}"))
}

fn load_uncategorized_spending(
    conn: &Connection,
    record_id: &str,
) -> Result<Option<Features>, String> {
    conn.query_row(
        "SELECT payee_raw, note, source, amount_satang, local_time, account_id
         FROM records
         WHERE id = ?1 AND kind = 'spending' AND category_id IS NULL",
        params![record_id],
        |row| {
            Ok(Features {
                payee_raw: row.get(0)?,
                note: row.get(1)?,
                source: row.get(2)?,
                amount_satang: row.get(3)?,
                local_time: row.get(4)?,
                account_id: row.get(5)?,
            })
        },
    )
    .optional()
    .map_err(|e| format!("read record for suggestion: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn record(payee: &str, amount_satang: i64) -> Features {
        Features {
            payee_raw: Some(payee.to_string()),
            note: None,
            source: "manual".to_string(),
            amount_satang,
            local_time: Some("12:30".to_string()),
            account_id: Some("acc_kbank".to_string()),
        }
    }

    fn slip_record(payee: &str, note: &str) -> Features {
        Features {
            payee_raw: Some(payee.to_string()),
            note: Some(note.to_string()),
            source: "slip_auto".to_string(),
            ..record(payee, 12000)
        }
    }

    fn example(payee: &str, category_id: &str) -> Example {
        Example {
            features: record(payee, 12000),
            category_id: category_id.to_string(),
        }
    }

    fn two_category_history() -> Vec<Example> {
        let mut examples = Vec::new();
        for _ in 0..5 {
            examples.push(example("Starbucks Siam", "cat_food"));
        }
        for _ in 0..5 {
            examples.push(example("BTS Skytrain", "cat_transport"));
        }
        examples
    }

    #[test]
    fn a_familiar_payee_predicts_its_category_with_three_dots() {
        let model = train(&two_category_history());
        let suggestion = predict(&model, &record("Starbucks Siam", 12000)).unwrap();
        assert_eq!(suggestion.category_id, "cat_food");
        assert_eq!(dots_for(suggestion.confidence), 3);
    }

    #[test]
    fn a_payee_never_seen_returns_none_even_when_the_amount_matches() {
        let model = train(&two_category_history());
        let query = record("Brand New Shop", 12000);
        assert!(predict(&model, &query).is_none());
    }

    #[test]
    fn fewer_than_five_examples_returns_none() {
        let examples = vec![
            example("Starbucks Siam", "cat_food"),
            example("Starbucks Siam", "cat_food"),
            example("BTS Skytrain", "cat_transport"),
            example("BTS Skytrain", "cat_transport"),
        ];
        let model = train(&examples);
        assert!(predict(&model, &record("Starbucks Siam", 12000)).is_none());
    }

    #[test]
    fn the_same_history_predicts_the_same_answer_twice() {
        let examples = two_category_history();
        let first = predict(&train(&examples), &record("BTS Skytrain", 12000));
        let second = predict(&train(&examples), &record("BTS Skytrain", 12000));
        assert_eq!(first, second);
        assert_eq!(first.unwrap().category_id, "cat_transport");
    }

    #[test]
    fn thai_payee_trigrams_generalize_to_a_new_suffix() {
        let mut examples = two_category_history();
        for _ in 0..5 {
            examples.push(example("ร้านข้าวมันไก่", "cat_food"));
        }
        let model = train(&examples);
        let suggestion = predict(&model, &record("ร้านข้าวมันไก่ป้า", 12000));
        assert_eq!(suggestion.unwrap().category_id, "cat_food");
    }

    fn test_db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE categories (
                id TEXT PRIMARY KEY, name_en TEXT NOT NULL, name_th TEXT NOT NULL,
                kind TEXT NOT NULL, icon TEXT NOT NULL, color TEXT NOT NULL,
                is_system INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0,
                archived INTEGER NOT NULL DEFAULT 0);
             CREATE TABLE records (
                id TEXT PRIMARY KEY, kind TEXT NOT NULL, amount_satang INTEGER NOT NULL,
                currency TEXT NOT NULL DEFAULT 'THB', local_date TEXT NOT NULL,
                local_time TEXT, account_id TEXT, category_id TEXT,
                payee_raw TEXT, note TEXT, source TEXT NOT NULL DEFAULT 'manual',
                is_reviewed INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL, updated_at TEXT NOT NULL);",
        )
        .unwrap();
        for (id, archived) in [("cat_food", 0), ("cat_transport", 0), ("cat_archived", 1)] {
            conn.execute(
                "INSERT INTO categories (id, name_en, name_th, kind, icon, color, archived)
                 VALUES (?1, ?1, ?1, 'spending', 'circle', '#000000', ?2)",
                params![id, archived],
            )
            .unwrap();
        }
        conn
    }

    fn insert_record(
        conn: &Connection,
        id: &str,
        category: Option<&str>,
        payee: &str,
        local_date: &str,
    ) {
        insert_record_full(conn, id, category, payee, local_date, None, "manual", true);
    }

    #[allow(clippy::too_many_arguments)]
    fn insert_record_full(
        conn: &Connection,
        id: &str,
        category: Option<&str>,
        payee: &str,
        local_date: &str,
        note: Option<&str>,
        source: &str,
        is_reviewed: bool,
    ) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, local_time,
                                  account_id, category_id, payee_raw, note, source,
                                  is_reviewed, created_at, updated_at)
             VALUES (?1, 'spending', 12000, ?2, '12:30', 'acc_kbank', ?3, ?4, ?5, ?6, ?7,
                     '2026-01-01T00:00:00+07:00', '2026-01-01T00:00:00+07:00')",
            params![id, local_date, category, payee, note, source, is_reviewed],
        )
        .unwrap();
    }

    #[test]
    fn a_categorized_record_is_never_suggested() {
        let conn = test_db();
        for n in 0..5 {
            insert_record(
                &conn,
                &format!("f{n}"),
                Some("cat_food"),
                "Cafe Amazon",
                "2026-01-01",
            );
            insert_record(
                &conn,
                &format!("t{n}"),
                Some("cat_transport"),
                "BTS Skytrain",
                "2026-01-02",
            );
        }
        insert_record(&conn, "r_new", None, "Cafe Amazon", "2026-02-01");
        insert_record(
            &conn,
            "r_done",
            Some("cat_food"),
            "Cafe Amazon",
            "2026-02-02",
        );

        let suggestions =
            suggest_for_records(&conn, &["r_new".to_string(), "r_done".to_string()]).unwrap();
        assert_eq!(suggestions.len(), 1);
        assert_eq!(suggestions[0].record_id, "r_new");
        assert_eq!(suggestions[0].category_id, "cat_food");
        assert_eq!(suggestions[0].dots, 3);
    }

    #[test]
    fn an_archived_category_is_never_suggested() {
        let conn = test_db();
        for n in 0..5 {
            insert_record(
                &conn,
                &format!("old{n}"),
                Some("cat_archived"),
                "Old Shop",
                "2026-01-01",
            );
            insert_record(
                &conn,
                &format!("f{n}"),
                Some("cat_food"),
                "Cafe Amazon",
                "2026-01-02",
            );
            insert_record(
                &conn,
                &format!("t{n}"),
                Some("cat_transport"),
                "BTS Skytrain",
                "2026-01-03",
            );
        }
        insert_record(&conn, "r_old", None, "Old Shop", "2026-02-01");

        let suggestions = suggest_for_records(&conn, &["r_old".to_string()]).unwrap();
        assert!(
            suggestions.iter().all(|s| s.category_id != "cat_archived"),
            "an archived category must stay out of suggestions: {suggestions:?}"
        );
    }

    #[test]
    fn importer_notes_are_never_text_evidence() {
        let note = "E-slip has no QR code (OCR fallback)";
        let mut examples = Vec::new();
        for _ in 0..8 {
            examples.push(Example {
                features: slip_record("Unknown Shop", note),
                category_id: "cat_food".to_string(),
            });
        }
        for _ in 0..3 {
            examples.push(example("BTS Skytrain", "cat_transport"));
        }
        let model = train(&examples);
        // The same importer note sits on the query. A slip's note is not part of the purchase,
        // and the payee is unknown, so there is nothing to guess from.
        assert!(predict(&model, &slip_record("zzzz qqqq", note)).is_none());
    }

    #[test]
    fn thai_titles_are_stripped_so_another_person_is_not_a_match() {
        let mut examples = Vec::new();
        for _ in 0..8 {
            examples.push(example("นาย สมชาย ใจดี", "cat_food"));
        }
        for _ in 0..3 {
            examples.push(example("BTS Skytrain", "cat_transport"));
        }
        let model = train(&examples);
        assert!(predict(&model, &record("นาย วิชัย รุ่งเรือง", 12000)).is_none());
        // The title written onto the name is the same payee once stripped.
        let suggestion = predict(&model, &record("นายสมชาย ใจดี", 12000)).unwrap();
        assert_eq!(suggestion.category_id, "cat_food");
    }

    #[test]
    fn a_familiar_trigram_in_an_unrelated_payee_is_not_enough() {
        let mut examples = Vec::new();
        for _ in 0..5 {
            examples.push(example("Starbucks Siam", "cat_food"));
        }
        for _ in 0..3 {
            examples.push(example("BTS Skytrain", "cat_transport"));
        }
        let model = train(&examples);
        // "training" shares trigrams with "Skytrain", but most of the payee is unknown.
        assert!(predict(&model, &record("Mr Somchai Training", 12000)).is_none());
        // The gate must not kill a real match.
        let suggestion = predict(&model, &record("BTS Skytrain", 12000)).unwrap();
        assert_eq!(suggestion.category_id, "cat_transport");
    }

    #[test]
    fn an_exact_tie_between_two_categories_is_not_a_guess() {
        let mut examples = Vec::new();
        for _ in 0..5 {
            examples.push(example("Corner Cafe", "cat_food"));
        }
        for _ in 0..5 {
            examples.push(example("Corner Cafe", "cat_transport"));
        }
        let model = train(&examples);
        assert!(predict(&model, &record("Corner Cafe", 12000)).is_none());
    }

    #[test]
    fn a_short_payee_the_model_knows_still_predicts() {
        let mut examples = Vec::new();
        for _ in 0..5 {
            examples.push(example("BTS Skytrain", "cat_transport"));
        }
        for _ in 0..5 {
            examples.push(example("Starbucks Siam", "cat_food"));
        }
        let model = train(&examples);
        // One token, and the winning class has seen all of it (1/1 coverage).
        let suggestion = predict(&model, &record("bts", 12000)).unwrap();
        assert_eq!(suggestion.category_id, "cat_transport");
    }

    #[test]
    fn an_unreviewed_categorized_record_is_not_training_data() {
        let conn = test_db();
        for n in 0..5 {
            insert_record(
                &conn,
                &format!("f{n}"),
                Some("cat_food"),
                "Cafe Amazon",
                "2026-01-01",
            );
            insert_record(
                &conn,
                &format!("t{n}"),
                Some("cat_transport"),
                "BTS Skytrain",
                "2026-01-02",
            );
        }
        // A slip the person has not confirmed yet is not history the model may learn from.
        insert_record_full(
            &conn,
            "r_unreviewed",
            Some("cat_food"),
            "Unique Payee",
            "2026-01-03",
            None,
            "slip_auto",
            false,
        );
        insert_record(&conn, "r_new", None, "Unique Payee", "2026-02-01");

        let suggestions = suggest_for_records(&conn, &["r_new".to_string()]).unwrap();
        assert!(
            suggestions.is_empty(),
            "an unreviewed record must not teach a guess: {suggestions:?}"
        );
    }
}
