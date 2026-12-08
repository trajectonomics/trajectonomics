//! The JSON form of the engine's values. `from_serde` (the core's reading of a parsed JSON value, which
//! JavaScript's `JSON.parse` agrees with) brings a `serde_json` value into the core; [`to_serde`] writes a
//! core value back. Both are total, so a value the engine holds always has a JSON form.

use serde_json::{Map, Number, Value};

use crate::sync::core::jcs::JsonValue;

/// A core value as a `serde_json` value. A lone surrogate has no UTF-8 form, so it is written as its
/// replacement character. The engine holds none: every value it keeps comes from `serde_json`, which
/// refuses a lone surrogate, so this arm exists only to keep the function total.
pub fn to_serde(value: &JsonValue) -> Value {
    match value {
        JsonValue::Null => Value::Null,
        JsonValue::Bool(flag) => Value::Bool(*flag),
        JsonValue::Int(integer) => Value::Number(Number::from(*integer)),
        JsonValue::Float(float) => Number::from_f64(*float).map_or(Value::Null, Value::Number),
        JsonValue::Str(text) => Value::String(text.clone()),
        JsonValue::IllFormed(units) => Value::String(String::from_utf16_lossy(units)),
        JsonValue::Array(items) => Value::Array(items.iter().map(to_serde).collect()),
        JsonValue::Object(members) => Value::Object(
            members
                .iter()
                .map(|(name, member)| (name.clone(), to_serde(member)))
                .collect::<Map<String, Value>>(),
        ),
    }
}
