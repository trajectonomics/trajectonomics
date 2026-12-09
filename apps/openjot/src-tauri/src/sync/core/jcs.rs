//! RFC 8785 (JCS) canonical JSON for the subset ADR 0003 decision 4 allows (ported from
//! `packages/sync-core/src/jcs.ts`). It is a short function over this crate's own JSON value, not
//! a crate: integers within ±(2^53 − 1), no floats, and object keys sorted by UTF-16 code units,
//! which is what RFC 8785 specifies and what JavaScript's default sort compares. UTF-8 byte order
//! differs from it for characters above U+FFFF, so the order is tested on such keys.

use super::errors::{SyncError, SyncErrorCode};

/// The largest integer a canonical JSON value holds, 2^53 − 1 (ADR 0003, decision 4).
pub const MAX_SAFE_INTEGER: i64 = (1 << 53) - 1;

/// The deepest a value may nest arrays and objects, the outermost container being level 1 (ADR 0010, decision 1).
/// A container at level 65 is refused, even an empty one, before anything inside it is read. The same limit as
/// `MAX_JSON_DEPTH` in `packages/sync-core/src/jcs.ts`.
pub const MAX_JSON_DEPTH: usize = 64;

/// An object's members in the order they were read. [`canonicalize`] sorts them.
pub type JsonObject = Vec<(String, JsonValue)>;

/// A JSON value. `Float` and `IllFormed` exist so that a value outside the JCS subset can be
/// represented and then refused, as the TypeScript `canonicalize` refuses it.
#[derive(Clone, Debug, PartialEq)]
pub enum JsonValue {
    Null,
    Bool(bool),
    /// An integer. [`canonicalize`] refuses one outside ±(2^53 − 1).
    Int(i64),
    /// A number that is not an integer, or not finite. [`canonicalize`] refuses it.
    Float(f64),
    Str(String),
    /// A string whose UTF-16 form holds a lone surrogate, as the code units JavaScript keeps. It
    /// has no UTF-8 form, so JCS refuses it, and a length check counts its code units, as
    /// TypeScript does (see [`text_of`]).
    IllFormed(Vec<u16>),
    Array(Vec<JsonValue>),
    Object(JsonObject),
}

impl JsonValue {
    /// The member named `key` of an object, or `None` for a missing member or a non-object. A key
    /// repeated in the object reads as its last value, as `JSON.parse` reads it.
    pub fn get(&self, key: &str) -> Option<&JsonValue> {
        match self {
            Self::Object(members) => members
                .iter()
                .rev()
                .find(|(name, _)| name == key)
                .map(|(_, value)| value),
            _ => None,
        }
    }
}

/// The JSON number a float reads as: an integer when it is one within the safe range, else a
/// `Float`. JavaScript has one number type, so `1.0` and `1` are the same value there.
pub fn number(value: f64) -> JsonValue {
    if value.fract() == 0.0 && value.abs() <= MAX_SAFE_INTEGER as f64 {
        JsonValue::Int(value as i64)
    } else {
        JsonValue::Float(value)
    }
}

/// A JavaScript string read from JSON: well-formed text, or the code units of a string with a lone
/// surrogate. `typeof` calls both a string, so a type check accepts either, and only a content check
/// tells them apart.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum JsText<'a> {
    Text(&'a str),
    IllFormed(&'a [u16]),
}

impl<'a> JsText<'a> {
    /// The text when it is well formed. An ill-formed string equals no well-formed one.
    pub fn as_str(self) -> Option<&'a str> {
        match self {
            Self::Text(text) => Some(text),
            Self::IllFormed(_) => None,
        }
    }

    /// The string's length in UTF-16 code units, which is what JavaScript's `length` counts.
    pub fn utf16_len(self) -> usize {
        match self {
            Self::Text(text) => text.encode_utf16().count(),
            Self::IllFormed(units) => units.len(),
        }
    }
}

/// The text of a JSON value that is a string, or `None` for any other value (`typeof v === "string"`).
pub fn text_of(value: &JsonValue) -> Option<JsText<'_>> {
    match value {
        JsonValue::Str(text) => Some(JsText::Text(text)),
        JsonValue::IllFormed(units) => Some(JsText::IllFormed(units)),
        _ => None,
    }
}

/// The f64 JavaScript sees for a JSON number (what `JSON.parse` produces, and so what a check such
/// as `Number.isInteger` tests), or `None` for a value that is not a number. `1.0` and `1e2` are
/// the integers 1 and 100, `-0` is the integer 0, and a magnitude above 2^53 rounds to the nearest
/// `f64`, so a check on this value is the TypeScript check on the same input.
pub fn js_number(value: &JsonValue) -> Option<f64> {
    match value {
        JsonValue::Int(integer) => Some(*integer as f64),
        JsonValue::Float(float) => Some(*float),
        _ => None,
    }
}

/// `Number.isInteger`: a finite number with no fractional part.
pub fn is_integer(number: f64) -> bool {
    number.is_finite() && number.fract() == 0.0
}

/// `Number.isSafeInteger`: an integer of magnitude at most 2^53 − 1.
pub fn is_safe_integer(number: f64) -> bool {
    is_integer(number) && number.abs() <= MAX_SAFE_INTEGER as f64
}

/// A JSON number that `typeof v === "number" && Number.isSafeInteger(v) && v >= 0` accepts, as an
/// `i64` (so `-0` is `0`). Anything else is `None`.
pub fn safe_natural(value: &JsonValue) -> Option<i64> {
    js_number(value)
        .filter(|number| is_safe_integer(*number) && *number >= 0.0)
        .map(|number| number as i64)
}

/// A JSON number that `Number.isSafeInteger` accepts, as an `i64`. Anything else is `None`.
pub fn safe_integer(value: &JsonValue) -> Option<i64> {
    js_number(value)
        .filter(|number| is_safe_integer(*number))
        .map(|number| number as i64)
}

/// JavaScript truthiness of a JSON value. A missing value (`undefined`) is falsy, as are `null`,
/// `false`, zero, `NaN` and the empty string.
pub fn truthy(value: Option<&JsonValue>) -> bool {
    match value {
        None | Some(JsonValue::Null) => false,
        Some(JsonValue::Bool(flag)) => *flag,
        Some(JsonValue::Int(integer)) => *integer != 0,
        Some(JsonValue::Float(float)) => *float != 0.0 && !float.is_nan(),
        Some(JsonValue::Str(text)) => !text.is_empty(),
        Some(JsonValue::IllFormed(_) | JsonValue::Array(_) | JsonValue::Object(_)) => true,
    }
}

/// Builds an object from its members, in the order given.
pub fn object(members: Vec<(&str, JsonValue)>) -> JsonValue {
    JsonValue::Object(
        members
            .into_iter()
            .map(|(key, value)| (key.to_string(), value))
            .collect(),
    )
}

/// RFC 8785 canonical JSON for the subset above. A float, an unsafe integer, a string with a lone
/// surrogate, or an object with a repeated key has no canonical form here, so each returns
/// `invalid-json-value`. So does a value nested past [`MAX_JSON_DEPTH`], which is checked before the
/// walk descends into it. The error never repeats the rejected value, because a value can be an
/// amount.
pub fn canonicalize(value: &JsonValue) -> Result<String, SyncError> {
    let mut out = String::new();
    write_value(value, &mut out, 0)?;
    Ok(out)
}

fn refuse(message: &str) -> SyncError {
    SyncError::new(SyncErrorCode::InvalidJsonValue, message)
}

/// The level of a container that `enclosing` arrays and objects hold. A level past [`MAX_JSON_DEPTH`] is refused
/// before anything inside the container is written, so the depth of a value never sets the stack's limit.
fn level_below(enclosing: usize) -> Result<usize, SyncError> {
    let level = enclosing + 1;
    if level > MAX_JSON_DEPTH {
        return Err(refuse("a value nests deeper than 64 levels, which JCS refuses"));
    }
    Ok(level)
}

/// Writes one value. `enclosing` counts the arrays and objects that hold it.
fn write_value(value: &JsonValue, out: &mut String, enclosing: usize) -> Result<(), SyncError> {
    match value {
        JsonValue::Null => out.push_str("null"),
        JsonValue::Bool(true) => out.push_str("true"),
        JsonValue::Bool(false) => out.push_str("false"),
        JsonValue::Int(number) => {
            if number.unsigned_abs() > MAX_SAFE_INTEGER.unsigned_abs() {
                return Err(refuse("JCS allows safe integers only"));
            }
            out.push_str(&number.to_string());
        }
        JsonValue::Float(_) => return Err(refuse("JCS allows integers only")),
        JsonValue::IllFormed(_) => {
            return Err(refuse("a string has a lone surrogate, which JCS refuses"));
        }
        JsonValue::Str(text) => write_string(text, out),
        JsonValue::Array(items) => {
            let level = level_below(enclosing)?;
            out.push('[');
            for (index, item) in items.iter().enumerate() {
                if index > 0 {
                    out.push(',');
                }
                write_value(item, out, level)?;
            }
            out.push(']');
        }
        JsonValue::Object(members) => write_object(members, out, enclosing)?,
    }
    Ok(())
}

fn write_object(members: &JsonObject, out: &mut String, enclosing: usize) -> Result<(), SyncError> {
    let level = level_below(enclosing)?;
    let mut sorted: Vec<&(String, JsonValue)> = members.iter().collect();
    sorted.sort_by(|a, b| a.0.encode_utf16().cmp(b.0.encode_utf16()));
    out.push('{');
    let mut previous: Option<&str> = None;
    for (index, (key, value)) in sorted
        .iter()
        .map(|member| (&member.0, &member.1))
        .enumerate()
    {
        if previous == Some(key.as_str()) {
            return Err(refuse("an object key appears twice"));
        }
        if index > 0 {
            out.push(',');
        }
        write_string(key, out);
        out.push(':');
        write_value(value, out, level)?;
        previous = Some(key.as_str());
    }
    out.push('}');
    Ok(())
}

/// A string in JSON's escaping, which is what `JSON.stringify` writes: `"` and `\` are escaped,
/// the controls U+0000..U+001F as `\b \t \n \f \r` or as `\u00xx` in lowercase, and everything
/// else, including U+2028 and U+007F, as itself.
fn write_string(text: &str, out: &mut String) {
    out.push('"');
    for character in text.chars() {
        match character {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\u{08}' => out.push_str("\\b"),
            '\u{09}' => out.push_str("\\t"),
            '\u{0a}' => out.push_str("\\n"),
            '\u{0c}' => out.push_str("\\f"),
            '\u{0d}' => out.push_str("\\r"),
            control if u32::from(control) < 0x20 => {
                out.push_str(&format!("\\u{:04x}", u32::from(control)));
            }
            other => out.push(other),
        }
    }
    out.push('"');
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(value: &str) -> JsonValue {
        JsonValue::Str(value.to_string())
    }

    #[test]
    fn canonicalizes_64_levels_and_refuses_level_65_even_when_empty() {
        let arrays = |depth: usize| {
            (1..depth).fold(JsonValue::Array(Vec::new()), |value, _| {
                JsonValue::Array(vec![value])
            })
        };
        assert_eq!(
            canonicalize(&arrays(64)).unwrap(),
            format!("{}{}", "[".repeat(64), "]".repeat(64))
        );
        assert_eq!(
            canonicalize(&arrays(65)).unwrap_err().code,
            SyncErrorCode::InvalidJsonValue
        );
        let objects_at_65 = (1..65).fold(JsonValue::Object(Vec::new()), |value, _| {
            object(vec![("a", value)])
        });
        assert_eq!(
            canonicalize(&objects_at_65).unwrap_err().code,
            SyncErrorCode::InvalidJsonValue
        );
    }

    #[test]
    fn writes_null_booleans_strings_and_integers() {
        assert_eq!(canonicalize(&JsonValue::Null).unwrap(), "null");
        assert_eq!(canonicalize(&JsonValue::Bool(true)).unwrap(), "true");
        assert_eq!(canonicalize(&JsonValue::Bool(false)).unwrap(), "false");
        assert_eq!(canonicalize(&text("a\"b")).unwrap(), r#""a\"b""#);
        assert_eq!(canonicalize(&JsonValue::Int(-42)).unwrap(), "-42");
        assert_eq!(canonicalize(&JsonValue::Int(0)).unwrap(), "0");
    }

    #[test]
    fn escapes_controls_as_json_stringify_does() {
        let controls = "\u{08}\u{09}\u{0a}\u{0c}\u{0d}\u{01}\u{1f}\\\u{7f}\u{2028}";
        assert_eq!(
            canonicalize(&text(controls)).unwrap(),
            "\"\\b\\t\\n\\f\\r\\u0001\\u001f\\\\\u{7f}\u{2028}\""
        );
    }

    #[test]
    fn sorts_object_keys_by_utf16_code_units_not_by_code_point() {
        // U+10000 is D800 DC00 in UTF-16, which sorts before U+FFFD. In UTF-8 it sorts after.
        let members = object(vec![
            ("\u{fffd}", JsonValue::Int(1)),
            ("\u{10000}", JsonValue::Int(2)),
        ]);
        assert_eq!(
            canonicalize(&members).unwrap(),
            "{\"\u{10000}\":2,\"\u{fffd}\":1}"
        );
    }

    #[test]
    fn writes_nested_arrays_and_objects_with_no_whitespace() {
        let value = object(vec![
            (
                "b",
                JsonValue::Array(vec![JsonValue::Int(1), JsonValue::Null]),
            ),
            (
                "a",
                object(vec![("y", JsonValue::Bool(false)), ("x", text("v"))]),
            ),
        ]);
        assert_eq!(
            canonicalize(&value).unwrap(),
            r#"{"a":{"x":"v","y":false},"b":[1,null]}"#
        );
        assert_eq!(canonicalize(&JsonValue::Array(vec![])).unwrap(), "[]");
        assert_eq!(canonicalize(&JsonValue::Object(vec![])).unwrap(), "{}");
    }

    #[test]
    fn refuses_a_float_and_an_unsafe_integer() {
        let float = canonicalize(&JsonValue::Float(0.5)).unwrap_err();
        assert_eq!(float.code, SyncErrorCode::InvalidJsonValue);
        let unsafe_int = canonicalize(&JsonValue::Int(MAX_SAFE_INTEGER + 1)).unwrap_err();
        assert_eq!(unsafe_int.code, SyncErrorCode::InvalidJsonValue);
        let negative_unsafe = canonicalize(&JsonValue::Int(-(MAX_SAFE_INTEGER + 1))).unwrap_err();
        assert_eq!(negative_unsafe.code, SyncErrorCode::InvalidJsonValue);
        assert_eq!(
            canonicalize(&JsonValue::Int(MAX_SAFE_INTEGER)).unwrap(),
            "9007199254740991"
        );
        assert_eq!(
            canonicalize(&JsonValue::Int(-MAX_SAFE_INTEGER)).unwrap(),
            "-9007199254740991"
        );
    }

    #[test]
    fn refuses_a_lone_surrogate_string_and_a_repeated_key() {
        assert_eq!(
            canonicalize(&JsonValue::IllFormed(vec![0xd800]))
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidJsonValue
        );
        let repeated = JsonValue::Object(vec![
            ("k".to_string(), JsonValue::Int(1)),
            ("k".to_string(), JsonValue::Int(2)),
        ]);
        assert_eq!(
            canonicalize(&repeated).unwrap_err().code,
            SyncErrorCode::InvalidJsonValue
        );
        let nested_float = object(vec![("a", JsonValue::Array(vec![JsonValue::Float(1.5)]))]);
        assert_eq!(
            canonicalize(&nested_float).unwrap_err().code,
            SyncErrorCode::InvalidJsonValue
        );
    }

    #[test]
    fn a_repeated_key_reads_as_its_last_value_as_json_parse_reads_it() {
        let repeated = JsonValue::Object(vec![
            ("k".to_string(), JsonValue::Int(1)),
            ("k".to_string(), JsonValue::Int(2)),
        ]);
        assert_eq!(repeated.get("k"), Some(&JsonValue::Int(2)));
        assert_eq!(repeated.get("missing"), None);
    }

    #[test]
    fn number_reads_an_integral_float_in_the_safe_range_as_an_integer() {
        assert_eq!(number(3.0), JsonValue::Int(3));
        assert_eq!(number(-0.0), JsonValue::Int(0));
        assert_eq!(number(0.5), JsonValue::Float(0.5));
        assert_eq!(number(1e300), JsonValue::Float(1e300));
        assert_eq!(number(f64::INFINITY), JsonValue::Float(f64::INFINITY));
        assert!(matches!(number(f64::NAN), JsonValue::Float(_)));
    }

    #[test]
    fn get_reads_a_member_of_an_object_and_is_none_otherwise() {
        let value = object(vec![("a", JsonValue::Int(1))]);
        assert_eq!(value.get("a"), Some(&JsonValue::Int(1)));
        assert_eq!(value.get("b"), None);
        assert_eq!(JsonValue::Int(1).get("a"), None);
    }
}
