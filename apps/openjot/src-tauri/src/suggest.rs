//! On-device category suggestions from the person's own confirmed history.
//!
//! The categorizer (`categorizer.rs`) only fills a category when a rule matches. The model
//! here guesses for the records no rule matched, and the person confirms with a tap. It is a
//! multinomial Naive Bayes over character trigrams of the payee and a manual note plus coarse
//! amount, time-of-day and account buckets. Everything happens in this module: no network, no
//! model file, same data in, same suggestion out.
//!
//! Suggestions come in three tiers, tried strongest first, and a record shows at most one:
//!
//! 1. **Rule**: the categorizer's own local match (user rules, then the built-in dictionary,
//!    then its safe OCR subset). It is certain, so it reads as three filled dots. It also
//!    covers a record written before a dictionary word existed.
//! 2. **Brand**: the Naive Bayes guess, which needs a brand word to carry it. The gate looks
//!    at one example of the winning class, not at how much of the class matches: a Latin brand
//!    must be one the class has seen, and a Thai brand must share most of its character
//!    trigrams with one Thai example of the class.
//! 3. **Pattern**: the same model scored on the amount, time-of-day and account buckets alone.
//!    The last tier always answers: with at least two active classes in the confirmed history it
//!    takes the top-ranked one, and before that history exists it falls back to the category the
//!    person uses most (or food). It always reads as one hollow dot, so it can never pass for a
//!    brand-tier guess.
//!
//! Nothing here is applied automatically; every tier only feeds the dot the person confirms, and
//! each confirmation becomes an example the model trains on next time.

use std::collections::{BTreeMap, BTreeSet};

use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

use crate::categorizer::{classify_local, normalize};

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
/// How much of a Thai brand must overlap one confirmed example of the winning class.
const THAI_CONTAINMENT: f64 = 0.7;
/// One shared trigram is not evidence: a one-trigram brand would match everything.
const THAI_MIN_SHARED: usize = 2;

/// Words that say who a payee is rather than what was bought, so they carry no signal.
/// They are removed as whole words after normalizing. Thai titles that are written onto a name
/// with no space are stripped from the first word by [`strip_thai_prefix`].
const BOILERPLATE: &[&str] = &[
    "นาย", "นาง", "นางสาว", "น.ส.", "ด.ช.", "ด.ญ.", "คุณ", "บริษัท", "บจก.", "จำกัด", "มหาชน",
    "หจก.", "ห้างหุ้นส่วน", "ร้าน", "mr", "mrs", "ms", "miss", "dr", "co", "ltd", "limited",
    "company", "inc", "plc", "corp", "the",
];

/// Words that say how the money moved, never which brand it went to. They are skipped when
/// looking for the brand word, so `PROMPTPAY x1234` has no brand at all.
const GENERIC: &[&str] = &[
    "promptpay",
    "transfer",
    "payment",
    "pay",
    "bill",
    "qr",
    "to",
    "from",
    "x#",
    "#",
    "k+",
    "kplus",
    "thb",
    "บาท",
    "โอน",
    "โอนเงิน",
    "ชำระ",
    "จ่าย",
];

/// Thai titles that are written with a trailing dot. They must go before `.` splits a word,
/// or `น.ส.` becomes the fragments `น`, `ส`. Longest first, so `น.ส.` wins over `น.ส`.
const SPACED_TITLES: &[&str] = &["น.ส.", "ด.ช.", "ด.ญ.", "น.ส"];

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

/// One guess and how sure the model is (the top class's posterior probability, or 0.0 for the
/// cold-start fallback).
#[derive(Debug, Clone, PartialEq)]
pub struct Suggestion {
    pub category_id: String,
    pub confidence: f64,
}

/// Which tier produced a suggestion.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SuggestionBasis {
    Rule,
    Brand,
    Pattern,
}

/// A suggestion as the frontend receives it, in camelCase JSON.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordSuggestion {
    pub record_id: String,
    pub category_id: String,
    pub confidence: f64,
    /// 1, 2 or 3 filled dots, from the same confidence the screenshot shows. A pattern hint
    /// always draws one hollow dot instead.
    pub dots: u8,
    pub basis: SuggestionBasis,
}

/// Multinomial Naive Bayes state. Every map is ordered, so a prediction never depends on
/// hash iteration order.
#[derive(Debug, Clone)]
pub struct Model {
    class_counts: BTreeMap<String, usize>,
    token_counts: BTreeMap<String, BTreeMap<String, usize>>,
    total_tokens: BTreeMap<String, usize>,
    vocabulary: BTreeSet<String>,
    /// Brand words each class has seen, for the Latin brand gate.
    class_brands: BTreeMap<String, BTreeSet<String>>,
    /// Trigram sets of each Thai-brand example, per class. A new Thai suffix cannot match a
    /// brand word exactly, so the gate compares character trigrams instead.
    class_thai_trigrams: BTreeMap<String, Vec<BTreeSet<String>>>,
    examples: usize,
}

/// Tokenizes one record: the cleaned payee (or a manual note when there is no payee), each of
/// its words, then the context tokens. Duplicate tokens are dropped so a repeated feature is
/// not counted twice for the same record.
pub fn features_of(features: &Features) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut seen = BTreeSet::new();
    if let Some(text) = gate_text(features) {
        for word in text.split_whitespace() {
            push_token(&mut tokens, &mut seen, format!("w:{word}"));
        }
        for gram in trigrams(&text) {
            push_token(&mut tokens, &mut seen, format!("s:{gram}"));
        }
    }
    for token in context_tokens(features) {
        push_token(&mut tokens, &mut seen, token);
    }
    tokens
}

/// The coarse context a record carries: amount, time of day and account. [`features_of`] and
/// [`predict_pattern`] both read these, so the two can never drift apart.
fn context_tokens(features: &Features) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut seen = BTreeSet::new();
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

/// The text the gate and the model read for one record: the payee when it survives cleaning,
/// else a manual note. The two are never mixed, so a long note cannot block or carry a guess
/// that the payee earned. Importer notes describe the import, not the purchase.
fn gate_text(features: &Features) -> Option<String> {
    if let Some(payee) = features.payee_raw.as_deref() {
        let cleaned = clean_text(payee);
        if !cleaned.is_empty() {
            return Some(cleaned);
        }
    }
    if features.source == "manual"
        && let Some(note) = features.note.as_deref()
    {
        let cleaned = clean_text(note);
        if !cleaned.is_empty() {
            return Some(cleaned);
        }
    }
    None
}

/// Cleans one payee or note into the words a brand can be read from.
///
/// Title words are removed before `.` can split them, `-` survives between letters/digits
/// (`7-eleven`), boilerplate words are dropped, an attached Thai title is stripped from the
/// first kept word, and every digit run becomes `#` so a reference number never looks like a
/// brand. The same function cleans training examples and the query.
fn clean_text(raw: &str) -> String {
    let normalized = normalize(raw);
    let titles_removed = strip_titles_at_word_starts(&normalized);
    let mut words = Vec::new();
    for token in titles_removed.split_whitespace() {
        if token.is_empty() {
            continue;
        }
        for part in split_words(token) {
            if part.is_empty() || BOILERPLATE.contains(&part.as_str()) {
                continue;
            }
            words.push(part);
        }
    }
    if let Some(first) = words.first_mut() {
        *first = strip_thai_prefix(first).to_string();
    }
    words.retain(|word| !word.is_empty());
    digit_runs_to_hash(&words.join(" "))
}

/// Removes the dotted Thai titles at every word start: the start of the text, after whitespace,
/// and after punctuation. They must go before `.` splits a word, or `น.ส.` becomes the fragments
/// `น`, `ส`. Longest first, so `น.ส.` wins over `น.ส`.
fn strip_titles_at_word_starts(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    let mut at_word_start = true;
    while !rest.is_empty() {
        if at_word_start
            && let Some(stripped) = SPACED_TITLES
                .iter()
                .find_map(|title| rest.strip_prefix(title))
        {
            rest = stripped;
            continue;
        }
        let mut chars = rest.chars();
        if let Some(c) = chars.next() {
            out.push(c);
            at_word_start = c.is_whitespace() || matches!(c, '.' | ',' | '(' | ')' | '/' | '_' | '-');
            rest = chars.as_str();
        }
    }
    out
}

/// Splits one normalized token on whitespace and punctuation, keeping `-` only between two
/// alphanumerics so `7-eleven` stays a single word while a dash between spaces does not.
fn split_words(token: &str) -> Vec<String> {
    let chars: Vec<char> = token.chars().collect();
    let mut words = Vec::new();
    let mut current = String::new();
    for (index, c) in chars.iter().enumerate() {
        let keep_hyphen = *c == '-'
            && index > 0
            && index + 1 < chars.len()
            && chars[index - 1].is_alphanumeric()
            && chars[index + 1].is_alphanumeric();
        let is_break = c.is_whitespace()
            || matches!(c, '.' | ',' | '(' | ')' | '/' | '_' | '-');
        if keep_hyphen {
            current.push(*c);
        } else if is_break {
            if !current.is_empty() {
                words.push(std::mem::take(&mut current));
            }
        } else {
            current.push(*c);
        }
    }
    if !current.is_empty() {
        words.push(current);
    }
    words
}

/// Replaces each maximal run of ASCII digits with `#`, so `x1234` is `x#` and a bare reference
/// number is `#`.
fn digit_runs_to_hash(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut in_digits = false;
    for c in text.chars() {
        if c.is_ascii_digit() {
            if !in_digits {
                out.push('#');
                in_digits = true;
            }
        } else {
            in_digits = false;
            out.push(c);
        }
    }
    out
}

fn strip_thai_prefix(word: &str) -> &str {
    THAI_PREFIXES
        .iter()
        .filter_map(|prefix| word.strip_prefix(prefix))
        .find(|rest| rest.chars().count() >= 2)
        .unwrap_or(word)
}

/// The brand word is the first cleaned word that is not generic and not a number (a phone or
/// masked account number, which is only `#`, `x` and `-` once digits are `#`). No brand word
/// means no guess.
fn brand_word(text: &str) -> Option<&str> {
    text.split_whitespace().find(|word| {
        !GENERIC.contains(word) && word.chars().any(|c| !matches!(c, '#' | 'x' | '-'))
    })
}

/// A Latin brand carries ASCII letters or digits and must match a training brand word exactly.
fn is_latin_brand(word: &str) -> bool {
    word.chars().any(|c| c.is_ascii_alphanumeric())
}

/// True when the query's trigrams cover enough of one Thai training example. The denominator is
/// the shorter set, so a longer query with a known stem still matches.
fn thai_brand_matches(query: &BTreeSet<String>, example: &BTreeSet<String>) -> bool {
    let shared = query.intersection(example).count();
    let shorter = query.len().min(example.len());
    shared >= THAI_MIN_SHARED
        && shorter > 0
        && (shared as f64) / (shorter as f64) >= THAI_CONTAINMENT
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
        class_brands: BTreeMap::new(),
        class_thai_trigrams: BTreeMap::new(),
        examples: 0,
    };
    for example in examples {
        let category = example.category_id.clone();
        *model.class_counts.entry(category.clone()).or_default() += 1;
        model.examples += 1;
        let tokens = features_of(&example.features);
        let counts = model.token_counts.entry(category.clone()).or_default();
        let total = model.total_tokens.entry(category.clone()).or_default();
        for token in tokens {
            *counts.entry(token.clone()).or_default() += 1;
            *total += 1;
            model.vocabulary.insert(token);
        }
        // The gate compares one brand, not the class as a whole: a class collects payees as it
        // grows, so a class-level coverage rule weakens with every new one.
        if let Some(text) = gate_text(&example.features)
            && let Some(brand) = brand_word(&text)
        {
            if is_latin_brand(brand) {
                model
                    .class_brands
                    .entry(category.clone())
                    .or_default()
                    .insert(brand.to_string());
            } else {
                model
                    .class_thai_trigrams
                    .entry(category)
                    .or_default()
                    .push(trigrams(&text).into_iter().collect());
            }
        }
    }
    model
}

/// Predicts one category, or `None` when the history is too thin, the text has no brand word,
/// the winning class has not seen that brand, or the winning class is not likely enough.
///
/// Naive Bayes ranks the classes and gives the confidence; the brand gate then decides whether
/// to show anything at all. A Latin brand must be one the winning class has itself seen. A Thai
/// brand has no spaces to compare, so one example of the winning class must share at least 70%
/// of its character trigrams with the query. Amount, time and account only shape the posterior.
pub fn predict(model: &Model, query: &Features) -> Option<Suggestion> {
    if model.examples < MIN_EXAMPLES {
        return None;
    }
    let text = gate_text(query)?;
    let brand = brand_word(&text)?;
    let tokens = features_of(query);

    let ranked = rank(model, &tokens)?;
    let (category, confidence) = ranked.first().cloned()?;
    let runner_up = ranked
        .get(1)
        .map(|(_, confidence)| *confidence)
        .unwrap_or(0.0);
    if confidence <= MIN_CONFIDENCE || confidence - runner_up < MIN_MARGIN {
        return None;
    }

    if is_latin_brand(brand) {
        let known = model
            .class_brands
            .get(&category)
            .is_some_and(|brands| brands.contains(brand));
        if !known {
            return None;
        }
    } else {
        let query_grams: BTreeSet<String> = trigrams(&text).into_iter().collect();
        let matched = model
            .class_thai_trigrams
            .get(&category)
            .is_some_and(|examples| {
                examples
                    .iter()
                    .any(|example| thai_brand_matches(&query_grams, example))
            });
        if !matched {
            return None;
        }
    }

    Some(Suggestion {
        category_id: category,
        confidence,
    })
}

/// Ranks the classes for one record from its context alone: amount bucket, time of day and
/// account, never the payee text. The person's own history often says that small morning
/// payments are food even when the payee has never appeared before. This is the last tier and
/// always answers whatever the model can rank; the caller draws the answer as one hollow dot,
/// so it can never read as a brand-tier guess.
pub fn predict_pattern(model: &Model, query: &Features) -> Option<Suggestion> {
    pattern_ranking(model, query)?.into_iter().next()
}

/// Every class the pattern tier would try, best first, so the caller can skip one that is no
/// longer an active spending category and take the next.
fn pattern_ranking(model: &Model, query: &Features) -> Option<Vec<Suggestion>> {
    let tokens = context_tokens(query);
    let ranked = rank(model, &tokens)?;
    Some(
        ranked
            .into_iter()
            .map(|(category_id, confidence)| Suggestion {
                category_id,
                confidence,
            })
            .collect(),
    )
}

/// Scores every class on `tokens` with multinomial Naive Bayes and softmaxes in log space.
/// Returns every class in rank order with its posterior probability, or `None` when there is no
/// usable token or fewer than [`MIN_CATEGORIES`] classes to choose between.
///
/// `class_counts` is a `BTreeMap`, so the scores start in category-id ascending order and a
/// stable sort keeps the first of equal scores on top: the tie-break this module promises.
fn rank(model: &Model, tokens: &[String]) -> Option<Vec<(String, f64)>> {
    if tokens.is_empty() || model.class_counts.len() < MIN_CATEGORIES {
        return None;
    }

    let vocabulary = model.vocabulary.len() as f64;
    let mut scores: Vec<(f64, &str)> = Vec::with_capacity(model.class_counts.len());
    for (category, count) in &model.class_counts {
        let prior = *count as f64 / model.examples as f64;
        let total = model.total_tokens.get(category).copied().unwrap_or(0) as f64;
        let counts = model.token_counts.get(category);
        let mut score = prior.ln();
        for token in tokens {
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

    let max = scores
        .iter()
        .map(|(score, _)| *score)
        .fold(f64::NEG_INFINITY, f64::max);
    let sum: f64 = scores.iter().map(|(score, _)| (score - max).exp()).sum();
    // Stable sort keeps category-id-ascending order for equal scores; the comparison cannot
    // fail because every factor of a score is positive.
    scores.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    Some(
        scores
            .into_iter()
            .map(|(score, category)| (category.to_string(), (score - max).exp() / sum))
            .collect(),
    )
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
/// Each record is tried against the three tiers in order: the categorizer's local rule, the
/// brand-gated model, then the context-only pattern hint, which falls back to the person's
/// most-used category before there is any history to rank. Every uncategorized spending record
/// gets the first tier whose category is still an active spending category; the result is in
/// the order of `record_ids`.
pub fn suggest_for_records(
    conn: &Connection,
    record_ids: &[String],
) -> Result<Vec<RecordSuggestion>, String> {
    let examples = load_examples(conn)?;
    let model = train(&examples);
    let fallback = cold_start_category(conn)?;

    let mut suggestions = Vec::new();
    for record_id in record_ids {
        let Some(record) = load_uncategorized_spending(conn, record_id)? else {
            continue;
        };
        let Some(candidate) = best_candidate(conn, &model, fallback.as_deref(), &record)? else {
            continue;
        };
        suggestions.push(RecordSuggestion {
            record_id: record_id.clone(),
            category_id: candidate.category_id,
            confidence: candidate.confidence,
            dots: candidate.dots,
            basis: candidate.basis,
        });
    }
    Ok(suggestions)
}

/// One tier's answer, before the category check.
struct Candidate {
    category_id: String,
    confidence: f64,
    dots: u8,
    basis: SuggestionBasis,
}

/// Tries the three tiers in order and returns the first whose category is still an active
/// spending category. A rule is certain, a brand is the model's gated guess, and a pattern is
/// the model's context-only hint, ranked classes first and the cold-start category last.
/// Nothing is applied: this only feeds the dot on Home.
fn best_candidate(
    conn: &Connection,
    model: &Model,
    fallback: Option<&str>,
    record: &UncategorizedRecord,
) -> Result<Option<Candidate>, String> {
    let features = &record.features;
    let mut tiers = Vec::with_capacity(4);
    if let Some(category_id) = classify_local(
        conn,
        features.payee_raw.as_deref(),
        features.note.as_deref(),
        record.ocr_text.as_deref(),
    ) {
        tiers.push(Candidate {
            category_id,
            confidence: 1.0,
            dots: 3,
            basis: SuggestionBasis::Rule,
        });
    }
    if let Some(suggestion) = predict(model, features) {
        let dots = dots_for(suggestion.confidence);
        tiers.push(Candidate {
            category_id: suggestion.category_id,
            confidence: suggestion.confidence,
            dots,
            basis: SuggestionBasis::Brand,
        });
    }
    if let Some(ranked) = pattern_ranking(model, features) {
        for suggestion in ranked {
            tiers.push(Candidate {
                category_id: suggestion.category_id,
                confidence: suggestion.confidence,
                dots: 1,
                basis: SuggestionBasis::Pattern,
            });
        }
    }
    // With no history to rank, or if every ranked class has since been archived, the person's
    // most-used category is still a better dot than a blank row.
    if let Some(category_id) = fallback {
        tiers.push(Candidate {
            category_id: category_id.to_string(),
            confidence: 0.0,
            dots: 1,
            basis: SuggestionBasis::Pattern,
        });
    }
    for tier in tiers {
        if is_active_spending_category(conn, &tier.category_id)? {
            return Ok(Some(tier));
        }
    }
    Ok(None)
}

/// The category to show before the model has anything to rank: the active spending category
/// used by the most records, confirmed or not (ties by category id), else `cat_food` while it
/// is still an active spending category.
fn cold_start_category(conn: &Connection) -> Result<Option<String>, String> {
    let most_used = conn
        .query_row(
            "SELECT r.category_id
             FROM records r
             JOIN categories c ON c.id = r.category_id
             WHERE r.kind = 'spending' AND c.kind = 'spending' AND c.archived = 0
             GROUP BY r.category_id
             ORDER BY COUNT(*) DESC, r.category_id ASC
             LIMIT 1",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|e| format!("read most-used category: {e}"))?;
    if most_used.is_some() {
        return Ok(most_used);
    }
    if is_active_spending_category(conn, "cat_food")? {
        return Ok(Some("cat_food".to_string()));
    }
    Ok(None)
}

fn is_active_spending_category(conn: &Connection, category_id: &str) -> Result<bool, String> {
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM categories
                       WHERE id = ?1 AND kind = 'spending' AND archived = 0)",
        params![category_id],
        |row| row.get::<_, bool>(0),
    )
    .map_err(|e| format!("check suggested category: {e}"))
}

/// The newest spending records whose category a person confirmed, at most [`TRAIN_LIMIT`].
/// `is_reviewed` is not the test: statement imports and rule matches set it without the person
/// choosing anything. Archived and income categories are excluded so the model can never learn
/// a category it cannot suggest.
fn load_examples(conn: &Connection) -> Result<Vec<Example>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT r.payee_raw, r.note, r.source, r.amount_satang, r.local_time, r.account_id,
                    r.category_id
             FROM records r
             JOIN categories c ON c.id = r.category_id
             WHERE r.kind = 'spending' AND r.category_id IS NOT NULL AND r.category_confirmed = 1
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

/// One uncategorized spending record: the model's features plus the slip OCR text the
/// categorizer's rule tier also reads.
struct UncategorizedRecord {
    features: Features,
    ocr_text: Option<String>,
}

fn load_uncategorized_spending(
    conn: &Connection,
    record_id: &str,
) -> Result<Option<UncategorizedRecord>, String> {
    conn.query_row(
        "SELECT r.payee_raw, r.note, r.source, r.amount_satang, r.local_time, r.account_id,
                (SELECT group_concat(s.ocr_text, char(10))
                   FROM slips s WHERE s.record_id = r.id)
         FROM records r
         WHERE r.id = ?1 AND r.kind = 'spending' AND r.category_id IS NULL",
        params![record_id],
        |row| {
            Ok(UncategorizedRecord {
                features: Features {
                    payee_raw: row.get(0)?,
                    note: row.get(1)?,
                    source: row.get(2)?,
                    amount_satang: row.get(3)?,
                    local_time: row.get(4)?,
                    account_id: row.get(5)?,
                },
                ocr_text: row.get(6)?,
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
                category_confirmed INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
             CREATE TABLE slips (
                id TEXT PRIMARY KEY, record_id TEXT NOT NULL,
                content_sha256 TEXT NOT NULL UNIQUE, ocr_text TEXT,
                parsed_at TEXT NOT NULL);",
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
        insert_record_full(
            conn,
            id,
            category,
            payee,
            local_date,
            None,
            "manual",
            true,
            category.is_some(),
        );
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
        category_confirmed: bool,
    ) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, local_time,
                                  account_id, category_id, payee_raw, note, source,
                                  is_reviewed, category_confirmed, created_at, updated_at)
             VALUES (?1, 'spending', 12000, ?2, '12:30', 'acc_kbank', ?3, ?4, ?5, ?6, ?7, ?8,
                     '2026-01-01T00:00:00+07:00', '2026-01-01T00:00:00+07:00')",
            params![
                id,
                local_date,
                category,
                payee,
                note,
                source,
                is_reviewed,
                category_confirmed
            ],
        )
        .unwrap();
    }

    /// Inserts one spending record with the amount and time the pattern tier reads.
    fn insert_spending(
        conn: &Connection,
        id: &str,
        category: Option<&str>,
        payee: Option<&str>,
        note: Option<&str>,
        local_date: &str,
        amount_satang: i64,
        local_time: &str,
    ) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, local_time,
                                  account_id, category_id, payee_raw, note, source,
                                  is_reviewed, category_confirmed, created_at, updated_at)
             VALUES (?1, 'spending', ?2, ?3, ?4, 'acc_kbank', ?5, ?6, ?7, 'manual', 1, ?8,
                     '2026-01-01T00:00:00+07:00', '2026-01-01T00:00:00+07:00')",
            params![
                id,
                amount_satang,
                local_date,
                local_time,
                category,
                payee,
                note,
                category.is_some()
            ],
        )
        .unwrap();
    }

    /// Inserts one spending record that a rule or statement import categorised without the
    /// person's tap, so it must not train the model but does count for the cold start.
    fn insert_unconfirmed_spending(
        conn: &Connection,
        id: &str,
        category: &str,
        local_date: &str,
        amount_satang: i64,
        local_time: &str,
    ) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, local_time,
                                  account_id, category_id, payee_raw, note, source,
                                  is_reviewed, category_confirmed, created_at, updated_at)
             VALUES (?1, 'spending', ?2, ?3, ?4, 'acc_kbank', ?5, 'Rule Payee', NULL, 'manual',
                     1, 0, '2026-01-01T00:00:00+07:00', '2026-01-01T00:00:00+07:00')",
            params![id, amount_satang, local_date, local_time, category],
        )
        .unwrap();
    }

    /// Confirmed history where small morning payments are food and large evening payments are
    /// transport, the shape the pattern tier reads. The payees are blank so the two classes
    /// carry the same number of tokens and only their context differs.
    fn pattern_history(food: usize, transport: usize) -> Vec<Example> {
        let mut examples = Vec::new();
        for _ in 0..food {
            examples.push(Example {
                features: Features {
                    payee_raw: None,
                    note: None,
                    source: "manual".to_string(),
                    amount_satang: 5000,
                    local_time: Some("08:00".to_string()),
                    account_id: Some("acc_kbank".to_string()),
                },
                category_id: "cat_food".to_string(),
            });
        }
        for _ in 0..transport {
            examples.push(Example {
                features: Features {
                    payee_raw: None,
                    note: None,
                    source: "manual".to_string(),
                    amount_satang: 45000,
                    local_time: Some("19:00".to_string()),
                    account_id: Some("acc_kbank".to_string()),
                },
                category_id: "cat_transport".to_string(),
            });
        }
        examples
    }

    fn insert_pattern_history(conn: &Connection, food: usize, transport: usize) {
        for n in 0..food {
            insert_spending(
                conn,
                &format!("food{n}"),
                Some("cat_food"),
                None,
                None,
                "2026-01-01",
                5000,
                "08:00",
            );
        }
        for n in 0..transport {
            insert_spending(
                conn,
                &format!("ride{n}"),
                Some("cat_transport"),
                None,
                None,
                "2026-01-02",
                45000,
                "19:00",
            );
        }
    }

    #[test]
    fn an_unseen_payee_gets_a_weak_pattern_hint() {
        let conn = test_db();
        insert_pattern_history(&conn, 12, 8);
        insert_spending(
            &conn,
            "r_new",
            None,
            Some("SIRORUT MAYDE ompt"),
            None,
            "2026-02-01",
            4500,
            "08:30",
        );

        let suggestions = suggest_for_records(&conn, &["r_new".to_string()]).unwrap();
        assert_eq!(suggestions.len(), 1, "one weak hint: {suggestions:?}");
        assert_eq!(suggestions[0].category_id, "cat_food");
        assert_eq!(suggestions[0].basis, SuggestionBasis::Pattern);
        assert_eq!(
            suggestions[0].dots, 1,
            "a pattern hint always draws one dot"
        );
    }

    #[test]
    fn nineteen_examples_still_get_a_pattern_hint() {
        let conn = test_db();
        insert_pattern_history(&conn, 11, 8);
        insert_spending(
            &conn,
            "r_new",
            None,
            Some("SIRORUT MAYDE ompt"),
            None,
            "2026-02-01",
            4500,
            "08:30",
        );

        let suggestions = suggest_for_records(&conn, &["r_new".to_string()]).unwrap();
        assert_eq!(
            suggestions.len(),
            1,
            "every record gets a guess: {suggestions:?}"
        );
        assert_eq!(suggestions[0].category_id, "cat_food");
        assert_eq!(suggestions[0].basis, SuggestionBasis::Pattern);
        assert_eq!(
            suggestions[0].dots, 1,
            "a pattern hint always draws one dot"
        );
    }

    #[test]
    fn a_near_tie_still_guesses_the_lower_category_id() {
        let conn = test_db();
        // Both classes share the same amount, time and account, so only the priors differ and
        // the two posteriors tie. The tie-break is the category id, ascending.
        for n in 0..10 {
            insert_spending(
                &conn,
                &format!("food{n}"),
                Some("cat_food"),
                None,
                None,
                "2026-01-01",
                5000,
                "08:00",
            );
            insert_spending(
                &conn,
                &format!("ride{n}"),
                Some("cat_transport"),
                None,
                None,
                "2026-01-02",
                5000,
                "08:00",
            );
        }
        insert_spending(
            &conn,
            "r_new",
            None,
            Some("SIRORUT MAYDE ompt"),
            None,
            "2026-02-01",
            4500,
            "08:30",
        );

        let suggestions = suggest_for_records(&conn, &["r_new".to_string()]).unwrap();
        assert_eq!(
            suggestions.len(),
            1,
            "a near-tie is still a guess: {suggestions:?}"
        );
        assert_eq!(suggestions[0].category_id, "cat_food");
        assert_eq!(suggestions[0].basis, SuggestionBasis::Pattern);
        assert_eq!(suggestions[0].confidence, 0.5);
        assert_eq!(suggestions[0].dots, 1);
    }

    #[test]
    fn no_confirmed_history_guesses_the_most_used_category() {
        let conn = test_db();
        // These records were categorised by a rule or an import, so they teach the model
        // nothing, but the cold start still sees which category the ledger uses most.
        for n in 0..3 {
            insert_unconfirmed_spending(
                &conn,
                &format!("t{n}"),
                "cat_transport",
                "2026-01-01",
                45000,
                "19:00",
            );
        }
        insert_unconfirmed_spending(&conn, "f0", "cat_food", "2026-01-02", 5000, "08:00");
        insert_spending(
            &conn,
            "r_new",
            None,
            Some("Brand New Shop"),
            None,
            "2026-02-01",
            12000,
            "12:30",
        );

        let suggestions = suggest_for_records(&conn, &["r_new".to_string()]).unwrap();
        assert_eq!(suggestions.len(), 1);
        assert_eq!(
            suggestions[0].category_id, "cat_transport",
            "the most-used category wins: {suggestions:?}"
        );
        assert_eq!(suggestions[0].basis, SuggestionBasis::Pattern);
        assert_eq!(suggestions[0].confidence, 0.0);
        assert_eq!(suggestions[0].dots, 1);
    }

    #[test]
    fn a_cold_start_tie_goes_to_the_lower_category_id() {
        let conn = test_db();
        insert_unconfirmed_spending(&conn, "t0", "cat_transport", "2026-01-01", 45000, "19:00");
        insert_unconfirmed_spending(&conn, "f0", "cat_food", "2026-01-02", 5000, "08:00");
        insert_spending(
            &conn,
            "r_new",
            None,
            Some("Brand New Shop"),
            None,
            "2026-02-01",
            12000,
            "12:30",
        );

        let suggestions = suggest_for_records(&conn, &["r_new".to_string()]).unwrap();
        assert_eq!(suggestions.len(), 1);
        assert_eq!(
            suggestions[0].category_id, "cat_food",
            "one record each, so the lower category id wins: {suggestions:?}"
        );
        assert_eq!(suggestions[0].basis, SuggestionBasis::Pattern);
    }

    #[test]
    fn an_empty_ledger_guesses_food() {
        let conn = test_db();
        insert_spending(
            &conn,
            "r_new",
            None,
            Some("Brand New Shop"),
            None,
            "2026-02-01",
            12000,
            "12:30",
        );

        let suggestions = suggest_for_records(&conn, &["r_new".to_string()]).unwrap();
        assert_eq!(suggestions.len(), 1);
        assert_eq!(suggestions[0].category_id, "cat_food");
        assert_eq!(suggestions[0].basis, SuggestionBasis::Pattern);
        assert_eq!(suggestions[0].confidence, 0.0);
        assert_eq!(suggestions[0].dots, 1);
    }

    #[test]
    fn an_install_without_an_active_category_gets_no_guess() {
        let conn = test_db();
        conn.execute("UPDATE categories SET archived = 1 WHERE archived = 0", [])
            .unwrap();
        insert_spending(
            &conn,
            "r_new",
            None,
            Some("Brand New Shop"),
            None,
            "2026-02-01",
            12000,
            "12:30",
        );

        let suggestions = suggest_for_records(&conn, &["r_new".to_string()]).unwrap();
        assert!(
            suggestions.is_empty(),
            "there is no active category to guess: {suggestions:?}"
        );
    }

    #[test]
    fn a_known_brand_still_reads_as_a_brand() {
        let conn = test_db();
        for n in 0..5 {
            insert_record(
                &conn,
                &format!("f{n}"),
                Some("cat_food"),
                "Sizzler Terminal",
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
        insert_record(&conn, "r_new", None, "Sizzler Siam", "2026-02-01");

        let suggestions = suggest_for_records(&conn, &["r_new".to_string()]).unwrap();
        assert_eq!(suggestions.len(), 1);
        assert_eq!(suggestions[0].category_id, "cat_food");
        assert_eq!(suggestions[0].basis, SuggestionBasis::Brand);
    }

    #[test]
    fn a_dish_in_the_note_is_a_rule_suggestion() {
        let conn = test_db();
        insert_spending(
            &conn,
            "r_new",
            None,
            None,
            Some("ผัดไทย หอยทอด"),
            "2026-02-01",
            12000,
            "12:30",
        );

        let suggestions = suggest_for_records(&conn, &["r_new".to_string()]).unwrap();
        assert_eq!(suggestions.len(), 1);
        assert_eq!(suggestions[0].category_id, "cat_food");
        assert_eq!(suggestions[0].basis, SuggestionBasis::Rule);
        assert_eq!(suggestions[0].confidence, 1.0);
        assert_eq!(suggestions[0].dots, 3);
    }

    #[test]
    fn the_pattern_hint_does_not_depend_on_example_order() {
        let examples = pattern_history(12, 8);
        let query = Features {
            payee_raw: Some("SIRORUT MAYDE ompt".to_string()),
            note: None,
            source: "manual".to_string(),
            amount_satang: 4500,
            local_time: Some("08:30".to_string()),
            account_id: Some("acc_kbank".to_string()),
        };
        let first = predict_pattern(&train(&examples), &query);
        let mut reversed = examples;
        reversed.reverse();
        let second = predict_pattern(&train(&reversed), &query);
        assert_eq!(first, second);
        assert_eq!(
            first.map(|suggestion| suggestion.category_id),
            Some("cat_food".to_string())
        );
    }

    #[test]
    fn a_pattern_suggestion_serializes_its_basis() {
        let suggestion = RecordSuggestion {
            record_id: "r1".to_string(),
            category_id: "cat_food".to_string(),
            confidence: 0.6,
            dots: 1,
            basis: SuggestionBasis::Pattern,
        };
        let json = serde_json::to_value(&suggestion).unwrap();
        assert_eq!(json["basis"], "pattern");
        assert_eq!(json["recordId"], "r1");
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
    fn an_unconfirmed_categorized_record_is_not_training_data() {
        let conn = test_db();
        insert_pattern_history(&conn, 5, 5);
        // A rule matched these and marked them reviewed, but the person never chose the
        // category, so they are not history the model may learn from. If they were, transport
        // would outweigh the food context of the query below.
        for n in 0..20 {
            insert_unconfirmed_spending(
                &conn,
                &format!("u{n}"),
                "cat_transport",
                "2026-01-03",
                4500,
                "08:30",
            );
        }
        insert_spending(
            &conn,
            "r_new",
            None,
            Some("Unique Payee"),
            None,
            "2026-02-01",
            4500,
            "08:30",
        );

        let suggestions = suggest_for_records(&conn, &["r_new".to_string()]).unwrap();
        assert_eq!(suggestions.len(), 1);
        assert_eq!(
            suggestions[0].category_id, "cat_food",
            "an unconfirmed record must not teach a guess: {suggestions:?}"
        );
        assert_eq!(suggestions[0].basis, SuggestionBasis::Pattern);
    }

    fn large_history() -> Vec<Example> {
        let food = [
            "Starbucks Siam",
            "Sizzler Terminal",
            "MK Restaurant",
            "KFC Central",
            "Pizza Company",
            "Burger King Siam",
            "Swensen Siam",
            "After You Siam",
            "Cafe Amazon",
            "GrabFood Siam",
            "Chester Grill",
            "Bonchon Siam",
            "Yayoi Siam",
            "Fuji Siam",
            "Sizzler Siam",
        ];
        let transport = [
            "BTS Skytrain",
            "Nakhonchai Air",
            "PTT Station",
            "Grab Ride",
            "MRT Bangkok",
            "AirAsia",
            "Thai Airways",
            "Bolt Ride",
            "Shell Station",
            "Bangchak Station",
            "KPN",
            "Sombat Tour",
            "BKS Bus",
            "Mo Chit Bus",
            "Sukhumvit Taxi",
        ];
        let mut examples = Vec::new();
        for payee in food {
            for _ in 0..5 {
                examples.push(example(payee, "cat_food"));
            }
        }
        for payee in transport {
            for _ in 0..5 {
                examples.push(example(payee, "cat_transport"));
            }
        }
        examples
    }

    #[test]
    fn a_large_history_never_guesses_an_unrelated_payee() {
        let model = train(&large_history());
        let unseen = [
            "Mr Somchai Training",
            "Uniqlo Terminal",
            "B2S Stationery",
            "Robinson Store",
            "Watsons Pharmacy",
            "Boots Pharmacy",
            "Tops Market",
            "Big C Market",
            "Lotus Market",
            "HomePro",
            "Watsadu Home",
            "Index Living",
            "Platinum Mall",
            "Terminal 21",
            "Emporium",
            "Siam Paragon",
            "IcONSIAM",
            "Mega Bangna",
            "Gateway Ekamai",
            "The Mall Ngamwongwan",
        ];
        let guessed: Vec<&str> = unseen
            .iter()
            .copied()
            .filter(|payee| predict(&model, &record(payee, 12000)).is_some())
            .collect();
        assert!(
            guessed.is_empty(),
            "unseen payees must stay quiet, guessed: {guessed:?}"
        );
    }

    fn real_match_history() -> Vec<Example> {
        let mut examples = Vec::new();
        for payee in [
            "Starbucks Siam",
            "7-ELEVEN 01234",
            "MK Restaurant",
            "นาย สมชาย ใจดี",
            "ร้านข้าวมันไก่",
        ] {
            for _ in 0..5 {
                examples.push(example(payee, "cat_food"));
            }
        }
        for payee in ["BTS Skytrain", "PTT Station", "Grab Ride"] {
            for _ in 0..5 {
                examples.push(example(payee, "cat_transport"));
            }
        }
        examples
    }

    #[test]
    fn real_matches_still_predict() {
        let model = train(&real_match_history());
        let cases = [
            ("Starbucks Siam", "cat_food"),
            ("7-ELEVEN 05678", "cat_food"),
            ("PTT", "cat_transport"),
            ("MK", "cat_food"),
            ("BTS", "cat_transport"),
            ("นายสมชาย ใจดี", "cat_food"),
            ("ร้านข้าวมันไก่ป้า", "cat_food"),
        ];
        for (payee, expected) in cases {
            let suggestion = predict(&model, &record(payee, 12000));
            assert_eq!(
                suggestion.as_ref().map(|s| s.category_id.as_str()),
                Some(expected),
                "{payee} must predict {expected}: {suggestion:?}"
            );
        }
    }

    #[test]
    fn a_payment_reference_has_no_brand_word() {
        let mut examples = Vec::new();
        for _ in 0..5 {
            examples.push(example("PROMPTPAY x1234", "cat_transport"));
        }
        for _ in 0..5 {
            examples.push(example("Starbucks Siam", "cat_food"));
        }
        let model = train(&examples);
        assert!(predict(&model, &record("PROMPTPAY x9999", 12000)).is_none());
    }

    #[test]
    fn a_phone_or_account_number_is_not_a_brand() {
        let mut examples = Vec::new();
        for _ in 0..5 {
            examples.push(example("081-234-5678", "cat_food"));
            examples.push(example("xxx-x-x1234-x", "cat_food"));
        }
        for _ in 0..5 {
            examples.push(example("BTS Skytrain", "cat_transport"));
        }
        let model = train(&examples);
        assert!(predict(&model, &record("089-999-0000", 12000)).is_none());
        assert!(predict(&model, &record("xxx-x-x9999-x", 12000)).is_none());
        // A brand that merely starts with digits still counts.
        assert_eq!(brand_word("#-eleven #"), Some("#-eleven"));
    }

    #[test]
    fn cleaning_strips_titles_hyphens_and_reference_numbers() {
        assert_eq!(clean_text("น.ส. สมหญิง ใจดี"), "สมหญิง ใจดี");
        assert_eq!(clean_text("ด.ช.สมชาย ใจดี"), "สมชาย ใจดี");
        assert_eq!(clean_text("(น.ส.สมหญิง)"), "สมหญิง");
        assert_eq!(clean_text("น.ส. น.ส. สมหญิง"), "สมหญิง");
        assert_eq!(clean_text("7-ELEVEN 05678"), "#-eleven #");
        assert_eq!(clean_text("x1234"), "x#");
        assert_eq!(clean_text("บริษัท สตาร์บัคส์ จำกัด"), "สตาร์บัคส์");
    }

    #[test]
    fn a_manual_note_never_blocks_a_matching_payee() {
        let model = train(&two_category_history());
        let query = Features {
            note: Some("a very long personal note about this purchase and that day".to_string()),
            ..record("Starbucks Siam", 12000)
        };
        let suggestion = predict(&model, &query).unwrap();
        assert_eq!(suggestion.category_id, "cat_food");
    }
}
