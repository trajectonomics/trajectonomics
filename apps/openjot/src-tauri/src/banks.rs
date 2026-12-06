//! Registry of Thai bank and e-wallet apps that OpenJot can recognise from
//! payment slips and screenshots.

use serde::{Deserialize, Serialize};

/// A Thai bank or e-wallet app.
///
/// `Deserialize` only accepts an `id` and resolves it to the canonical entry in
/// [`ALL_BANKS`]: `&'static str` fields cannot be filled from arbitrary input.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(try_from = "BankIdRef")]
pub struct BankDef {
    /// Stable slug, e.g. `"kbank"`.
    pub id: &'static str,
    /// Three-digit Bank of Thailand code. `None` for wallets without one.
    /// Apps that share a code with a parent bank repeat it (MAKE -> `"004"`).
    pub bot_code: Option<&'static str>,
    pub name_en: &'static str,
    pub name_th: &'static str,
    /// `"bank"` or `"wallet"`.
    pub kind: &'static str,
    /// Brand colour as a `#rrggbb` hex string.
    pub color: &'static str,
    /// Lowercase substrings matched case-insensitively against Android
    /// MediaStore bucket / relative-path names.
    pub album_keywords: &'static [&'static str],
    /// True when the app saves screenshots into a folder shared with other
    /// apps, so the album name alone cannot identify it.
    pub uses_shared_album: bool,
    /// True when this app is the default for its Bank of Thailand code. Several
    /// apps share a code; exactly one entry in each such family sets this.
    pub family_default: bool,
    /// Text that only this app prints, used to tell apart apps that share a code.
    /// Matched against lowercased, trimmed OCR lines.
    pub slip_marks: &'static [SlipMark],
}

/// One piece of text that only one app prints. A mark always wins over the
/// family default for a shared code.
#[derive(Serialize, Clone, Debug)]
pub enum SlipMark {
    /// The whole lowercased, trimmed line equals the text.
    Line(&'static str),
    /// The lowercased line contains the text.
    Contains(&'static str),
}

impl SlipMark {
    /// Matches one OCR line that the caller already lowercased and trimmed.
    pub fn matches(&self, line: &str) -> bool {
        match self {
            SlipMark::Line(text) => line == *text,
            SlipMark::Contains(text) => line.contains(text),
        }
    }
}

#[derive(Deserialize)]
struct BankIdRef {
    id: String,
}

impl TryFrom<BankIdRef> for BankDef {
    type Error = String;

    fn try_from(raw: BankIdRef) -> Result<Self, Self::Error> {
        bank_by_id(&raw.id)
            .cloned()
            .ok_or_else(|| format!("unknown bank id `{}`", raw.id))
    }
}

pub const ALL_BANKS: &[BankDef] = &[
    BankDef {
        id: "kbank",
        bot_code: Some("004"),
        family_default: true,
        slip_marks: &[SlipMark::Line("k+"), SlipMark::Contains("k plus")],
        name_en: "K PLUS",
        name_th: "ธนาคารกสิกรไทย",
        kind: "bank",
        color: "#138F2D",
        album_keywords: &["k plus", "kplus", "kasikorn"],
        uses_shared_album: false,
    },
    BankDef {
        id: "scb",
        bot_code: Some("014"),
        family_default: false,
        slip_marks: &[],
        name_en: "SCB",
        name_th: "ธนาคารไทยพาณิชย์",
        kind: "bank",
        color: "#4E2A84",
        album_keywords: &["scb"],
        uses_shared_album: false,
    },
    BankDef {
        id: "ktb",
        bot_code: Some("006"),
        family_default: true,
        slip_marks: &[],
        name_en: "Krungthai NEXT",
        name_th: "ธนาคารกรุงไทย",
        kind: "bank",
        color: "#1BA5E0",
        album_keywords: &["krungthai", "ktb next", "ktbnext"],
        uses_shared_album: true,
    },
    BankDef {
        id: "bbl",
        bot_code: Some("002"),
        family_default: false,
        slip_marks: &[],
        name_en: "Bualuang mBanking",
        name_th: "ธนาคารกรุงเทพ",
        kind: "bank",
        color: "#1E4598",
        album_keywords: &["bualuang", "bangkok bank"],
        uses_shared_album: false,
    },
    BankDef {
        id: "ttb",
        bot_code: Some("011"),
        family_default: false,
        slip_marks: &[],
        name_en: "ttb touch",
        name_th: "ทหารไทยธนชาต",
        kind: "bank",
        color: "#F26B21",
        album_keywords: &["ttb touch", "ttbtouch", "ttb"],
        uses_shared_album: false,
    },
    BankDef {
        id: "gsb",
        bot_code: Some("030"),
        family_default: false,
        slip_marks: &[],
        name_en: "MyMo",
        name_th: "ธนาคารออมสิน",
        kind: "bank",
        color: "#EB198D",
        album_keywords: &["mymo", "gsb"],
        uses_shared_album: true,
    },
    BankDef {
        id: "bay",
        bot_code: Some("025"),
        family_default: true,
        slip_marks: &[],
        name_en: "Krungsri",
        name_th: "ธนาคารกรุงศรีอยุธยา",
        kind: "bank",
        color: "#FEC43B",
        album_keywords: &["krungsri"],
        uses_shared_album: false,
    },
    BankDef {
        id: "truemoney",
        bot_code: None,
        family_default: false,
        slip_marks: &[],
        name_en: "TrueMoney Wallet",
        name_th: "ทรูมันนี่",
        kind: "wallet",
        color: "#F36F21",
        album_keywords: &["truemoney", "true money", "truewallet", "true wallet"],
        uses_shared_album: false,
    },
    BankDef {
        id: "make",
        bot_code: Some("004"),
        family_default: false,
        slip_marks: &[
            SlipMark::Line("make"),
            SlipMark::Contains("make by kbank"),
            SlipMark::Line("by kbank"),
        ],
        name_en: "MAKE by KBank",
        name_th: "เมค",
        kind: "wallet",
        color: "#00C389",
        album_keywords: &["make by kbank", "makebykbank"],
        uses_shared_album: false,
    },
    BankDef {
        id: "paotang",
        bot_code: Some("006"),
        family_default: false,
        slip_marks: &[],
        name_en: "Paotang",
        name_th: "เป๋าตัง",
        kind: "wallet",
        color: "#1B65B5",
        album_keywords: &["paotang", "pao tang", "เป๋าตัง"],
        uses_shared_album: false,
    },
    BankDef {
        id: "cimb",
        bot_code: Some("022"),
        family_default: false,
        slip_marks: &[],
        name_en: "CIMB Thai",
        name_th: "ซีไอเอ็มบี ไทย",
        kind: "bank",
        color: "#C8102E",
        album_keywords: &["cimb"],
        uses_shared_album: false,
    },
    BankDef {
        id: "uob",
        bot_code: Some("024"),
        family_default: false,
        slip_marks: &[],
        name_en: "UOB",
        name_th: "ธนาคารยูโอบี",
        kind: "bank",
        color: "#0C2074",
        album_keywords: &["uob"],
        uses_shared_album: false,
    },
    BankDef {
        id: "clicx",
        bot_code: Some("088"),
        family_default: false,
        slip_marks: &[],
        name_en: "CLICX",
        name_th: "คลิกซ์",
        kind: "bank",
        color: "#FF5A1F",
        album_keywords: &["clicx"],
        uses_shared_album: false,
    },
    BankDef {
        id: "kept",
        bot_code: Some("025"),
        family_default: false,
        slip_marks: &[],
        name_en: "Kept",
        name_th: "คีพ",
        kind: "bank",
        color: "#F7B500",
        album_keywords: &["kept"],
        uses_shared_album: false,
    },
    BankDef {
        id: "dime",
        bot_code: Some("069"),
        family_default: false,
        slip_marks: &[
            SlipMark::Line("dime!"),
            SlipMark::Line("oime!"),
            SlipMark::Line("ime!"),
            SlipMark::Contains("powered by kkp"),
        ],
        name_en: "DIME",
        name_th: "ไดม์",
        kind: "bank",
        color: "#F04E98",
        album_keywords: &["dime"],
        uses_shared_album: false,
    },
    BankDef {
        id: "kkp",
        bot_code: Some("069"),
        family_default: true,
        slip_marks: &[],
        name_en: "KKP",
        name_th: "เกียรตินาคินภัทร",
        kind: "bank",
        color: "#592C88",
        album_keywords: &["kkp", "kiatnakin"],
        uses_shared_album: false,
    },
    BankDef {
        id: "ghb",
        bot_code: Some("033"),
        family_default: false,
        slip_marks: &[],
        name_en: "GHB ALL",
        name_th: "ธนาคารอาคารสงเคราะห์",
        kind: "bank",
        color: "#E97826",
        album_keywords: &["ghb all", "ghb"],
        uses_shared_album: false,
    },
    BankDef {
        id: "baac",
        bot_code: Some("034"),
        family_default: false,
        slip_marks: &[],
        name_en: "BAAC",
        name_th: "ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร",
        kind: "bank",
        color: "#2E7D32",
        album_keywords: &["baac", "baac mobile"],
        uses_shared_album: false,
    },
    BankDef {
        id: "tisco",
        bot_code: Some("067"),
        family_default: false,
        slip_marks: &[],
        name_en: "TISCO",
        name_th: "ทิสโก้",
        kind: "bank",
        color: "#0A3D74",
        album_keywords: &["tisco"],
        uses_shared_album: false,
    },
    BankDef {
        id: "lhb",
        bot_code: Some("073"),
        family_default: false,
        slip_marks: &[],
        name_en: "LH Bank",
        name_th: "ธนาคารแลนด์ แอนด์ เฮ้าส์",
        kind: "bank",
        color: "#00A651",
        album_keywords: &["lh bank", "lhbank", "lh mobile"],
        uses_shared_album: false,
    },
];

/// Looks up a bank or wallet by its slug (e.g. `"scb"`).
pub fn bank_by_id(id: &str) -> Option<&'static BankDef> {
    ALL_BANKS.iter().find(|bank| bank.id == id)
}

/// Every registry entry with the given three-digit BOT code, in [`ALL_BANKS`] order.
///
/// Several apps share a code (MAKE uses K PLUS's `"004"`), so one code can
/// name more than one app. An empty list means no app uses the code.
pub fn banks_by_bot_code(code: &str) -> Vec<&'static BankDef> {
    ALL_BANKS
        .iter()
        .filter(|bank| bank.bot_code == Some(code))
        .collect()
}

/// Looks up the family default for the given three-digit BOT code.
///
/// Apps that share a code with a parent bank come after it in [`ALL_BANKS`],
/// and the parent is the default (`"004"` -> `kbank`, not `make`). A code only
/// one app uses returns that app.
pub fn bank_by_bot_code(code: &str) -> Option<&'static BankDef> {
    let banks = banks_by_bot_code(code);
    banks
        .iter()
        .copied()
        .find(|bank| bank.family_default)
        .or_else(|| banks.first().copied())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registry_has_twenty_unique_entries() {
        assert_eq!(ALL_BANKS.len(), 20);
        let mut ids: Vec<&str> = ALL_BANKS.iter().map(|b| b.id).collect();
        ids.sort_unstable();
        ids.dedup();
        assert_eq!(ids.len(), 20);
    }

    #[test]
    fn only_krungthai_and_mymo_use_shared_album() {
        let shared: Vec<&str> = ALL_BANKS
            .iter()
            .filter(|b| b.uses_shared_album)
            .map(|b| b.id)
            .collect();
        assert_eq!(shared, vec!["ktb", "gsb"]);
    }

    #[test]
    fn lookup_by_id_and_bot_code() {
        assert_eq!(bank_by_id("scb").and_then(|b| b.bot_code), Some("014"));
        assert!(bank_by_id("nope").is_none());
        assert_eq!(bank_by_bot_code("004").map(|b| b.id), Some("kbank"));
        assert_eq!(bank_by_bot_code("025").map(|b| b.id), Some("bay"));
        // A code one app uses resolves to that app.
        assert_eq!(bank_by_bot_code("014").map(|b| b.id), Some("scb"));
        assert!(bank_by_bot_code("999").is_none());
        assert!(bank_by_id("truemoney").is_some_and(|b| b.bot_code.is_none()));
    }

    #[test]
    fn each_shared_bot_code_has_exactly_one_family_default() {
        for code in ["004", "069", "006", "025"] {
            let banks = banks_by_bot_code(code);
            assert!(banks.len() > 1, "code {code} is shared");
            let defaults: Vec<&str> = banks
                .iter()
                .filter(|bank| bank.family_default)
                .map(|bank| bank.id)
                .collect();
            assert_eq!(
                defaults.len(),
                1,
                "code {code} has one default: {defaults:?}"
            );
        }
        // A code only one app uses is not marked as a family default.
        assert!(!bank_by_id("scb").expect("scb").family_default);
        // Every code's default is an entry that uses the code.
        for code in ["004", "069", "006", "025", "014"] {
            let default = bank_by_bot_code(code).expect("default");
            assert_eq!(default.bot_code, Some(code), "the default for {code}");
        }
    }

    #[test]
    fn only_make_kbank_and_dime_carry_slip_marks() {
        let marked: Vec<&str> = ALL_BANKS
            .iter()
            .filter(|bank| !bank.slip_marks.is_empty())
            .map(|bank| bank.id)
            .collect();
        assert_eq!(marked, vec!["kbank", "make", "dime"]);
    }

    #[test]
    fn deserialises_by_id_to_canonical_entry() {
        let bank: BankDef = serde_json::from_str(r#"{"id":"kbank"}"#).expect("known id");
        assert_eq!(bank.name_en, "K PLUS");
        assert!(serde_json::from_str::<BankDef>(r#"{"id":"unknown"}"#).is_err());
    }
}
