//! The oracle of the sync differential (#1419, PR 3; root ADR 0008, layer 5). The `sync-oracle` bin reads
//! one request per line, `{"op": string, "inputs": object}`, and writes the answer of [`answer`] as one JSON
//! line. `packages/sync-core/scripts/fuzz/differential.ts` reads that line with `JSON.parse` and compares it
//! with the TypeScript answer, so [`to_json_line`] only has to write JSON that reads back to the same value.
//! Nothing in this module is compiled into the app: `vectors` and this module need `sync-harness` or a test.

use std::fmt::Write as _;

use super::bytes::{from_hex, length_prefixed, to_hex};
use super::errors::{SyncError, SyncErrorCode};
use super::jcs::{JsonValue, object};
use super::log_envelopes::{Envelope, envelopes_hash, envelopes_valid};
use super::record_plaintext::parse_record;
use super::vectors::{PENDING_OPS, run_case};

/// The answer to one request. The vector ops answer as [`run_case`] does, and a `SyncError` is `{error}`. The two
/// oracle-only ops answer as their TypeScript targets do: `envelopes` and `record-plaintext`. An op this crate does
/// not mirror yet (`PENDING_OPS`) answers `{unmirrored}`: there is nothing to compare, and the driver says so.
pub fn answer(op: &str, inputs: &JsonValue) -> JsonValue {
    answer_with(op, inputs, PENDING_OPS)
}

/// [`answer`] with the pending list named, so a test can reach the unmirrored path while [`PENDING_OPS`] is empty.
pub fn answer_with(op: &str, inputs: &JsonValue, pending: &[&str]) -> JsonValue {
    if pending.contains(&op) {
        return object(vec![("unmirrored", text(op))]);
    }
    match op {
        "envelopes" => envelopes_answer(inputs),
        "record-plaintext" => record_plaintext_answer(inputs),
        _ => run_case(op, inputs),
    }
}

/// `envelopesAnswer` in `packages/sync-core/scripts/fuzz/targets-envelopes.ts`, ported. Valid envelopes answer their
/// hash. Invalid ones answer `valid: false`, and the code of the refusal to hash them.
pub fn envelopes_answer(inputs: &JsonValue) -> JsonValue {
    // `input["envelopes"] ?? []`: a missing list is an empty one, and any other non-array is a broken input.
    let entries: Vec<&JsonValue> = match inputs.get("envelopes") {
        None => Vec::new(),
        Some(JsonValue::Array(items)) => items.iter().collect(),
        Some(_) => panic!("the envelopes input must be an array"),
    };
    if !entries.iter().all(|entry| wire_envelope(entry)) {
        return object(vec![
            ("valid", JsonValue::Bool(false)),
            ("hashError", text("bad-envelope")),
        ]);
    }
    let list = match entries
        .iter()
        .map(|entry| to_envelope(entry))
        .collect::<Result<Vec<Envelope>, SyncError>>()
    {
        Ok(list) => list,
        Err(error) => return error_answer(&error),
    };
    if envelopes_valid(&list) {
        return match envelopes_hash(&list) {
            Ok(hash) => object(vec![
                ("valid", JsonValue::Bool(true)),
                ("hash", text(&to_hex(&hash))),
            ]),
            Err(error) => error_answer(&error),
        };
    }
    object(vec![
        ("valid", JsonValue::Bool(false)),
        ("hashError", text(&hash_error_of(&list))),
    ])
}

/// `record-plaintext`, the oracle's form of `parseRecord(utf8(text))`: the record as JSON, or `{error}` with the
/// code of the refusal.
pub fn record_plaintext_answer(inputs: &JsonValue) -> JsonValue {
    let plaintext = match inputs.get("text") {
        Some(JsonValue::Str(plaintext)) => plaintext,
        _ => panic!("the record-plaintext input `text` must be a string"),
    };
    match parse_record(plaintext.as_bytes()) {
        Ok(record) => object(vec![
            ("ok", JsonValue::Bool(true)),
            ("record", record.to_json()),
        ]),
        Err(error) => error_answer(&error),
    }
}

/// `wireEnvelope`: a recipient the wire takes (non-empty, and length-prefixable) and an epoch the wire takes (a safe
/// integer from 0 to 2^32 − 1). An integer is `Int` here, because the reader keeps a safe integer as one.
fn wire_envelope(entry: &JsonValue) -> bool {
    let recipient = matches!(
        entry.get("recipient"),
        Some(JsonValue::Str(recipient)) if !recipient.is_empty() && length_prefixed(recipient).is_ok()
    );
    let epoch = matches!(
        entry.get("epoch"),
        Some(JsonValue::Int(epoch)) if (0_i64..=4_294_967_295_i64).contains(epoch)
    );
    recipient && epoch
}

/// One envelope of a list that passed [`wire_envelope`]. A sealed value that is not hex is `invalid-input`, as
/// `fromHex` throws it.
fn to_envelope(entry: &JsonValue) -> Result<Envelope, SyncError> {
    let recipient = match entry.get("recipient") {
        Some(JsonValue::Str(recipient)) => recipient.clone(),
        _ => unreachable!("an envelope that passed wire_envelope has a text recipient"),
    };
    let epoch = match entry.get("epoch") {
        Some(JsonValue::Int(epoch)) => *epoch,
        _ => unreachable!("an envelope that passed wire_envelope has an integer epoch"),
    };
    let sealed = match entry.get("sealed") {
        Some(JsonValue::Str(sealed)) => from_hex(sealed)?,
        _ => {
            return Err(SyncError::new(
                SyncErrorCode::InvalidInput,
                "expected an even-length hexadecimal string",
            ));
        }
    };
    Ok(Envelope {
        recipient,
        epoch,
        sealed,
    })
}

/// The code of the refusal to hash an invalid list, or `none` when the hash is taken. `envelopesHash` refuses any
/// invalid list, so an invalid list always answers `invalid-input`.
fn hash_error_of(list: &[Envelope]) -> String {
    match envelopes_hash(list) {
        Ok(_) => "none".to_string(),
        Err(error) => error.code.as_str().to_string(),
    }
}

fn error_answer(error: &SyncError) -> JsonValue {
    object(vec![("error", text(error.code.as_str()))])
}

fn text(value: &str) -> JsonValue {
    JsonValue::Str(value.to_string())
}

/// One answer as one line of JSON. Strings are escaped as `JSON.stringify` escapes them, a lone surrogate
/// is a lowercase `\udxxx` escape, integers are decimal, a finite float is its shortest round-trip form,
/// and a non-finite number is `null`, as `JSON.stringify` writes it.
pub fn to_json_line(value: &JsonValue) -> String {
    let mut out = String::new();
    write_value(value, &mut out);
    out
}

fn write_value(value: &JsonValue, out: &mut String) {
    match value {
        JsonValue::Null => out.push_str("null"),
        JsonValue::Bool(flag) => out.push_str(if *flag { "true" } else { "false" }),
        JsonValue::Int(integer) => {
            let _ = write!(out, "{integer}");
        }
        JsonValue::Float(float) if float.is_finite() => {
            let _ = write!(out, "{float}");
        }
        JsonValue::Float(_) => out.push_str("null"),
        JsonValue::Str(text) => write_string(text, out),
        JsonValue::IllFormed(units) => write_units(units, out),
        JsonValue::Array(items) => {
            out.push('[');
            for (index, item) in items.iter().enumerate() {
                if index > 0 {
                    out.push(',');
                }
                write_value(item, out);
            }
            out.push(']');
        }
        JsonValue::Object(members) => {
            out.push('{');
            for (index, (key, item)) in members.iter().enumerate() {
                if index > 0 {
                    out.push(',');
                }
                write_string(key, out);
                out.push(':');
                write_value(item, out);
            }
            out.push('}');
        }
    }
}

fn write_string(text: &str, out: &mut String) {
    out.push('"');
    for character in text.chars() {
        write_char(character, out);
    }
    out.push('"');
}

/// A string whose UTF-16 form holds lone surrogates: the pairs are written as their characters, and
/// each lone surrogate as an escape.
fn write_units(units: &[u16], out: &mut String) {
    out.push('"');
    for decoded in char::decode_utf16(units.iter().copied()) {
        match decoded {
            Ok(character) => write_char(character, out),
            Err(error) => {
                let _ = write!(out, "\\u{:04x}", error.unpaired_surrogate());
            }
        }
    }
    out.push('"');
}

fn write_char(character: char, out: &mut String) {
    match character {
        '"' => out.push_str("\\\""),
        '\\' => out.push_str("\\\\"),
        '\u{8}' => out.push_str("\\b"),
        '\u{c}' => out.push_str("\\f"),
        '\n' => out.push_str("\\n"),
        '\r' => out.push_str("\\r"),
        '\t' => out.push_str("\\t"),
        other if u32::from(other) < 0x20 => {
            let _ = write!(out, "\\u{:04x}", u32::from(other));
        }
        other => out.push(other),
    }
}

#[cfg(test)]
mod tests {
    use super::super::vectors::parse;
    use super::*;

    fn text(value: &str) -> JsonValue {
        JsonValue::Str(value.to_string())
    }

    #[test]
    fn strings_are_escaped_as_json_stringify_escapes_them() {
        let line = to_json_line(&JsonValue::Array(vec![
            text("a\"b\\c\nd\te\u{1}f\u{7f}g/h\u{2028}"),
            text("é€𝄞"),
        ]));
        assert_eq!(
            line,
            "[\"a\\\"b\\\\c\\nd\\te\\u0001f\u{7f}g/h\u{2028}\",\"é€𝄞\"]"
        );
    }

    #[test]
    fn a_lone_surrogate_is_a_lowercase_escape_and_a_pair_is_its_character() {
        // `a`, a lone high surrogate, `b`, a high-low pair (one character), then a lone low surrogate.
        let units = vec![0x61, 0xd800, 0x62, 0xd800, 0xdc00, 0xdfff];
        let line = to_json_line(&JsonValue::IllFormed(units));
        assert_eq!(line, "\"a\\ud800b𐀀\\udfff\"");
    }

    #[test]
    fn numbers_are_decimal_integers_shortest_floats_and_null_when_not_finite() {
        let line = to_json_line(&JsonValue::Array(vec![
            JsonValue::Int(-9_007_199_254_740_991),
            JsonValue::Float(0.1),
            JsonValue::Float(f64::INFINITY),
            JsonValue::Float(f64::NAN),
            JsonValue::Null,
            JsonValue::Bool(true),
        ]));
        assert_eq!(line, "[-9007199254740991,0.1,null,null,null,true]");
    }

    #[test]
    fn the_line_reads_back_to_the_same_value_with_the_reader_the_harness_uses() {
        let value = JsonValue::Object(vec![
            ("name".to_string(), text("x\u{0}\"y\"")),
            ("bad".to_string(), JsonValue::IllFormed(vec![0xdc00, 0x41])),
            (
                "list".to_string(),
                JsonValue::Array(vec![JsonValue::Int(3), JsonValue::Float(-0.5)]),
            ),
        ]);
        let back = parse(&to_json_line(&value)).expect("the writer's line parses");
        assert_eq!(to_json_line(&back), to_json_line(&value));
    }

    fn inputs(text: &str) -> JsonValue {
        parse(text).expect("the test's inputs parse")
    }

    fn member<'a>(value: &'a JsonValue, name: &str) -> &'a JsonValue {
        value.get(name).unwrap_or_else(|| panic!("`{name}` is present"))
    }

    #[test]
    fn a_handled_op_answers_as_run_case_answers() {
        let given = inputs(r#"{"name":"identity"}"#);
        assert_eq!(answer("label", &given), run_case("label", &given));
        assert_eq!(
            answer_with("label", &given, &[]),
            run_case("label", &given)
        );
    }

    #[test]
    fn a_pending_op_answers_unmirrored_and_nothing_else() {
        let given = inputs(r#"{"name":"identity"}"#);
        let expected = object(vec![("unmirrored", text("share-record"))]);
        assert_eq!(
            answer_with("share-record", &given, &["share-record"]),
            expected
        );
        // The pending check comes first, even for an op the oracle handles itself.
        assert_eq!(
            answer_with("envelopes", &given, &["envelopes"]),
            object(vec![("unmirrored", text("envelopes"))])
        );
    }

    #[test]
    fn a_valid_envelope_list_answers_its_hash() {
        let sealed = "ab".repeat(113);
        let given = inputs(&format!(
            r#"{{"envelopes":[{{"recipient":"acc-ana","epoch":1,"sealed":"{sealed}"}}]}}"#
        ));
        let want = envelopes_hash(&[Envelope {
            recipient: "acc-ana".to_string(),
            epoch: 1,
            sealed: vec![0xab; 113],
        }])
        .unwrap();
        let reply = envelopes_answer(&given);
        assert_eq!(member(&reply, "valid"), &JsonValue::Bool(true));
        assert_eq!(member(&reply, "hash"), &text(&to_hex(&want)));
        assert_eq!(answer("envelopes", &given), reply);
        // A missing list is an empty one, which hashes as the empty list does.
        let empty = envelopes_answer(&inputs("{}"));
        assert_eq!(member(&empty, "valid"), &JsonValue::Bool(true));
        assert_eq!(
            member(&empty, "hash"),
            &text(&to_hex(&envelopes_hash(&[]).unwrap()))
        );
    }

    #[test]
    fn a_list_with_a_non_envelope_entry_answers_bad_envelope() {
        for given in [
            r#"{"envelopes":[{"recipient":"","epoch":1,"sealed":"00"}]}"#,
            r#"{"envelopes":[{"epoch":1,"sealed":"00"}]}"#,
            r#"{"envelopes":[{"recipient":"acc-ana","epoch":1.5,"sealed":"00"}]}"#,
            r#"{"envelopes":[{"recipient":"acc-ana","epoch":-1,"sealed":"00"}]}"#,
            r#"{"envelopes":[{"recipient":"acc-ana","epoch":4294967296,"sealed":"00"}]}"#,
        ] {
            let reply = envelopes_answer(&inputs(given));
            assert_eq!(member(&reply, "valid"), &JsonValue::Bool(false), "{given}");
            assert_eq!(
                member(&reply, "hashError"),
                &text("bad-envelope"),
                "{given}"
            );
        }
    }

    #[test]
    fn envelopes_that_cannot_be_hashed_name_the_hash_refusal() {
        // A duplicate (recipient, epoch): every entry is a wire envelope, so the list reaches the hash.
        let duplicate = r#"{"envelopes":[
            {"recipient":"acc-ana","epoch":1,"sealed":"00"},
            {"recipient":"acc-ana","epoch":1,"sealed":"11"}
        ]}"#;
        let reply = envelopes_answer(&inputs(duplicate));
        assert_eq!(member(&reply, "valid"), &JsonValue::Bool(false));
        assert_eq!(member(&reply, "hashError"), &text("invalid-input"));
        // A sealed value of the wrong length is invalid for the same reason.
        let short = r#"{"envelopes":[{"recipient":"acc-ana","epoch":1,"sealed":"00"}]}"#;
        let reply = envelopes_answer(&inputs(short));
        assert_eq!(member(&reply, "hashError"), &text("invalid-input"));
    }

    #[test]
    fn envelopes_with_a_sealed_value_that_is_not_hex_answer_the_error() {
        let given = r#"{"envelopes":[{"recipient":"acc-ana","epoch":1,"sealed":"zz"}]}"#;
        assert_eq!(
            envelopes_answer(&inputs(given)),
            object(vec![("error", text("invalid-input"))])
        );
    }

    #[test]
    fn a_valid_record_plaintext_answers_the_record() {
        let record =
            r#"{"device":"dev-1","fields":{},"id":"acct-cash","type":"account","v":1}"#;
        let given = inputs(&format!(r#"{{"text":{record:?}}}"#));
        let reply = record_plaintext_answer(&given);
        assert_eq!(member(&reply, "ok"), &JsonValue::Bool(true));
        let record = member(&reply, "record");
        assert_eq!(member(record, "type"), &text("account"));
        assert_eq!(member(record, "id"), &text("acct-cash"));
        assert_eq!(member(record, "device"), &text("dev-1"));
        assert_eq!(member(record, "v"), &JsonValue::Int(1));
        assert_eq!(answer("record-plaintext", &given), reply);
    }

    #[test]
    fn a_refused_record_plaintext_answers_its_error_code() {
        for given in [
            r#"{"text":"not json"}"#,
            r#"{"text":"{}"}"#,
            r#"{"text":"{\"device\":\"d\",\"fields\":{},\"id\":\"i\",\"type\":\"t\",\"v\":2}"}"#,
        ] {
            assert_eq!(
                record_plaintext_answer(&inputs(given)),
                object(vec![("error", text("invalid-plaintext"))]),
                "{given}"
            );
        }
    }

    #[test]
    #[should_panic(expected = "an envelope that passed wire_envelope has a text recipient")]
    fn to_envelope_requires_the_recipient_wire_envelope_checked() {
        let entry = inputs(r#"{"epoch":1,"sealed":"00"}"#);
        let _ = to_envelope(&entry);
    }

    #[test]
    #[should_panic(expected = "an envelope that passed wire_envelope has an integer epoch")]
    fn to_envelope_requires_the_integer_epoch_wire_envelope_checked() {
        let entry = inputs(r#"{"recipient":"acc-ana","epoch":"1","sealed":"00"}"#);
        let _ = to_envelope(&entry);
    }

    #[test]
    fn to_envelope_refuses_a_sealed_value_that_is_not_present_text_or_hex() {
        // The oracle's sealed values are hex (`from_hex`), as `hexEnvelopes` writes them.
        for given in [
            r#"{"recipient":"acc-ana","epoch":1}"#,
            r#"{"recipient":"acc-ana","epoch":1,"sealed":7}"#,
            r#"{"recipient":"acc-ana","epoch":1,"sealed":"zz"}"#,
            r#"{"recipient":"acc-ana","epoch":1,"sealed":"0"}"#,
        ] {
            let error = to_envelope(&inputs(given)).unwrap_err();
            assert_eq!(error.code, SyncErrorCode::InvalidInput, "{given}");
        }
    }
}
