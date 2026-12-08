//! The active ISO 4217 currency codes that have a minor-unit count, grouped by that count (ported from
//! `packages/sync-core/src/currencies.ts`, list one, published 2026-09-17). Codes with no minor-unit
//! count (`N.A.`: the SDR, the precious metals, the bond units, XXX and XTS) are left out, so a leg in
//! them is `unknown-currency`. ADR 0006, decision 3 fixes this table. The Rust client reads the same
//! table from `vectors/currencies.json`, and a test checks the two are equal.

/// The codes of each minor-unit count, in the order `currencies.ts` lists them. Each row holds
/// space-separated codes.
pub const CURRENCY_CODES: &[(u32, &[&str])] = &[
    (
        0,
        &[
            "BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF",
            "UGX UYI VND VUV XAF XOF XPF",
        ],
    ),
    (
        2,
        &[
            "AED AFN ALL AMD AOA ARS AUD AWG AZN BAM",
            "BBD BDT BMD BND BOB BOV BRL BSD BTN BWP",
            "BYN BZD CAD CDF CHE CHF CHW CNY COP COU",
            "CRC CUP CVE CZK DKK DOP DZD EGP ERN ETB",
            "EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD",
            "HKD HNL HTG HUF IDR ILS INR IRR JMD KES",
            "KGS KHR KPW KYD KZT LAK LBP LKR LRD LSL",
            "MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR",
            "MWK MXN MXV MYR MZN NAD NGN NIO NOK NPR",
            "NZD PAB PEN PGK PHP PKR PLN QAR RON RSD",
            "RUB SAR SBD SCR SDG SEK SGD SHP SLE SOS",
            "SRD SSP STN SVC SYP SZL THB TJS TMT TOP",
            "TRY TTD TWD TZS UAH USD USN UYU UZS VED",
            "VES WST XAD XCD XCG YER ZAR ZMW ZWG",
        ],
    ),
    (3, &["BHD IQD JOD KWD LYD OMR TND"]),
    (4, &["CLF UYW"]),
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_code_is_three_upper_case_letters_and_appears_once() {
        let mut seen = std::collections::BTreeSet::new();
        for (_, rows) in CURRENCY_CODES {
            for row in rows.iter() {
                for code in row.split(' ') {
                    assert_eq!(code.len(), 3, "{code}");
                    assert!(code.bytes().all(|b| b.is_ascii_uppercase()), "{code}");
                    assert!(seen.insert(code), "{code} appears twice");
                }
            }
        }
        assert_eq!(seen.len(), 165);
    }

    #[test]
    fn the_table_equals_the_shared_minor_digits_in_vectors() {
        let path = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../../packages/sync-core/vectors/currencies.json"
        );
        let text = std::fs::read_to_string(path).unwrap();
        let file: serde_json::Value = serde_json::from_str(&text).unwrap();
        let shared = file["minorDigits"].as_object().unwrap();
        let mut ours = std::collections::BTreeMap::new();
        for (digits, rows) in CURRENCY_CODES {
            for row in rows.iter() {
                for code in row.split(' ') {
                    ours.insert(code.to_string(), u64::from(*digits));
                }
            }
        }
        assert_eq!(shared.len(), ours.len());
        for (code, digits) in shared {
            assert_eq!(ours.get(code).copied(), digits.as_u64(), "{code}");
        }
    }
}
