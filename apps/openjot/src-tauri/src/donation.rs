//! Masks a misfiled slip before a person donates it to improve the parser.
//!
//! The phone's masker and the intake Worker's guard read text the same way
//! (ADR 0001, decision 7, and `apps/intake/src/core/digits.ts`): the text is a
//! sequence of whitespace-separated tokens, and a line break is whitespace, so
//! a reference the slip wrapped onto two lines is still one run. A separator
//! token (`-`, `/`, `.`, an invisible character) sits inside a run without
//! ending it. Amounts, times and dates are exempt once their currency mark and
//! punctuation are stripped. The other tokens that hold a decimal digit are
//! numeric and lose every letter. [`mask_text`] leaves at most four digits in a
//! run, so [`digits_guard_ok`] always accepts what it produces. Names are
//! masked against [`VOCABULARY`]: only a Thai token is split into vocabulary
//! words, and an English month name survives only beside a number. There is no
//! clock and no network, and the one read is [`misfiled_slips`]'s.

use std::collections::HashSet;
use std::sync::LazyLock;

use regex::Regex;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};

use crate::slip_parser;

/// The masking rule's version, sent with every donation so the server can tell
/// which masker produced the text.
pub const MASK_VERSION: u32 = 1;

/// The most digits a numeric run may keep.
const RUN_LIMIT: usize = 4;

/// What replaces a masked word or an unmatched remainder.
const MASK: &str = "•••";

/// How many word tokens an honorific masks after itself on its line.
const NAMES_AFTER_HONORIFIC: u8 = 3;

/// A token that is a bare amount, time or date, so it never joins a run.
///
/// An amount never starts with a zero followed by a digit; a Thai phone number
/// always does, so `081,234,567` and `0812345.67` are not amounts. The server
/// spells this as `(?!0\d)`; Rust's regex has no lookahead, so
/// [`starts_with_zero_digit`] applies it to the two amount patterns.
static EXEMPT_AMOUNT: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^[0-9]{1,3}(,[0-9]{3}){1,2}(\.[0-9]{2})?$").expect("valid amount pattern")
});
static EXEMPT_DECIMAL: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[0-9]{1,7}\.[0-9]{2}$").expect("valid decimal pattern"));
static EXEMPT_TIME: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[0-9]{1,2}:[0-9]{2}(:[0-9]{2})?$").expect("valid time pattern"));
static EXEMPT_DATE_SLASH: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2,4}$").expect("valid slash date pattern")
});
static EXEMPT_DATE_ISO: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$").expect("valid ISO date pattern"));

/// A Unicode decimal digit (`\p{Nd}`), the digit the server counts.
static DECIMAL_DIGIT: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\p{Nd}").expect("valid decimal digit pattern"));

/// A Unicode letter (`\p{L}`). The guard refuses a numeric token that still
/// holds one, exactly as the server's `LETTER` does.
static LETTER: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\p{L}").expect("valid letter pattern"));

/// A letter or a combining mark (`\p{L}` or `\p{M}`), which a numeric token
/// masks: a Thai vowel sign is a mark, not a letter, and it names too.
static LETTER_OR_MARK: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"[\p{L}\p{M}]").expect("valid letter or mark pattern"));

/// Unicode punctuation, the "surrounding punctuation" stripped before a word
/// is compared with the vocabulary.
static PUNCTUATION: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\p{P}").expect("valid punctuation pattern"));

/// The words the masker keeps: bank and app names in their distinctive forms,
/// slip labels, Thai months, honorifics and common album names, in Thai and
/// English. A token outside this list is masked. No person's name belongs here,
/// so the common words that are also names (`top`, `may`, `bank`, `thai`) are
/// not: an English word of four letters or fewer survives only when it is a
/// slip label (`from`, `to`, `fee`, `date`, `ref`, `no`, `thb`, `memo`, `bill`,
/// `scan`, `slip`, `baht`). English month names are handled separately, because
/// one is kept only beside a number.
const VOCABULARY: &[&str] = &[
    // Banks and wallets (banks.rs): the distinctive names only, the ids and the
    // words the parser's album keywords use. A short name that is also a given
    // name or surname (`ออมสิน`, `ธนชาต`, `กรุงศรี`, `เกียรตินาคิน`, `เมค`, `คีพ`,
    // `ไดม์`, `bay`) is left out; the bank's full name stays.
    "kplus",
    "kasikorn",
    "ธนาคารกสิกรไทย",
    "กสิกรไทย",
    "กสิกร",
    "scb",
    "ธนาคารไทยพาณิชย์",
    "ไทยพาณิชย์",
    "ktb",
    "krungthai",
    "ktbnext",
    "ธนาคารกรุงไทย",
    "กรุงไทย",
    "bbl",
    "bualuang",
    "mbanking",
    "ธนาคารกรุงเทพ",
    "กรุงเทพ",
    "ttb",
    "ttbtouch",
    "ทหารไทยธนชาต",
    "ทหารไทย",
    "gsb",
    "mymo",
    "ธนาคารออมสิน",
    "krungsri",
    "ธนาคารกรุงศรีอยุธยา",
    "กรุงศรีอยุธยา",
    "truemoney",
    "truewallet",
    "ทรูมันนี่",
    "kbank",
    "makebykbank",
    "paotang",
    "เป๋าตัง",
    "cimb",
    "ซีไอเอ็มบี",
    "uob",
    "ธนาคารยูโอบี",
    "ยูโอบี",
    "clicx",
    "คลิกซ์",
    "kkp",
    "kiatnakin",
    "เกียรตินาคินภัทร",
    "ghb",
    "ธนาคารอาคารสงเคราะห์",
    "อาคารสงเคราะห์",
    "baac",
    "ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร",
    "tisco",
    "ทิสโก้",
    "lhb",
    "lhbank",
    "ธนาคารแลนด์",
    "แอนด์",
    "เฮ้าส์",
    // Slip labels, Thai.
    "โอนเงินสำเร็จ",
    "ทำรายการสำเร็จ",
    "สำเร็จ",
    "โอนเงิน",
    "จาก",
    "ไปยัง",
    "ถึง",
    "ผู้โอน",
    "ผู้รับ",
    "จำนวน",
    "จำนวนเงิน",
    "ยอดโอน",
    "ยอดเงิน",
    "ยอดเงินคงเหลือ",
    "คงเหลือ",
    "ค่าธรรมเนียม",
    "ค่าบริการ",
    "บาท",
    "วันที่",
    "เวลา",
    "เลขที่รายการ",
    "หมายเลขอ้างอิง",
    "รหัสอ้างอิง",
    "เลขที่อ้างอิง",
    "เลขอ้างอิง",
    "บันทึกช่วยจำ",
    "หมายเหตุ",
    "ธนาคาร",
    "บัญชี",
    "เลขที่บัญชี",
    "พร้อมเพย์",
    "สแกนตรวจสอบสลิป",
    "สแกน",
    "ตรวจสอบ",
    "สลิป",
    "รายการ",
    "ชำระเงิน",
    "จ่ายบิล",
    "เติมเงิน",
    "ถอนเงิน",
    "ฝากเงิน",
    "ร้านค้า",
    "ผู้ให้บริการ",
    "รหัส",
    "ค่า",
    "บริการ",
    "น.",
    // Slip labels, English. Only the labels survive; `time`, `id`, `pay` and
    // `note` are words of four letters or fewer that a person's name may be.
    "transfer",
    "transferred",
    "successful",
    "success",
    "completed",
    "from",
    "to",
    "amount",
    "fee",
    "date",
    "ref",
    "reference",
    "no",
    "transaction",
    "account",
    "baht",
    "thb",
    "promptpay",
    "memo",
    "balance",
    "payment",
    "bill",
    "topup",
    "top-up",
    "scan",
    "verify",
    "slip",
    "receipt",
    "e-slip",
    "eslip",
    "sender",
    "receiver",
    "service",
    "charge",
    "available",
    "remark",
    // Months, Thai: the parser's abbreviations and full names.
    "ม.ค.",
    "ม.ค",
    "ก.พ.",
    "ก.พ",
    "มี.ค.",
    "มี.ค",
    "เม.ย.",
    "เม.ย",
    "พ.ค.",
    "พ.ค",
    "มิ.ย.",
    "มิ.ย",
    "ก.ค.",
    "ก.ค",
    "ส.ค.",
    "ส.ค",
    "ก.ย.",
    "ก.ย",
    "ต.ค.",
    "ต.ค",
    "พ.ย.",
    "พ.ย",
    "ธ.ค.",
    "ธ.ค",
    "มกราคม",
    "กุมภาพันธ์",
    "มีนาคม",
    "เมษายน",
    "พฤษภาคม",
    "มิถุนายน",
    "กรกฎาคม",
    "สิงหาคม",
    "กันยายน",
    "ตุลาคม",
    "พฤศจิกายน",
    "ธันวาคม",
    // Honorifics. The words after one are masked even when they are here.
    "นาย",
    "นาง",
    "นางสาว",
    "น.ส.",
    "น.ส",
    "นส",
    "นส.",
    "ดร",
    "ดร.",
    "นพ.",
    "พญ.",
    "เด็กชาย",
    "เด็กหญิง",
    "ว่าที่",
    "ด.ช.",
    "ด.ช",
    "ด.ญ.",
    "ด.ญ",
    "คุณ",
    "mr",
    "mr.",
    "mrs",
    "mrs.",
    "ms",
    "ms.",
    "miss",
    "dr",
    "dr.",
    "prof",
    "prof.",
    "mdm",
    "mdm.",
    // Company forms.
    "บจก.",
    "บจก",
    "บริษัท",
    "หจก.",
    "หจก",
    "จำกัด",
    "มหาชน",
    // Common album names.
    "screenshots",
    "screenshot",
    "camera",
    "download",
    "downloads",
    "pictures",
    "whatsapp",
];

/// The English month names and abbreviations. They are not in [`VOCABULARY`]
/// because one survives only when the token right before or right after it is
/// numeric or exempt: `May 3, 2569` keeps `May`, while `To May Tang` masks it.
const ENGLISH_MONTHS: &[&str] = &[
    "jan",
    "feb",
    "mar",
    "apr",
    "may",
    "jun",
    "jul",
    "aug",
    "sep",
    "sept",
    "oct",
    "nov",
    "dec",
    "january",
    "february",
    "march",
    "april",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
];

struct Vocabulary {
    words: HashSet<&'static str>,
    max_chars: usize,
}

static VOCABULARY_TABLE: LazyLock<Vocabulary> = LazyLock::new(|| Vocabulary {
    words: VOCABULARY.iter().copied().collect(),
    max_chars: VOCABULARY
        .iter()
        .map(|word| word.chars().count())
        .max()
        .unwrap_or(0),
});

/// The honorifics of the masker, case-insensitive. `น.ส.` and its dotless form
/// are both here because a slip prints either, and `ดร.`/`Dr` both spell the
/// same title. Each keeps itself and masks the three tokens after it.
const HONORIFICS: &[&str] = &[
    "นาย",
    "นาง",
    "นางสาว",
    "น.ส.",
    "น.ส",
    "นส",
    "นส.",
    "ดร",
    "ดร.",
    "นพ.",
    "พญ.",
    "เด็กชาย",
    "เด็กหญิง",
    "ว่าที่",
    "ด.ช.",
    "ด.ช",
    "ด.ญ.",
    "ด.ญ",
    "คุณ",
    "mr",
    "mr.",
    "mrs",
    "mrs.",
    "ms",
    "ms.",
    "miss",
    "dr",
    "dr.",
    "prof",
    "prof.",
    "mdm",
    "mdm.",
];

/// One slip correction joined to its slip, the row a donation is built from.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DonationSlip {
    pub record_id: String,
    pub ocr_text: Option<String>,
    pub qr_bank_code: Option<String>,
    pub album_name: Option<String>,
    pub guessed_bank: String,
    pub chosen_bank: String,
}

/// The masked payload the person previews and the intake Worker accepts.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DonationMeta {
    pub app: String,
    pub app_version: String,
    pub platform: Option<String>,
    pub lang: String,
    pub mask_version: u32,
    pub qr_bank_code: Option<String>,
    pub album_name: Option<String>,
    pub guessed_bank: String,
    pub chosen_bank: String,
    pub masked_text: String,
}

/// ECMAScript's `\s`, the whitespace the server's `\S+` tokenizer splits on.
///
/// The two readers must split the text identically, so this is deliberately the
/// server's set rather than Rust's `char::is_whitespace`: both keep no-break
/// space (U+00A0) and a byte-order mark (U+FEFF) as separators, and both read a
/// line break as whitespace.
fn is_token_space(c: char) -> bool {
    matches!(
        c,
        '\u{0009}'..='\u{000D}'
            | '\u{0020}'
            | '\u{00A0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200A}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202F}'
            | '\u{205F}'
            | '\u{3000}'
            | '\u{FEFF}'
    )
}

fn is_word_punctuation(c: char) -> bool {
    let mut buffer = [0u8; 4];
    c.is_ascii_punctuation() || PUNCTUATION.is_match(c.encode_utf8(&mut buffer))
}

fn is_decimal_digit(c: char) -> bool {
    let mut buffer = [0u8; 4];
    DECIMAL_DIGIT.is_match(c.encode_utf8(&mut buffer))
}

fn is_letter_or_mark(c: char) -> bool {
    let mut buffer = [0u8; 4];
    LETTER_OR_MARK.is_match(c.encode_utf8(&mut buffer))
}

fn digit_count(token: &str) -> usize {
    DECIMAL_DIGIT.find_iter(token).count()
}

/// The text as the intake Worker stores it: a carriage return becomes a line
/// break (so `\r\n` is one line break), and every other control character
/// except a tab becomes a space. Masking runs after this, so the Worker's
/// control-character rule never refuses the payload.
fn normalize_controls(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '\r' => {
                if chars.peek() == Some(&'\n') {
                    chars.next();
                }
                out.push('\n');
            }
            '\t' | '\n' => out.push(c),
            c if c.is_control() => out.push(' '),
            c => out.push(c),
        }
    }
    out
}

/// The token with the marks a currency and its punctuation put in front of a
/// number removed, repeatedly: `THB` in any case, `฿`, `(`, `[`, `"`, `'`.
/// This is the server's `LEADING` regex, and nothing else is stripped.
fn strip_leading_marks(mut text: &str) -> &str {
    loop {
        if text.len() >= 3 && text.as_bytes()[..3].eq_ignore_ascii_case(b"THB") {
            text = &text[3..];
            continue;
        }
        match text.chars().next() {
            Some(c @ ('฿' | '(' | '[' | '"' | '\'')) => text = &text[c.len_utf8()..],
            _ => break,
        }
    }
    text
}

/// The token with the marks a currency and its punctuation put after a number
/// removed, repeatedly: `บาท`, `THB` in any case, `฿`, `)`, `]`, `"`, `'`, `,`,
/// `.`, `;`, `:`. This is the server's `TRAILING` regex, and nothing else is
/// stripped.
fn strip_trailing_marks(mut text: &str) -> &str {
    loop {
        if text.len() >= 3 && text.as_bytes()[text.len() - 3..].eq_ignore_ascii_case(b"THB") {
            text = &text[..text.len() - 3];
            continue;
        }
        if let Some(stripped) = text.strip_suffix("บาท") {
            text = stripped;
            continue;
        }
        match text.chars().next_back() {
            Some(c @ ('฿' | ')' | ']' | '"' | '\'' | ',' | '.' | ';' | ':')) => {
                text = &text[..text.len() - c.len_utf8()];
            }
            _ => break,
        }
    }
    text
}

/// True when the core starts with `0` and another digit, the shape of a Thai
/// phone number and never of an amount.
fn starts_with_zero_digit(core: &str) -> bool {
    let mut chars = core.chars();
    chars.next() == Some('0') && chars.next().is_some_and(|c| c.is_ascii_digit())
}

/// True when a token, once a leading or trailing currency mark and punctuation
/// are stripped, is an amount, time or date. Digits alone are never exempt: a
/// bare `234` would split `081 234 5678` into safe pieces. A letter that is not
/// one of those marks (`SOMCHAI14:22`) leaves the token not exempt.
fn is_exempt(token: &str) -> bool {
    let core = strip_trailing_marks(strip_leading_marks(token));
    if core.is_empty() || core.bytes().all(|b| b.is_ascii_digit()) {
        return false;
    }
    EXEMPT_TIME.is_match(core)
        || EXEMPT_DATE_SLASH.is_match(core)
        || EXEMPT_DATE_ISO.is_match(core)
        || (!starts_with_zero_digit(core)
            && (EXEMPT_AMOUNT.is_match(core) || EXEMPT_DECIMAL.is_match(core)))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum TokenKind {
    Exempt,
    Numeric(usize),
    Word,
    /// No digit and no letter, and not a masked word: `-`, `/`, `.`, `|`, an
    /// invisible character. It sits inside a run without ending it.
    Separator,
}

fn classify(token: &str) -> TokenKind {
    let digits = digit_count(token);
    if digits == 0 {
        if is_word_token(token) {
            TokenKind::Word
        } else {
            TokenKind::Separator
        }
    } else if is_exempt(token) {
        TokenKind::Exempt
    } else {
        TokenKind::Numeric(digits)
    }
}

/// True when a token with no digit is a word: it holds a letter, or it is a word
/// the masker already replaced (only `•`), which ends a run as the word it
/// replaced did.
fn is_word_token(token: &str) -> bool {
    LETTER.is_match(token) || (!token.is_empty() && token.chars().all(|c| c == '•'))
}

/// The byte spans of the text's non-whitespace tokens, in order. A line break is
/// whitespace, so a token never crosses one and a run may span several lines.
fn token_spans(text: &str) -> Vec<(usize, usize)> {
    let mut spans = Vec::new();
    let mut start: Option<usize> = None;
    for (index, c) in text.char_indices() {
        if is_token_space(c) {
            if let Some(begin) = start.take() {
                spans.push((begin, index));
            }
        } else if start.is_none() {
            start = Some(index);
        }
    }
    if let Some(begin) = start {
        spans.push((begin, text.len()));
    }
    spans
}

/// True when the whitespace between two tokens holds a line break. An
/// honorific's window stops at one; a run does not.
fn line_break_between(text: &str, left_end: usize, right_start: usize) -> bool {
    text[left_end..right_start].contains(['\n', '\r'])
}

/// True when the token right before or right after this one is numeric or
/// exempt, which is the only place an English month name may stay.
fn month_has_number_neighbour(tokens: &[(usize, usize, TokenKind)], index: usize) -> bool {
    let is_number = |kind: TokenKind| matches!(kind, TokenKind::Numeric(_) | TokenKind::Exempt);
    (index > 0 && is_number(tokens[index - 1].2))
        || (index + 1 < tokens.len() && is_number(tokens[index + 1].2))
}

/// False when the text may not be stored: a non-exempt token that holds a digit
/// still holds a letter (`Somchai1234`, `xxx-x-x1234-x`), or a run of numeric
/// tokens, joined across every whitespace character including line breaks and
/// every separator token, holds five digits or more (`081 234 5678`,
/// `1234\n5678`, `081 - 234 - 5678`). The same rule as the intake Worker's
/// `unmaskedRun`.
pub fn digits_guard_ok(text: &str) -> bool {
    let mut run_digits = 0usize;
    for (start, end) in token_spans(text) {
        let token = &text[start..end];
        match classify(token) {
            TokenKind::Numeric(digits) => {
                if LETTER.is_match(token) {
                    return false;
                }
                run_digits += digits;
                if run_digits > RUN_LIMIT {
                    return false;
                }
            }
            // An exempt token, a word or a masked word ends the run; a
            // separator sits inside one without adding digits.
            TokenKind::Exempt | TokenKind::Word => run_digits = 0,
            TokenKind::Separator => {}
        }
    }
    true
}

/// Masks every name and all but the last four digits of every account number in
/// the whole text, preserving every whitespace character exactly. A run joins
/// across a line break and across separator tokens; an honorific's window of
/// three tokens stops at a line break, because a name is printed on the line
/// the honorific is on.
pub fn mask_text(text: &str) -> String {
    let tokens: Vec<(usize, usize, TokenKind)> = token_spans(text)
        .into_iter()
        .map(|(start, end)| (start, end, classify(&text[start..end])))
        .collect();

    let mut out = String::with_capacity(text.len());
    let mut cursor = 0usize;
    let mut name_words_left = 0u8;
    let mut index = 0usize;

    while index < tokens.len() {
        if index > 0 && line_break_between(text, tokens[index - 1].1, tokens[index].0) {
            name_words_left = 0;
        }

        if let TokenKind::Numeric(_) = tokens[index].2 {
            // A number ends a name, as a line break does.
            name_words_left = 0;
            // A run is every numeric token next to the previous one with only
            // whitespace or separator tokens between them, line breaks
            // included.
            let first = index;
            let mut digits = 0usize;
            while index < tokens.len() {
                match tokens[index].2 {
                    TokenKind::Numeric(count) => {
                        if index > first
                            && line_break_between(text, tokens[index - 1].1, tokens[index].0)
                        {
                            name_words_left = 0;
                        }
                        digits += count;
                        index += 1;
                    }
                    TokenKind::Separator => {
                        if index > first
                            && line_break_between(text, tokens[index - 1].1, tokens[index].0)
                        {
                            name_words_left = 0;
                        }
                        index += 1;
                    }
                    _ => break,
                }
            }
            let keep_last_four = digits > RUN_LIMIT;
            let mut seen = 0usize;
            for &(start, end, kind) in &tokens[first..index] {
                if matches!(kind, TokenKind::Separator) {
                    continue;
                }
                out.push_str(&text[cursor..start]);
                out.push_str(&mask_numeric_token(
                    &text[start..end],
                    digits,
                    keep_last_four,
                    &mut seen,
                ));
                cursor = end;
            }
            continue;
        }

        let (start, end, kind) = tokens[index];
        out.push_str(&text[cursor..start]);
        let token = &text[start..end];
        match kind {
            TokenKind::Exempt => {
                // An amount, date or time ends a name, as a line break does.
                name_words_left = 0;
                out.push_str(token);
            }
            TokenKind::Word => {
                if name_words_left > 0 {
                    out.push_str(MASK);
                    name_words_left -= 1;
                } else if is_english_month(token) {
                    if month_has_number_neighbour(&tokens, index) {
                        out.push_str(token);
                    } else {
                        out.push_str(MASK);
                    }
                } else {
                    out.push_str(&mask_word(token, &mut name_words_left));
                }
            }
            TokenKind::Numeric(_) => unreachable!("a numeric token starts its own run"),
            TokenKind::Separator => out.push_str(token),
        }
        cursor = end;
        index += 1;
    }
    out.push_str(&text[cursor..]);
    out
}

/// Masks one token of a run: every letter and combining mark becomes a bullet,
/// and when the run is long enough so does every digit but the run's last four.
/// Punctuation and other characters stay.
fn mask_numeric_token(
    token: &str,
    run_digits: usize,
    keep_last_four: bool,
    seen: &mut usize,
) -> String {
    let mut out = String::with_capacity(token.len());
    for c in token.chars() {
        if is_decimal_digit(c) {
            let keep = !keep_last_four || *seen >= run_digits - RUN_LIMIT;
            *seen += 1;
            out.push(if keep { c } else { '•' });
        } else if is_letter_or_mark(c) {
            out.push('•');
        } else {
            out.push(c);
        }
    }
    out
}

fn vocabulary_contains(word: &str) -> bool {
    VOCABULARY_TABLE
        .words
        .contains(word.to_lowercase().as_str())
}

fn is_honorific(word: &str) -> bool {
    let lower = word.to_lowercase();
    if HONORIFICS.contains(&lower.as_str()) {
        return true;
    }
    let trimmed = lower.trim_matches(is_word_punctuation);
    trimmed != lower.as_str() && HONORIFICS.contains(&trimmed)
}

/// The byte length of the longest vocabulary word that prefixes `text`, matched
/// case-insensitively. This is how a slip with no spaces between Thai words is
/// read.
fn longest_vocab_prefix(text: &str) -> Option<usize> {
    let max = VOCABULARY_TABLE.max_chars.min(text.chars().count());
    for chars in (1..=max).rev() {
        let end = char_boundary(text, chars);
        if vocabulary_contains(&text[..end]) {
            return Some(end);
        }
    }
    None
}

fn char_boundary(text: &str, chars: usize) -> usize {
    text.char_indices()
        .nth(chars)
        .map(|(index, _)| index)
        .unwrap_or(text.len())
}

/// Masks one token with no digit: keeps an honorific or a vocabulary word,
/// splits a Thai token into the longest vocabulary prefixes, and replaces
/// anything else with [`MASK`]. A Latin token is never split, so `KevinByron`
/// cannot keep a word.
fn mask_word(token: &str, name_words_left: &mut u8) -> String {
    if is_honorific(token) {
        *name_words_left = NAMES_AFTER_HONORIFIC;
        return token.to_string();
    }

    let Some((core_start, core_end)) = word_core(token) else {
        return MASK.to_string();
    };
    let core = &token[core_start..core_end];
    if vocabulary_contains(core) {
        return token.to_string();
    }
    if !contains_thai(core) {
        return MASK.to_string();
    }

    let mut out = String::with_capacity(token.len());
    out.push_str(&token[..core_start]);
    let mut position = core_start;
    let mut hit_honorific = false;
    while position < core_end {
        let remaining = &token[position..core_end];
        let Some(length) = longest_vocab_prefix(remaining) else {
            break;
        };
        let piece = &remaining[..length];
        out.push_str(piece);
        position += length;
        if is_honorific(piece) {
            hit_honorific = true;
            break;
        }
    }
    if hit_honorific {
        *name_words_left = NAMES_AFTER_HONORIFIC;
    }
    if position < core_end {
        out.push_str(MASK);
    }
    out.push_str(&token[core_end..]);
    out
}

/// The byte span of the token's first and last non-punctuation character, the
/// part compared with the vocabulary. `None` when the token is all punctuation.
fn word_core(token: &str) -> Option<(usize, usize)> {
    let start = token
        .char_indices()
        .find(|(_, c)| !is_word_punctuation(*c))
        .map(|(index, _)| index)?;
    let end = token
        .char_indices()
        .rev()
        .find(|(_, c)| !is_word_punctuation(*c))
        .map(|(index, c)| index + c.len_utf8())
        .expect("a non-punctuation char has a last one");
    Some((start, end))
}

/// True when the token holds a Thai-script character (U+0E00..=U+0E7F), the only
/// token the masker splits into vocabulary words.
fn contains_thai(text: &str) -> bool {
    text.chars().any(|c| ('\u{0E00}'..='\u{0E7F}').contains(&c))
}

/// True when the token, without its surrounding punctuation, is an English
/// month name or abbreviation. It is kept only beside a number.
fn is_english_month(token: &str) -> bool {
    let Some((start, end)) = word_core(token) else {
        return false;
    };
    let core = token[start..end].to_lowercase();
    ENGLISH_MONTHS.contains(&core.as_str())
}

/// Cuts to at most `max` UTF-16 units, the way JavaScript and the server count
/// a string, and never splits a character.
fn cut_utf16(text: &str, max: usize) -> String {
    let mut units = 0usize;
    let mut end = 0usize;
    for (index, c) in text.char_indices() {
        let next = units + c.len_utf16();
        if next > max {
            break;
        }
        units = next;
        end = index + c.len_utf8();
    }
    text[..end].to_string()
}

fn is_bank_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 32
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
}

fn is_qr_bank_code(code: &str) -> bool {
    code.len() == 3 && code.bytes().all(|b| b.is_ascii_digit())
}

/// Builds the exact masked payload for one slip, or the stable error code the
/// donation flow shows. Nothing is cut except the album name, and a text over
/// the server's limits is refused rather than shortened silently.
pub fn donation_meta(
    slip: &DonationSlip,
    app_version: &str,
    platform: Option<&str>,
    lang: &str,
) -> Result<DonationMeta, String> {
    let lang = match lang {
        "en" => "en",
        "th" => "th",
        _ => return Err("donation_bad_lang".to_string()),
    };
    if !is_bank_id(&slip.guessed_bank) || !is_bank_id(&slip.chosen_bank) {
        return Err("donation_bad_bank".to_string());
    }

    let source_text = normalize_controls(slip.ocr_text.as_deref().unwrap_or(""));
    if source_text.trim().is_empty() {
        return Err("donation_no_text".to_string());
    }
    if source_text.encode_utf16().count() > 8000 || source_text.split('\n').count() > 200 {
        return Err("donation_text_too_long".to_string());
    }
    let masked_text = mask_text(&source_text);
    if masked_text.encode_utf16().count() > 8000 || masked_text.split('\n').count() > 200 {
        return Err("donation_text_too_long".to_string());
    }
    if !digits_guard_ok(&masked_text) {
        return Err("donation_unmasked_digits".to_string());
    }

    let album_name = slip
        .album_name
        .as_deref()
        .map(|album| cut_utf16(&mask_text(&normalize_controls(album)), 100))
        .filter(|album| !album.trim().is_empty());
    if album_name
        .as_deref()
        .is_some_and(|album| !digits_guard_ok(album))
    {
        return Err("donation_unmasked_digits".to_string());
    }

    let qr_bank_code = slip
        .qr_bank_code
        .as_deref()
        .filter(|code| is_qr_bank_code(code))
        .map(str::to_string);
    let platform = platform
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string);

    Ok(DonationMeta {
        app: "openjot".to_string(),
        app_version: app_version.to_string(),
        platform,
        lang: lang.to_string(),
        mask_version: MASK_VERSION,
        qr_bank_code,
        album_name,
        guessed_bank: slip.guessed_bank.clone(),
        chosen_bank: slip.chosen_bank.clone(),
        masked_text,
    })
}

/// Every corrected slip, newest correction first, with only the QR's three-digit
/// bank code: the transaction reference and the rest of the QR stay on the phone.
pub fn misfiled_slips(conn: &Connection) -> Result<Vec<DonationSlip>, String> {
    let mut statement = conn
        .prepare(
            "SELECT c.record_id, s.ocr_text, s.qr_raw, s.album_name, c.detected_bank,
                    c.corrected_to
             FROM slip_corrections c
             JOIN slips s ON s.record_id = c.record_id
             ORDER BY c.corrected_at DESC, s.parsed_at DESC, s.id",
        )
        .map_err(|error| format!("prepare misfiled slips: {error}"))?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, Option<String>>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, String>(4)?,
                row.get::<_, String>(5)?,
            ))
        })
        .map_err(|error| format!("query misfiled slips: {error}"))?;

    let mut slips = Vec::new();
    for row in rows {
        let (record_id, ocr_text, qr_raw, album_name, guessed_bank, chosen_bank) =
            row.map_err(|error| format!("read misfiled slip: {error}"))?;
        slips.push(DonationSlip {
            record_id,
            ocr_text,
            qr_bank_code: qr_raw.as_deref().and_then(slip_parser::qr_bank_code),
            album_name,
            guessed_bank,
            chosen_bank,
        });
    }
    Ok(slips)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A BOT slip QR for bank code 014 with no CRC. The parser reports the CRC
    /// as invalid but still reads the code, which is all a donation needs.
    const BOT_QR_014: &str = "0023000600000101030140202AB";
    /// The same payload with a two-digit "bank code", which is not a bank code.
    const BOT_QR_14: &str = "002200060000010102140202AB";

    /// The shared guard table, copied verbatim from
    /// `apps/intake/test/fixtures/digit-guard-cases.json`: the phone's tests and
    /// the Worker's guard repeat the same 66 cases.
    const GUARD_CASES: &str = include_str!("donation_guard_cases.json");

    #[derive(serde::Deserialize)]
    struct GuardCase {
        text: String,
        ok: bool,
    }

    fn guard_cases() -> Vec<GuardCase> {
        serde_json::from_str(GUARD_CASES).expect("valid guard cases")
    }

    fn synthetic_slips() -> Vec<(&'static str, &'static str, Vec<&'static str>)> {
        vec![
            (
                "Thai KBank transfer",
                "โอนเงินสำเร็จ\nจาก นาย สมมติ ทดสอบ\nบัญชี 081-234-5678\nไปยัง นาง ทดสอบ ตัวอย่าง\nบัญชี 123-4-56789-0\nจำนวนเงิน 1,234.56 บาท\nค่าธรรมเนียม 0.00 บาท\nวันที่ 3 ธ.ค. 2569 เวลา 14:22\nเลขที่รายการ 123456789012",
                vec!["สมมติ", "ทดสอบ", "ตัวอย่าง"],
            ),
            (
                "English SCB transfer",
                "Transfer successful\nFrom MR. TEST PERSON\nAccount 016-3-36142-3\nTo MS. SAMPLE USER\nAmount THB 2,500.00\nFee 0.00 THB\nDate 03 Dec 2026 Time 09:05\nReference TXN0123456789",
                vec!["TEST", "PERSON", "SAMPLE", "USER"],
            ),
            (
                "MAKE by KBank transfer",
                "make by KBank\nทำรายการสำเร็จ\nจาก คุณ สมมติ ตัวอย่าง\nไปยัง คุณ ทดสอบ ตัวอย่าง\nจำนวนเงิน 15,000.00 บาท\nค่าธรรมเนียม 0.00 บาท\nวันที่ 3 ธ.ค. 2569 14:22\nรหัสอ้างอิง MK1234567890",
                vec!["สมมติ", "ตัวอย่าง", "ทดสอบ"],
            ),
        ]
    }

    fn slip() -> DonationSlip {
        DonationSlip {
            record_id: "rec_1".to_string(),
            ocr_text: Some("โอนเงินสำเร็จ\nจาก นาย สมมติ ทดสอบ\nจำนวนเงิน 1,234.56 บาท".to_string()),
            qr_bank_code: Some("014".to_string()),
            album_name: Some("SCB EASY".to_string()),
            guessed_bank: "kbank".to_string(),
            chosen_bank: "scb".to_string(),
        }
    }

    #[test]
    fn mask_text_masks_every_run_by_the_shared_rule() {
        for (input, expected) in [
            ("123-4-56789-0", "•••-•-••789-0"),
            ("081-234-5678", "•••-•••-5678"),
            ("081 234 5678", "••• ••• 5678"),
            ("016336142312ABC12345", "••••••••••••••••2345"),
            ("xxx-x-x1234-x", "•••-•-•1234-•"),
            ("๑๒๓๔๕๖", "••๓๔๕๖"),
            ("TXN0123456789", "•••••••••6789"),
            ("15000 บาท", "•5000 บาท"),
            ("3 ธ.ค. 2569", "3 ธ.ค. 2569"),
            ("14:22 1,234.00 5678", "14:22 1,234.00 5678"),
        ] {
            assert_eq!(mask_text(input), expected, "{input:?}");
        }
    }

    #[test]
    fn mask_text_masks_names_the_vocabulary_dropped() {
        // `Top`, `Bank`, `Thai`, `May` and the rest left the vocabulary: they
        // are common given names or surnames, not just labels.
        for (input, expected) in [
            ("จาก Top Bank", "จาก ••• •••"),
            ("To May Tang", "To ••• •••"),
            ("ผู้รับ ไทย สมชาย", "ผู้รับ ••• •••"),
            ("Kevin Byron Mark", "••• ••• •••"),
            ("ไทยสมบูรณ์", "•••"),
            // Bank and app short names that are also given names or surnames.
            ("ออมสิน ใจดี", "••• •••"),
            ("คุณออมสิน", "คุณ•••"),
            ("จาก กรุงศรี ทดสอบ", "จาก ••• •••"),
            ("เกียรตินาคิน Bay", "••• •••"),
            // Their banks' full names stay.
            ("ธนาคารออมสิน", "ธนาคารออมสิน"),
            ("ธนาคารกรุงศรีอยุธยา", "ธนาคารกรุงศรีอยุธยา"),
            ("ทหารไทยธนชาต", "ทหารไทยธนชาต"),
        ] {
            assert_eq!(mask_text(input), expected, "{input:?}");
        }
    }

    #[test]
    fn mask_text_masks_letters_inside_a_numeric_token() {
        for (input, expected) in [
            ("john1990@gmail.com", "••••1990@•••••.•••"),
            ("Somchai1234", "•••••••1234"),
            ("นายสมชาย1 ใจดี", "••••••••1 •••"),
            ("SOMCHAI14:22", "•••••••14:22"),
            ("xxx-x-x1234-x", "•••-•-•1234-•"),
            ("3ธ.ค.69", "3•.•.69"),
        ] {
            assert_eq!(mask_text(input), expected, "{input:?}");
        }
    }

    #[test]
    fn mask_text_reads_a_run_across_line_breaks() {
        assert_eq!(mask_text("1234\n5678"), "••••\n5678");
        assert_eq!(mask_text("081\n234\n5678"), "•••\n•••\n5678");
        assert_eq!(mask_text("Ref\n1234 5678"), "Ref\n•••• 5678");
    }

    #[test]
    fn separator_tokens_do_not_end_a_run() {
        // A lone separator (no digit, no letter, not a masked word) sits inside
        // a run the way a space does, so the digits are counted together and
        // only the last four survive.
        assert_eq!(mask_text("081 - 234 - 5678"), "••• - ••• - 5678");
        assert_eq!(mask_text("1234 / 5678"), "•••• / 5678");
        assert_eq!(mask_text("1234 — 5678"), "•••• — 5678");
        assert_eq!(mask_text("- 1234 -"), "- 1234 -");
        // A masked word still ends the run, as the word it replaced did.
        assert_eq!(mask_text("Ref 1234 - ••• 5678"), "Ref 1234 - ••• 5678");
        for input in [
            "081 - 234 - 5678",
            "1234 / 5678",
            "1234 — 5678",
            "- 1234 -",
            "Ref 1234 - ••• 5678",
        ] {
            let masked = mask_text(input);
            assert!(digits_guard_ok(&masked), "{input:?} masks to {masked:?}");
        }
    }

    #[test]
    fn a_time_with_a_glued_thai_suffix_loses_the_suffix() {
        assert_eq!(mask_text("14:22น."), "14:22•.");
        assert!(!digits_guard_ok("14:22น."));
        assert!(digits_guard_ok(&mask_text("14:22น.")));
    }

    #[test]
    fn an_english_month_stays_only_beside_a_number() {
        // `May 3, 2569` is five digits in one run (`3,` and `2569`), so the
        // first digit goes; the month word itself stays. The Worker's own
        // `unmaskedRun("May 3, 2569")` returns `"3, 2569"`, so it has to.
        assert_eq!(mask_text("May 3, 2569"), "May •, 2569");
        assert_eq!(mask_text("To May Tang"), "To ••• •••");
        assert_eq!(mask_text("Date 03 Dec 2026"), "Date 03 Dec 2026");
    }

    #[test]
    fn new_honorifics_open_the_three_token_window() {
        assert_eq!(mask_text("นส สมมติ"), "นส •••");
        assert_eq!(mask_text("ดร. Test Person"), "ดร. ••• •••");
        assert_eq!(mask_text("เด็กชาย สมมติ"), "เด็กชาย •••");
        assert_eq!(mask_text("Prof Smith"), "Prof •••");
        // An amount or a number ends the window, so the currency word after it stays.
        assert_eq!(
            mask_text("Mr. Somchai 1,000.00 THB"),
            "Mr. ••• 1,000.00 THB"
        );
        assert_eq!(mask_text("นาย สมมติ 1,000.00 บาท"), "นาย ••• 1,000.00 บาท");
        assert_eq!(mask_text("นาย สมมติ 1234 บาท"), "นาย ••• 1234 บาท");
    }

    #[test]
    fn control_characters_are_normalized_before_masking() {
        assert_eq!(normalize_controls("a\r\nb\rc\u{0007}d\te"), "a\nb\nc d\te");

        let mut input = slip();
        input.ocr_text = Some("abc\r\n1234".to_string());
        input.album_name = Some("SCB\r\nEASY".to_string());
        let meta = donation_meta(&input, "1.8.0", None, "en").expect("valid");
        assert_eq!(meta.masked_text, "•••\n1234");
        assert_eq!(meta.album_name.as_deref(), Some("SCB\n•••"));
        assert!(digits_guard_ok(&meta.masked_text));
    }

    #[test]
    fn digits_guard_matches_the_server_table() {
        let cases = guard_cases();
        assert_eq!(cases.len(), 66);
        for case in &cases {
            assert_eq!(digits_guard_ok(&case.text), case.ok, "{:?}", case.text);
        }
    }

    #[test]
    fn masked_output_always_passes_the_guard() {
        for case in guard_cases() {
            let masked = mask_text(&case.text);
            assert!(
                digits_guard_ok(&masked),
                "{:?} masks to {masked:?}",
                case.text
            );
        }
        for (name, text, _) in synthetic_slips() {
            let masked = mask_text(text);
            assert!(digits_guard_ok(&masked), "{name}: {masked:?}");
        }
    }

    #[test]
    fn synthetic_slips_keep_their_labels_and_mask_every_name() {
        let expectations: [(&str, &[&str]); 3] = [
            (
                "Thai KBank transfer",
                &[
                    "โอนเงินสำเร็จ",
                    "จาก",
                    "นาย",
                    "บัญชี",
                    "ไปยัง",
                    "นาง",
                    "จำนวนเงิน",
                    "1,234.56",
                    "บาท",
                    "ค่าธรรมเนียม",
                    "0.00",
                    "วันที่",
                    "3 ธ.ค. 2569",
                    "เวลา",
                    "14:22",
                    "เลขที่รายการ",
                    "5678",
                    "789-0",
                ],
            ),
            (
                "English SCB transfer",
                &[
                    "Transfer successful",
                    "From",
                    "MR.",
                    "Account",
                    "To",
                    "MS.",
                    "Amount",
                    "THB",
                    "2,500.00",
                    "Fee",
                    "Date",
                    "Dec",
                    "2026",
                    "09:05",
                    "Reference",
                    "6789",
                ],
            ),
            (
                "MAKE by KBank transfer",
                &[
                    "KBank",
                    "ทำรายการสำเร็จ",
                    "จาก",
                    "คุณ",
                    "ไปยัง",
                    "จำนวนเงิน",
                    "15,000.00",
                    "บาท",
                    "ค่าธรรมเนียม",
                    "วันที่",
                    "3 ธ.ค. 2569",
                    "14:22",
                    "รหัสอ้างอิง",
                    "7890",
                ],
            ),
        ];

        for ((name, text, names), (expected_name, kept)) in
            synthetic_slips().into_iter().zip(expectations)
        {
            assert_eq!(name, expected_name);
            let masked = mask_text(text);
            for word in names {
                assert!(
                    !masked.contains(word),
                    "{name}: leaked {word:?} in {masked:?}"
                );
            }
            for word in kept {
                assert!(masked.contains(word), "{name}: lost {word:?} in {masked:?}");
            }
            assert!(digits_guard_ok(&masked), "{name}: {masked:?}");
        }
    }

    #[test]
    fn full_width_digits_are_decimal_digits_too() {
        assert_eq!(mask_text("１２３４５"), "•２３４５");
        assert!(!digits_guard_ok("１２３４５"));
        assert!(digits_guard_ok(&mask_text("１２３４５")));
    }

    #[test]
    fn honorific_masks_the_three_words_after_it() {
        assert_eq!(mask_text("นาย บาท สำเร็จ"), "นาย ••• •••");
        assert_eq!(
            mask_text("จาก นาย สมมติ ทดสอบ ตัวอย่าง บาท"),
            "จาก นาย ••• ••• ••• บาท"
        );
        // The window is the same line only.
        assert_eq!(mask_text("นาย สมมติ\nจาก บาท"), "นาย •••\nจาก บาท");
    }

    #[test]
    fn thai_run_together_words_are_read_greedily() {
        assert_eq!(mask_text("จากนายสมมติ"), "จากนาย•••");
        assert_eq!(mask_text("โอนเงินสำเร็จ"), "โอนเงินสำเร็จ");
        assert_eq!(mask_text("จากนาย"), "จากนาย");
    }

    #[test]
    fn donation_meta_builds_the_exact_payload() {
        let meta = donation_meta(&slip(), "1.8.0", Some("Android 14"), "th").expect("valid");
        assert_eq!(meta.app, "openjot");
        assert_eq!(meta.app_version, "1.8.0");
        assert_eq!(meta.platform.as_deref(), Some("Android 14"));
        assert_eq!(meta.lang, "th");
        assert_eq!(meta.mask_version, 1);
        assert_eq!(meta.qr_bank_code.as_deref(), Some("014"));
        assert_eq!(meta.album_name.as_deref(), Some("SCB •••"));
        assert_eq!(meta.guessed_bank, "kbank");
        assert_eq!(meta.chosen_bank, "scb");
        assert_eq!(
            meta.masked_text,
            "โอนเงินสำเร็จ\nจาก นาย ••• •••\nจำนวนเงิน 1,234.56 บาท"
        );
        assert!(digits_guard_ok(&meta.masked_text));
        assert!(digits_guard_ok(meta.album_name.as_deref().expect("album")));

        let json = serde_json::to_value(&meta).expect("json");
        assert_eq!(json["app"], "openjot");
        assert_eq!(json["appVersion"], "1.8.0");
        assert_eq!(json["platform"], "Android 14");
        assert_eq!(json["lang"], "th");
        assert_eq!(json["maskVersion"], 1);
        assert_eq!(json["qrBankCode"], "014");
        assert_eq!(json["albumName"], "SCB •••");
        assert_eq!(json["guessedBank"], "kbank");
        assert_eq!(json["chosenBank"], "scb");
        assert_eq!(json["maskedText"], meta.masked_text);
    }

    #[test]
    fn donation_meta_sends_only_a_three_digit_qr_bank_code() {
        for (raw, expected) in [
            (Some("014"), Some("014")),
            (Some("14"), None),
            (Some("0140"), None),
            (Some("01A"), None),
            (Some(""), None),
            (None, None),
        ] {
            let mut input = slip();
            input.qr_bank_code = raw.map(str::to_string);
            let meta = donation_meta(&input, "1.8.0", None, "en").expect("valid");
            assert_eq!(meta.qr_bank_code.as_deref(), expected, "{raw:?}");
        }
    }

    #[test]
    fn donation_meta_masks_and_cuts_the_album_name() {
        let mut input = slip();
        input.album_name = Some("SCB ".repeat(40));
        let meta = donation_meta(&input, "1.8.0", None, "en").expect("valid");
        let album = meta.album_name.expect("album");
        assert_eq!(album.len(), 100);
        assert!(album.starts_with("SCB SCB"));
        assert!(digits_guard_ok(&album));

        input.album_name = Some("   ".to_string());
        assert_eq!(
            donation_meta(&input, "1.8.0", None, "en")
                .expect("valid")
                .album_name,
            None
        );

        input.album_name = Some("IMG_1234567890".to_string());
        let meta = donation_meta(&input, "1.8.0", None, "en").expect("valid");
        let album = meta.album_name.expect("album");
        assert!(album.contains("7890"), "{album:?}");
        assert!(digits_guard_ok(&album));
    }

    #[test]
    fn donation_meta_refuses_empty_or_over_long_text() {
        let mut input = slip();
        input.ocr_text = None;
        assert_eq!(
            donation_meta(&input, "1.8.0", None, "en").unwrap_err(),
            "donation_no_text"
        );
        input.ocr_text = Some(" \n\t ".to_string());
        assert_eq!(
            donation_meta(&input, "1.8.0", None, "en").unwrap_err(),
            "donation_no_text"
        );

        input.ocr_text = Some("a".repeat(8000));
        assert!(donation_meta(&input, "1.8.0", None, "en").is_ok());
        input.ocr_text = Some("a".repeat(8001));
        assert_eq!(
            donation_meta(&input, "1.8.0", None, "en").unwrap_err(),
            "donation_text_too_long"
        );

        input.ocr_text = Some(format!("{}a", "a\n".repeat(199)));
        assert!(donation_meta(&input, "1.8.0", None, "en").is_ok());
        input.ocr_text = Some("a\n".repeat(200));
        assert_eq!(
            donation_meta(&input, "1.8.0", None, "en").unwrap_err(),
            "donation_text_too_long"
        );
    }

    #[test]
    fn donation_meta_refuses_a_bad_bank_or_language() {
        for bad in ["KBank", "scb-app", "", "a".repeat(33).as_str()] {
            let mut input = slip();
            input.guessed_bank = bad.to_string();
            assert_eq!(
                donation_meta(&input, "1.8.0", None, "en").unwrap_err(),
                "donation_bad_bank",
                "{bad:?}"
            );
            input = slip();
            input.chosen_bank = bad.to_string();
            assert_eq!(
                donation_meta(&input, "1.8.0", None, "en").unwrap_err(),
                "donation_bad_bank",
                "{bad:?}"
            );
        }

        assert_eq!(
            donation_meta(&slip(), "1.8.0", None, "fr").unwrap_err(),
            "donation_bad_lang"
        );
    }

    #[test]
    fn donation_meta_never_emits_unmasked_digits() {
        let mut input = slip();
        input.ocr_text = Some(
            "TXN0123456789 ๑๒๓๔๕๖ 016336142312ABC12345\n081 234 5678\nRef 1234 ••• 5678"
                .to_string(),
        );
        input.album_name = Some("IMG_1234567890".to_string());
        let meta = donation_meta(&input, "1.8.0", None, "en").expect("valid");
        assert!(digits_guard_ok(&meta.masked_text), "{:?}", meta.masked_text);
        assert!(
            digits_guard_ok(meta.album_name.as_deref().expect("album")),
            "{:?}",
            meta.album_name
        );
    }

    #[test]
    fn qr_bank_code_is_only_the_three_digit_bank_code() {
        assert_eq!(
            slip_parser::qr_bank_code(BOT_QR_014),
            Some("014".to_string())
        );
        assert_eq!(slip_parser::qr_bank_code(BOT_QR_14), None);
        assert_eq!(slip_parser::qr_bank_code("not a qr"), None);
        assert_eq!(slip_parser::qr_bank_code(""), None);
    }

    fn insert_record(conn: &Connection, id: &str) {
        conn.execute(
            "INSERT INTO records (id, kind, amount_satang, local_date, created_at, updated_at)
             VALUES (?1, 'spending', 12345, '2026-12-01', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')",
            rusqlite::params![id],
        )
        .expect("insert record");
    }

    #[test]
    fn misfiled_slips_reads_corrections_newest_first() {
        let conn = crate::db::init_db(std::path::Path::new(":memory:")).expect("in-memory db");
        insert_record(&conn, "rec_a");
        insert_record(&conn, "rec_b");

        conn.execute(
            "INSERT INTO slips (id, record_id, content_sha256, qr_raw, ocr_text, album_name,
                                detected_bank, parsed_at)
             VALUES ('slip_a', 'rec_a', 'sha-a', ?1, 'โอนเงินสำเร็จ', 'SCB EASY', 'kbank',
                     '2026-12-01T10:00:00Z')",
            rusqlite::params![BOT_QR_014],
        )
        .expect("insert slip a");
        conn.execute(
            "INSERT INTO slips (id, record_id, content_sha256, qr_raw, ocr_text, album_name,
                                detected_bank, parsed_at)
             VALUES ('slip_b', 'rec_b', 'sha-b', NULL, 'Transfer', NULL, 'scb',
                     '2026-11-30T10:00:00Z')",
            [],
        )
        .expect("insert slip b");
        conn.execute(
            "INSERT INTO slip_corrections (record_id, detected_bank, corrected_to, corrected_at)
             VALUES ('rec_a', 'kbank', 'scb', '2026-12-02T08:00:00Z')",
            [],
        )
        .expect("insert correction a");
        conn.execute(
            "INSERT INTO slip_corrections (record_id, detected_bank, corrected_to, corrected_at)
             VALUES ('rec_b', 'scb', 'kbank', '2026-12-01T08:00:00Z')",
            [],
        )
        .expect("insert correction b");

        let slips = misfiled_slips(&conn).expect("read corrections");
        assert_eq!(slips.len(), 2);
        assert_eq!(slips[0].record_id, "rec_a");
        assert_eq!(slips[0].qr_bank_code.as_deref(), Some("014"));
        assert_eq!(slips[0].guessed_bank, "kbank");
        assert_eq!(slips[0].chosen_bank, "scb");
        assert_eq!(slips[0].ocr_text.as_deref(), Some("โอนเงินสำเร็จ"));
        assert_eq!(slips[0].album_name.as_deref(), Some("SCB EASY"));
        assert_eq!(slips[1].record_id, "rec_b");
        assert_eq!(slips[1].qr_bank_code, None);
        assert_eq!(slips[1].guessed_bank, "scb");
        assert_eq!(slips[1].chosen_bank, "kbank");
    }

    #[test]
    fn misfiled_slips_is_empty_without_corrections() {
        let conn = crate::db::init_db(std::path::Path::new(":memory:")).expect("in-memory db");
        assert!(misfiled_slips(&conn).expect("read corrections").is_empty());
    }

    /// Prints the three synthetic slips for the pull request's Verification
    /// section; run with `-- --nocapture`.
    #[test]
    fn print_synthetic_slips() {
        for (name, text, _) in synthetic_slips() {
            println!(
                "=== {name} ===\nINPUT:\n{text}\nMASKED:\n{}\n",
                mask_text(text)
            );
        }
    }
}
