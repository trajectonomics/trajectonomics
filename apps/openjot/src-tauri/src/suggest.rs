//! On-device category suggestions from the person's own confirmed history.
//!
//! The categorizer (`categorizer.rs`) only fills a category when a rule matches. The model
//! here guesses for the records no rule matched, and the person confirms with a tap. It is a
//! multinomial Naive Bayes over character trigrams of the payee and note plus coarse amount,
//! time-of-day and account buckets. Everything happens in this module: no network, no model
//! file, same data in, same suggestion out.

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
/// Below this posterior probability the dots read as a weak guess, so we stay quiet.
const MIN_CONFIDENCE: f64 = 0.5;
/// Newest confirmed spending records used for training. Older history is dropped first.
const TRAIN_LIMIT: i64 = 2000;
/// Trigram length; Thai has no spaces, so character trigrams work for both scripts.
const GRAM: usize = 3;

/// The parts of a record the model looks at. Kept separate from the DB row so `train` and
/// `predict` stay pure and the tests can build examples by hand.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Features {
    pub payee_raw: Option<String>,
    pub note: Option<String>,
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

/// Tokenizes one record in a fixed order (payee, note, amount, time, account), dropping
/// duplicate tokens so a repeated feature is not counted twice for the same record.
pub fn features_of(features: &Features) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut seen = BTreeSet::new();
    push_text_tokens(&mut tokens, &mut seen, "p:", features.payee_raw.as_deref());
    push_text_tokens(&mut tokens, &mut seen, "n:", features.note.as_deref());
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
    let text = normalize(raw);
    if text.is_empty() {
        return;
    }
    for gram in trigrams(&text) {
        push_token(tokens, seen, format!("{prefix}{gram}"));
    }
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
/// model knows, or the winning class is not likely enough. Amount, time and account alone
/// never decide: at least one payee or note token must already be in the vocabulary.
pub fn predict(model: &Model, query: &Features) -> Option<Suggestion> {
    if model.examples < MIN_EXAMPLES || model.class_counts.len() < MIN_CATEGORIES {
        return None;
    }
    let tokens = features_of(query);
    let has_text_evidence = tokens.iter().any(|token| {
        (token.starts_with("p:") || token.starts_with("n:")) && model.vocabulary.contains(token)
    });
    if !has_text_evidence {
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
    let mut category = "";
    for (score, candidate) in &scores {
        if *score > best {
            best = *score;
            category = candidate;
        }
    }
    let confidence = 1.0 / sum;
    if confidence < MIN_CONFIDENCE {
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

/// The newest confirmed spending records, at most [`TRAIN_LIMIT`]. Archived and income
/// categories are excluded so the model can never learn a category it cannot suggest.
fn load_examples(conn: &Connection) -> Result<Vec<Example>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT r.payee_raw, r.note, r.amount_satang, r.local_time, r.account_id,
                    r.category_id
             FROM records r
             JOIN categories c ON c.id = r.category_id
             WHERE r.kind = 'spending' AND r.category_id IS NOT NULL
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
                    amount_satang: row.get(2)?,
                    local_time: row.get(3)?,
                    account_id: row.get(4)?,
                },
                category_id: row.get(5)?,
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
        "SELECT payee_raw, note, amount_satang, local_time, account_id
         FROM records
         WHERE id = ?1 AND kind = 'spending' AND category_id IS NULL",
        params![record_id],
        |row| {
            Ok(Features {
                payee_raw: row.get(0)?,
                note: row.get(1)?,
                amount_satang: row.get(2)?,
                local_time: row.get(3)?,
                account_id: row.get(4)?,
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
            amount_satang,
            local_time: Some("12:30".to_string()),
            account_id: Some("acc_kbank".to_string()),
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
                payee_raw TEXT, note TEXT,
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
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, local_time,
                                  account_id, category_id, payee_raw, note,
                                  created_at, updated_at)
             VALUES (?1, 'spending', 12000, ?2, '12:30', 'acc_kbank', ?3, ?4, NULL,
                     '2026-01-01T00:00:00+07:00', '2026-01-01T00:00:00+07:00')",
            params![id, local_date, category, payee],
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
}
