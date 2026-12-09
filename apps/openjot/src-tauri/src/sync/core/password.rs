//! Argon2id parameters and the stretching of a sync password (ported from
//! `packages/sync-core/src/password.ts`; ADR 0003, decisions 2, 5 and 7). A stored parameter set
//! comes from a relay, so every check here refuses it as `argon2-params` before any memory is
//! allocated: a relay cannot make a device hang by inflating the cost.

use argon2::{Algorithm, Argon2, Params, Version};
use unicode_normalization::UnicodeNormalization;
use zeroize::Zeroizing;

use super::errors::{SyncError, SyncErrorCode};
use super::jcs::{JsonValue, MAX_SAFE_INTEGER};

/// Argon2id parameters as stored with a password wrap: `m` is memory in KiB, `t` is passes and `p`
/// is lanes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Argon2Params {
    pub m: i64,
    pub t: i64,
    pub p: i64,
}

/// Suite 1: 64 MiB, 3 passes, 1 lane. A wrap is never written with less.
pub const SUITE_1_ARGON2: Argon2Params = Argon2Params {
    m: 65536,
    t: 3,
    p: 1,
};
/// The salt length of a password wrap.
pub const ARGON2_SALT_BYTES: usize = 16;
/// The length of the key Argon2id produces.
pub const ARGON2_OUTPUT_BYTES: usize = 32;

/// The ceilings a device accepts in stored parameters: 1 GiB of memory, 10 passes, 16 lanes.
const MAX_MEMORY_KIB: i64 = 1024 * 1024;
const MAX_PASSES: i64 = 10;
const MAX_LANES: i64 = 16;

/// The form a password wrap's AAD carries: `m:t:p`, with no padding and no other separator.
pub fn encode_argon2_params(params: &Argon2Params) -> String {
    format!("{}:{}:{}", params.m, params.t, params.p)
}

/// The parameters a stored wrap carries, read from its `argon2` member. The member must be an
/// object whose `m`, `t` and `p` are integers. Anything else is `argon2-params`, as the TypeScript
/// shape check makes it.
pub fn argon2_from_json(value: Option<&JsonValue>) -> Result<Argon2Params, SyncError> {
    let Some(params @ JsonValue::Object(_)) = value else {
        return Err(argon2_error("Argon2id parameters are not an object"));
    };
    let member = |name: &str| match params.get(name) {
        Some(JsonValue::Int(number)) => Ok(*number),
        _ => Err(argon2_error("Argon2id m, t and p must be integers")),
    };
    Ok(Argon2Params {
        m: member("m")?,
        t: member("t")?,
        p: member("p")?,
    })
}

/// Refuses parameters outside the ranges a device can use: each of `m`, `t` and `p` a positive
/// safe integer, at most 1 GiB of memory, 10 passes and 16 lanes.
pub fn check_argon2_params(params: &Argon2Params) -> Result<(), SyncError> {
    for (name, value) in [("m", params.m), ("t", params.t), ("p", params.p)] {
        if value < 1 || value > MAX_SAFE_INTEGER {
            return Err(argon2_error(&format!(
                "Argon2id {name} must be a positive integer"
            )));
        }
    }
    if params.m > MAX_MEMORY_KIB {
        return Err(argon2_error("Argon2id memory is above 1 GiB"));
    }
    if params.t > MAX_PASSES {
        return Err(argon2_error("Argon2id passes are above 10"));
    }
    if params.p > MAX_LANES {
        return Err(argon2_error("Argon2id lanes are above 16"));
    }
    Ok(())
}

/// Refuses parameters a new wrap may not use: below suite 1's, or outside a device's ceilings. A
/// device never writes a cheaper wrap than suite 1.
pub fn check_wrap_params(params: &Argon2Params) -> Result<(), SyncError> {
    check_argon2_params(params)?;
    if params.m < SUITE_1_ARGON2.m || params.t < SUITE_1_ARGON2.t || params.p < SUITE_1_ARGON2.p {
        return Err(argon2_error("Argon2id parameters are below suite 1"));
    }
    Ok(())
}

/// The parameters a device uses for a stored wrap: a value below suite 1's is raised to it, and a
/// value outside a ceiling is refused first.
pub fn clamp_argon2_params(params: &Argon2Params) -> Result<Argon2Params, SyncError> {
    check_argon2_params(params)?;
    Ok(Argon2Params {
        m: params.m.max(SUITE_1_ARGON2.m),
        t: params.t.max(SUITE_1_ARGON2.t),
        p: params.p.max(SUITE_1_ARGON2.p),
    })
}

/// Stretches a sync password into a 32-byte wrap key with Argon2id. The password is normalised to
/// NFC and then encoded as UTF-8, so one person's password typed on two keyboards gives one key
/// (ADR 0003, decision 7). Memory below 8 KiB per lane is refused before Argon2id runs.
pub fn derive_argon2_key(
    password: &str,
    salt: &[u8],
    params: &Argon2Params,
) -> Result<Zeroizing<Vec<u8>>, SyncError> {
    let enough_memory = params
        .p
        .checked_mul(8)
        .is_some_and(|minimum| params.m >= minimum);
    if !enough_memory {
        return Err(argon2_error("Argon2id memory is below 8 KiB per lane"));
    }
    // NFC grows UTF-8 by at most three times, so the buffer never reallocates and leaves no
    // partial copy of the password behind; it is wiped when dropped.
    let mut normalized = Zeroizing::new(String::with_capacity(password.len().saturating_mul(3)));
    normalized.extend(password.nfc());
    let cost = Params::new(
        cost_u32(params.m)?,
        cost_u32(params.t)?,
        cost_u32(params.p)?,
        Some(ARGON2_OUTPUT_BYTES),
    )
    .map_err(|_| argon2_error("Argon2id parameters are not usable"))?;
    let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, cost);
    let mut key = Zeroizing::new(vec![0u8; ARGON2_OUTPUT_BYTES]);
    argon2
        .hash_password_into(normalized.as_bytes(), salt, &mut key)
        .map_err(|_| argon2_error("Argon2id could not derive a key from these inputs"))?;
    Ok(key)
}

fn cost_u32(value: i64) -> Result<u32, SyncError> {
    u32::try_from(value).map_err(|_| argon2_error("an Argon2id parameter is out of range"))
}

pub(crate) fn argon2_error(message: &str) -> SyncError {
    SyncError::new(SyncErrorCode::Argon2Params, message)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SMALL: Argon2Params = Argon2Params {
        m: 8192,
        t: 1,
        p: 1,
    };

    fn code(result: Result<(), SyncError>) -> Option<SyncErrorCode> {
        result.err().map(|error| error.code)
    }

    #[test]
    fn suite_1_is_64_mib_3_passes_and_1_lane() {
        assert_eq!(
            SUITE_1_ARGON2,
            Argon2Params {
                m: 65536,
                t: 3,
                p: 1
            }
        );
    }

    #[test]
    fn encodes_as_m_t_p() {
        assert_eq!(encode_argon2_params(&SUITE_1_ARGON2), "65536:3:1");
    }

    #[test]
    fn a_stored_value_that_is_not_an_object_or_has_a_field_that_is_not_an_integer_is_refused() {
        assert_eq!(
            argon2_from_json(None).unwrap_err().code,
            SyncErrorCode::Argon2Params
        );
        assert_eq!(
            argon2_from_json(Some(&JsonValue::Null)).unwrap_err().code,
            SyncErrorCode::Argon2Params
        );
        let text_memory = JsonValue::Object(vec![
            ("m".to_string(), JsonValue::Str("8".to_string())),
            ("t".to_string(), JsonValue::Int(1)),
            ("p".to_string(), JsonValue::Int(1)),
        ]);
        assert_eq!(
            argon2_from_json(Some(&text_memory)).unwrap_err().code,
            SyncErrorCode::Argon2Params
        );
        let missing_lanes = JsonValue::Object(vec![
            ("m".to_string(), JsonValue::Int(8)),
            ("t".to_string(), JsonValue::Int(1)),
        ]);
        assert_eq!(
            argon2_from_json(Some(&missing_lanes)).unwrap_err().code,
            SyncErrorCode::Argon2Params
        );
        let fractional = JsonValue::Object(vec![
            ("m".to_string(), JsonValue::Float(8.5)),
            ("t".to_string(), JsonValue::Int(1)),
            ("p".to_string(), JsonValue::Int(1)),
        ]);
        assert_eq!(
            argon2_from_json(Some(&fractional)).unwrap_err().code,
            SyncErrorCode::Argon2Params
        );
        let read = JsonValue::Object(vec![
            ("m".to_string(), JsonValue::Int(8)),
            ("t".to_string(), JsonValue::Int(2)),
            ("p".to_string(), JsonValue::Int(3)),
        ]);
        assert_eq!(
            argon2_from_json(Some(&read)).unwrap(),
            Argon2Params { m: 8, t: 2, p: 3 }
        );
    }

    #[test]
    fn raises_any_value_below_suite_1_to_suite_1() {
        let clamped = clamp_argon2_params(&Argon2Params {
            m: 8192,
            t: 1,
            p: 1,
        })
        .unwrap();
        assert_eq!(clamped, SUITE_1_ARGON2);
        let mixed = clamp_argon2_params(&Argon2Params {
            m: 70000,
            t: 1,
            p: 2,
        })
        .unwrap();
        assert_eq!(
            mixed,
            Argon2Params {
                m: 70000,
                t: 3,
                p: 2
            }
        );
    }

    #[test]
    fn keeps_a_value_at_or_above_suite_1_as_it_is_up_to_the_ceilings() {
        let high = Argon2Params {
            m: 1048576,
            t: 10,
            p: 16,
        };
        assert_eq!(clamp_argon2_params(&high).unwrap(), high);
    }

    #[test]
    fn rejects_memory_above_1_gib_and_passes_above_10() {
        assert_eq!(
            code(check_argon2_params(&Argon2Params {
                m: 1048577,
                t: 3,
                p: 1
            })),
            Some(SyncErrorCode::Argon2Params)
        );
        assert_eq!(
            code(check_argon2_params(&Argon2Params {
                m: 65536,
                t: 11,
                p: 1
            })),
            Some(SyncErrorCode::Argon2Params)
        );
    }

    #[test]
    fn rejects_a_lane_count_or_cost_that_is_not_a_positive_safe_integer() {
        for params in [
            Argon2Params { m: 0, t: 3, p: 1 },
            Argon2Params {
                m: 65536,
                t: 0,
                p: 1,
            },
            Argon2Params {
                m: 65536,
                t: 3,
                p: 0,
            },
            Argon2Params { m: -1, t: 3, p: 1 },
            Argon2Params {
                m: MAX_SAFE_INTEGER + 1,
                t: 3,
                p: 1,
            },
        ] {
            assert_eq!(
                code(check_argon2_params(&params)),
                Some(SyncErrorCode::Argon2Params),
                "{params:?}"
            );
        }
    }

    #[test]
    fn lanes_are_an_integer_from_1_to_16_so_16_is_accepted_and_17_is_refused() {
        assert_eq!(
            code(check_argon2_params(&Argon2Params {
                m: 65536,
                t: 3,
                p: 16
            })),
            None
        );
        assert_eq!(
            code(check_argon2_params(&Argon2Params {
                m: 65536,
                t: 3,
                p: 17
            })),
            Some(SyncErrorCode::Argon2Params)
        );
    }

    #[test]
    fn a_wrap_refuses_any_value_below_suite_1_and_accepts_suite_1_itself() {
        assert_eq!(code(check_wrap_params(&SUITE_1_ARGON2)), None);
        assert_eq!(
            code(check_wrap_params(&SMALL)),
            Some(SyncErrorCode::Argon2Params)
        );
        assert_eq!(
            code(check_wrap_params(&Argon2Params {
                m: 65536,
                t: 2,
                p: 1
            })),
            Some(SyncErrorCode::Argon2Params)
        );
    }

    #[test]
    fn derive_returns_32_bytes_the_same_for_the_same_inputs_and_changes_with_each_input() {
        let salt = [0x71u8; 16];
        let key = derive_argon2_key("correct horse", &salt, &SMALL).unwrap();
        assert_eq!(key.len(), 32);
        assert_eq!(
            *key,
            *derive_argon2_key("correct horse", &salt, &SMALL).unwrap()
        );
        assert_ne!(
            *key,
            *derive_argon2_key("correct horsf", &salt, &SMALL).unwrap()
        );
        assert_ne!(
            *key,
            *derive_argon2_key("correct horse", &[0x72u8; 16], &SMALL).unwrap()
        );
        let other = Argon2Params {
            m: 8192,
            t: 2,
            p: 1,
        };
        assert_ne!(
            *key,
            *derive_argon2_key("correct horse", &salt, &other).unwrap()
        );
    }

    #[test]
    fn derive_normalises_the_password_to_nfc_so_a_thai_password_in_either_mark_order_gives_one_key()
    {
        let salt = [0x73u8; 16];
        let sara_u_first = "\u{0e01}\u{0e38}\u{0e48}";
        let tone_first = "\u{0e01}\u{0e48}\u{0e38}";
        assert_eq!(
            *derive_argon2_key(sara_u_first, &salt, &SMALL).unwrap(),
            *derive_argon2_key(tone_first, &salt, &SMALL).unwrap()
        );
    }

    #[test]
    fn derive_refuses_memory_below_8_kib_per_lane_before_argon2_runs() {
        let salt = [0x74u8; 16];
        let short = Argon2Params { m: 4, t: 1, p: 1 };
        assert_eq!(
            derive_argon2_key("pw", &salt, &short).unwrap_err().code,
            SyncErrorCode::Argon2Params
        );
        let overflow = Argon2Params {
            m: 8,
            t: 1,
            p: i64::MAX,
        };
        assert_eq!(
            derive_argon2_key("pw", &salt, &overflow).unwrap_err().code,
            SyncErrorCode::Argon2Params
        );
    }

    #[test]
    fn derive_refuses_parameters_the_argon2_crate_cannot_use() {
        let salt = [0x75u8; 16];
        let no_passes = Argon2Params {
            m: 8192,
            t: 0,
            p: 1,
        };
        assert_eq!(
            derive_argon2_key("pw", &salt, &no_passes).unwrap_err().code,
            SyncErrorCode::Argon2Params
        );
        let too_big = Argon2Params {
            m: 1 << 33,
            t: 1,
            p: 1,
        };
        assert_eq!(
            derive_argon2_key("pw", &salt, &too_big).unwrap_err().code,
            SyncErrorCode::Argon2Params
        );
    }

    #[test]
    fn derive_refuses_a_salt_the_argon2_crate_rejects() {
        assert_eq!(
            derive_argon2_key("pw", &[0u8; 4], &SMALL).unwrap_err().code,
            SyncErrorCode::Argon2Params
        );
    }
}
