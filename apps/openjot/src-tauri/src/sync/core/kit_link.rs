//! The printed kit's link (ported from `packages/sync-core/src/kit-link.ts`; ADR 0012, decision 3):
//! `trajectonomics-kit:v1?a=<owner>&i=<kit_id>&k=<kit_key_b64url>`, with `&r=<relay>` only when the
//! relay is not the default. A custom scheme keeps a never-expiring kit key out of browser history, and a
//! parser refuses every link a device would not write, so a hostile link is one more `invalid-input`.

use std::fmt;

use zeroize::Zeroizing;

use super::base64url::to_base64url;
use super::bytes::expect_length;
use super::errors::SyncError;
use super::invite_link::{DEFAULT_RELAY, decode_once, encode_uri_component, key_of, refuse};
use super::jcs::JsText;
use super::log_entry::hex_text_of_length;
use super::relay_origin::is_relay_origin;
use super::wire_fields::is_account_id;

/// The prefix every kit link starts with.
const KIT_PREFIX: &str = "trajectonomics-kit:v1?";

/// The keys a kit link may hold: `a`, `i` and `k` once each, `r` at most once.
const KIT_KEYS: [&str; 4] = ["a", "i", "k", "r"];

/// A kit link as a device reads it. The kit key is wiped when dropped, and `Debug` never prints it.
#[derive(Clone, PartialEq, Eq)]
pub struct KitLink {
    pub owner: String,
    pub kit_id: String,
    pub kit_key: Zeroizing<Vec<u8>>,
    pub relay: Option<String>,
}

impl fmt::Debug for KitLink {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("KitLink")
            .field("owner", &self.owner)
            .field("kit_id", &self.kit_id)
            .field("relay", &self.relay)
            .finish_non_exhaustive()
    }
}

/// Writes a kit link (`formatKitLink`): `a`, `i` and `k` in that order, then `r` only when the relay is
/// not the default. Its inputs must be exactly what [`parse_kit_link`] accepts, or the call is
/// `invalid-input`.
pub fn format_kit_link(
    owner: &str,
    kit_id: &str,
    kit_key: &[u8],
    relay: Option<&str>,
) -> Result<String, SyncError> {
    if !is_account_id(owner) {
        return Err(refuse("an owner is an account id"));
    }
    if hex_text_of_length(JsText::Text(kit_id), 16).is_none() {
        return Err(refuse("a kit id is 32 lowercase hex characters"));
    }
    expect_length("kit key", kit_key, 32)?;
    let relay = relay.filter(|relay| *relay != DEFAULT_RELAY);
    if relay.is_some_and(|relay| !is_relay_origin(relay)) {
        return Err(refuse("a relay is a canonical origin"));
    }
    let mut parts = vec![
        format!("a={}", encode_uri_component(owner)),
        format!("i={kit_id}"),
        format!("k={}", to_base64url(kit_key)),
    ];
    if let Some(relay) = relay {
        parts.push(format!("r={}", encode_uri_component(relay)));
    }
    Ok(format!("{KIT_PREFIX}{}", parts.join("&")))
}

/// Reads a kit link (`parseKitLink`). The text must start with the kit prefix; `a`, `i` and `k` must
/// appear once, `r` at most once, and no other key may appear. Every refusal is `invalid-input`.
pub fn parse_kit_link(text: &str) -> Result<KitLink, SyncError> {
    let Some(query) = text.strip_prefix(KIT_PREFIX) else {
        return Err(refuse("a kit link starts with the kit prefix"));
    };
    let fields = fields_of(query)?;
    let owner = decode_once(required(&fields, "a")?, "a")?;
    if !is_account_id(&owner) {
        return Err(refuse("a is an account id"));
    }
    let kit_id = required(&fields, "i")?;
    if hex_text_of_length(JsText::Text(kit_id), 16).is_none() {
        return Err(refuse("i is 32 lowercase hex characters"));
    }
    let kit_key = Zeroizing::new(key_of(required(&fields, "k")?, "k")?);
    let relay = match value_of(&fields, "r") {
        None => None,
        Some(named) => {
            let relay = decode_once(named, "r")?;
            if relay == DEFAULT_RELAY || !is_relay_origin(&relay) {
                return Err(refuse(
                    "r is a canonical relay origin other than the default",
                ));
            }
            Some(relay)
        }
    };
    Ok(KitLink {
        owner,
        kit_id: kit_id.to_string(),
        kit_key,
        relay,
    })
}

/// The fields of a query, each key once and only a known key, or a refusal (`fieldsOf`).
fn fields_of(query: &str) -> Result<Vec<(&str, &str)>, SyncError> {
    let mut fields: Vec<(&str, &str)> = Vec::new();
    for part in query.split('&') {
        let Some((key, value)) = part.split_once('=') else {
            return Err(refuse(
                "a kit link holds a, i and k once each, r at most once, and no other key",
            ));
        };
        if !KIT_KEYS.contains(&key) || fields.iter().any(|(name, _)| *name == key) {
            return Err(refuse(
                "a kit link holds a, i and k once each, r at most once, and no other key",
            ));
        }
        fields.push((key, value));
    }
    Ok(fields)
}

fn value_of<'a>(fields: &[(&str, &'a str)], key: &str) -> Option<&'a str> {
    fields
        .iter()
        .find(|(name, _)| *name == key)
        .map(|(_, value)| *value)
}

fn required<'a>(fields: &[(&str, &'a str)], key: &str) -> Result<&'a str, SyncError> {
    value_of(fields, key).ok_or_else(|| refuse(&format!("a kit link is missing {key}")))
}
