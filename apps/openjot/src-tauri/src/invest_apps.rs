//! Registry of the investment apps a Wallet can be: Bitkub, InnovestX, Finnomena, Webull TH,
//! Gold Now and the rest. Each app's Play listing, developer and icon source are in
//! docs/design/invest-icons/manifest.json, which is this file's single source.
//!
//! They are seeded as disabled accounts (db.rs) so 59 apps never crowd the record wallet
//! picker, the record filter or the slip-scanning bank list. See
//! docs/adr/0014-investments-are-holdings-valued-from-their-newest-price.md.

/// One investment app: a Wallet whose `accounts.kind` is `invest`.
#[derive(Debug, Clone)]
pub struct InvestAppDef {
    /// Stable slug, e.g. `"bitkub"`. Also the account id and the icon file name.
    pub id: &'static str,
    pub name_en: &'static str,
    pub name_th: &'static str,
    /// Brand colour as a `#RRGGBB` hex string.
    pub color: &'static str,
    /// The asset classes this app can hold: `fund`, `stock`, `crypto` or `gold`.
    pub asset_classes: &'static [&'static str],
}

/// Every investment app, in the order docs/design/invest-icons/manifest.json lists them.
pub const ALL_INVEST_APPS: &[InvestAppDef] = &[
    InvestAppDef {
        id: "bitkub",
        name_en: "Bitkub",
        name_th: "บิทคับ",
        color: "#0CCC6C",
        asset_classes: &["crypto"],
    },
    InvestAppDef {
        id: "innovestx",
        name_en: "InnovestX",
        name_th: "อินโนเวสท์เอกซ์",
        color: "#542484",
        asset_classes: &["fund", "stock", "crypto"],
    },
    InvestAppDef {
        id: "binanceth",
        name_en: "Binance TH",
        name_th: "บินแนนซ์ ทีเอช",
        color: "#E4B40C",
        asset_classes: &["crypto"],
    },
    InvestAppDef {
        id: "webullth",
        name_en: "Webull TH",
        name_th: "เว็บบูล ประเทศไทย",
        color: "#0C3CFC",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "finnomena",
        name_en: "Finnomena",
        name_th: "ฟินโนมีนา",
        color: "#E4FC3C",
        asset_classes: &["fund", "stock"],
    },
    InvestAppDef {
        id: "kmyfunds",
        name_en: "K-My Funds",
        name_th: "เค-มาย ฟันด์",
        color: "#245454",
        asset_classes: &["fund"],
    },
    InvestAppDef {
        id: "hshgoldnow",
        name_en: "Gold Now (HSH)",
        name_th: "ฮั่วเซ่งเฮง โกลด์ นาว",
        color: "#243C54",
        asset_classes: &["gold"],
    },
    InvestAppDef {
        id: "liberator",
        name_en: "Liberator",
        name_th: "ลิเบอเรเตอร์",
        color: "#0C24E4",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "orbix",
        name_en: "Orbix",
        name_th: "ออร์บิกซ์",
        color: "#0C3C24",
        asset_classes: &["crypto"],
    },
    InvestAppDef {
        id: "bitazza",
        name_en: "Bitazza",
        name_th: "บิทาซซ่า",
        color: "#0CFC84",
        asset_classes: &["crypto"],
    },
    InvestAppDef {
        id: "coinsth",
        name_en: "Coins TH",
        name_th: "คอยน์ส",
        color: "#246CCC",
        asset_classes: &["crypto"],
    },
    InvestAppDef {
        id: "kucointh",
        name_en: "KuCoin TH",
        name_th: "คูคอยน์ ประเทศไทย",
        color: "#0CB484",
        asset_classes: &["crypto"],
    },
    InvestAppDef {
        id: "zcomex",
        name_en: "Z.com EX",
        name_th: "ซีดอทคอม อีเอ็กซ์",
        color: "#CC2424",
        asset_classes: &["crypto"],
    },
    InvestAppDef {
        id: "kubwallet",
        name_en: "KUB Wallet",
        name_th: "คับ วอลเล็ต",
        color: "#0CB454",
        asset_classes: &["crypto"],
    },
    InvestAppDef {
        id: "pi",
        name_en: "Pi Financial",
        name_th: "พาย ไฟแนนเชียล",
        color: "#24CC9C",
        asset_classes: &["stock", "fund"],
    },
    InvestAppDef {
        id: "finansiahero",
        name_en: "Finansia HERO",
        name_th: "ไฟแนนเซีย ฮีโร่",
        color: "#3C3C6C",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "streaming",
        name_en: "Streaming",
        name_th: "สตรีมมิ่ง เซ็ทเทรด",
        color: "#0C3CFC",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "kstradeplus",
        name_en: "KS Trade Plus",
        name_th: "เคเอส เทรด พลัส",
        color: "#243C3C",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "ksone",
        name_en: "KS One",
        name_th: "เคเอส วัน",
        color: "#245454",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "kcybertrade",
        name_en: "K-Cyber Trade",
        name_th: "เค ไซเบอร์ เทรด",
        color: "#54CC9C",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "yuantanavi",
        name_en: "Yuanta Navi",
        name_th: "หยวนต้า นาวี",
        color: "#0C549C",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "yuantaglobal",
        name_en: "Yuanta Global Plus",
        name_th: "หยวนต้า โกลบอล พลัส",
        color: "#0C549C",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "wealthconnex",
        name_en: "Wealth Connex",
        name_th: "เวลธ์ คอนเน็กซ์",
        color: "#0C2454",
        asset_classes: &["stock", "fund"],
    },
    InvestAppDef {
        id: "krungsristockexpert",
        name_en: "Krungsri Stock Expert",
        name_th: "กรุงศรี สต็อก เอ็กซ์เพิร์ท",
        color: "#FCCC0C",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "krungsrifund",
        name_en: "iFund Krungsri",
        name_th: "ไอฟันด์ กรุงศรี",
        color: "#CCB46C",
        asset_classes: &["fund"],
    },
    InvestAppDef {
        id: "maybankinvest",
        name_en: "Maybank Invest",
        name_th: "เมย์แบงก์ อินเวสต์",
        color: "#CCCC6C",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "poemsth",
        name_en: "POEMS",
        name_th: "โพเอมส์ ประเทศไทย",
        color: "#0C243C",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "kgipowertrade",
        name_en: "KGI Power Trade",
        name_th: "เคจีไอ พาวเวอร์เทรด",
        color: "#0C246C",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "kgiwealth",
        name_en: "KGI Wealth",
        name_th: "เคจีไอ เวลธ์",
        color: "#0C0C54",
        asset_classes: &["fund"],
    },
    InvestAppDef {
        id: "aspsmart",
        name_en: "ASP Smart",
        name_th: "เอเอสพี สมาร์ท",
        color: "#0C0C54",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "cgsith",
        name_en: "CGSI",
        name_th: "ซีจีเอสไอ ประเทศไทย",
        color: "#E40C24",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "wealthme",
        name_en: "WealthMe",
        name_th: "เวลธ์มี",
        color: "#0C9CE4",
        asset_classes: &["stock", "fund"],
    },
    InvestAppDef {
        id: "thinkplus",
        name_en: "Think+",
        name_th: "ธนชาต ธิงค์พลัส",
        color: "#0C3C6C",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "wealthmagik",
        name_en: "WealthMagik",
        name_th: "เวลธ์มาจิก",
        color: "#3CB4E4",
        asset_classes: &["stock", "fund"],
    },
    InvestAppDef {
        id: "ibkr",
        name_en: "IBKR Mobile",
        name_th: "ไอบีเคอาร์",
        color: "#E40C24",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "ibkrglobaltrader",
        name_en: "IBKR GlobalTrader",
        name_th: "ไอบีเคอาร์ โกลบอลเทรดเดอร์",
        color: "#E40C24",
        asset_classes: &["stock"],
    },
    InvestAppDef {
        id: "jittawealth",
        name_en: "Jitta Wealth",
        name_th: "จิตตะ เวลธ์",
        color: "#0CCCB4",
        asset_classes: &["fund", "stock"],
    },
    InvestAppDef {
        id: "scbamfundclick",
        name_en: "SCBAM Fund Click",
        name_th: "เอสซีบีเอเอ็ม ฟันด์คลิก",
        color: "#542484",
        asset_classes: &["fund"],
    },
    InvestAppDef {
        id: "krungsrifunds",
        name_en: "Krungsri @ccess",
        name_th: "แอคเซส โมบายล์ กรุงศรี",
        color: "#FCCC0C",
        asset_classes: &["fund"],
    },
    InvestAppDef {
        id: "bblam",
        name_en: "BBLAM",
        name_th: "บัวหลวง ฟันด์",
        color: "#243C84",
        asset_classes: &["fund"],
    },
    InvestAppDef {
        id: "bffundtrading",
        name_en: "BF Fund Trading",
        name_th: "บีเอฟ ฟันด์ เทรดดิ้ง",
        color: "#0C24B4",
        asset_classes: &["fund"],
    },
    InvestAppDef {
        id: "principalth",
        name_en: "Principal TH",
        name_th: "พรินซิเพิล ไทย",
        color: "#0C9CE4",
        asset_classes: &["fund"],
    },
    InvestAppDef {
        id: "uobam",
        name_en: "UOBAM Invest",
        name_th: "ยูโอบี แอสเสท",
        color: "#243C84",
        asset_classes: &["fund"],
    },
    InvestAppDef {
        id: "tiscofunds",
        name_en: "TISCO My Funds",
        name_th: "ทิสโก้ มาย ฟันด์",
        color: "#246CB4",
        asset_classes: &["fund"],
    },
    InvestAppDef {
        id: "mfcwealth",
        name_en: "MFC Wealth",
        name_th: "เอ็มเอฟซี เวลธ์",
        color: "#CC0C0C",
        asset_classes: &["fund"],
    },
    InvestAppDef {
        id: "ktamfunds",
        name_en: "KTAM Smart Trade",
        name_th: "กรุงไทย สมาร์ท เทรด",
        color: "#0CB4E4",
        asset_classes: &["fund"],
    },
    InvestAppDef {
        id: "eastspring",
        name_en: "Eastspring M Choice",
        name_th: "อีสท์สปริง เอ็ม ชอยส์",
        color: "#E42424",
        asset_classes: &["fund"],
    },
    InvestAppDef {
        id: "oneam",
        name_en: "ONEAM",
        name_th: "วันแอสเสท",
        color: "#3C546C",
        asset_classes: &["fund"],
    },
    InvestAppDef {
        id: "lhfund",
        name_en: "LHFund Online",
        name_th: "แอลเอชฟันด์ ออนไลน์",
        color: "#0C9C9C",
        asset_classes: &["fund"],
    },
    InvestAppDef {
        id: "orbixinvest",
        name_en: "Orbix Invest",
        name_th: "ออร์บิกซ์ อินเวสต์",
        color: "#E4546C",
        asset_classes: &["fund"],
    },
    InvestAppDef {
        id: "mtsgold",
        name_en: "MTS Gold",
        name_th: "ออมทอง x แม่ทองสุก",
        color: "#FC0C3C",
        asset_classes: &["gold"],
    },
    InvestAppDef {
        id: "mtsgoldx",
        name_en: "MTSGoldX",
        name_th: "เอ็มทีเอส โกลด์เอ็กซ์",
        color: "#0C2454",
        asset_classes: &["gold"],
    },
    InvestAppDef {
        id: "ausiris",
        name_en: "Ausiris",
        name_th: "ออสิริส",
        color: "#0C2454",
        asset_classes: &["gold"],
    },
    InvestAppDef {
        id: "allgold",
        name_en: "ALLGOLD",
        name_th: "ออลโกลด์ ออโรร่า",
        color: "#FC9C0C",
        asset_classes: &["gold"],
    },
    InvestAppDef {
        id: "ylg",
        name_en: "YLG Gold",
        name_th: "วายแอลจี",
        color: "#CCB46C",
        asset_classes: &["gold"],
    },
    InvestAppDef {
        id: "gold2go",
        name_en: "GOLD2go",
        name_th: "โกลด์ทูโก อินเตอร์โกลด์",
        color: "#0C9CE4",
        asset_classes: &["gold"],
    },
    InvestAppDef {
        id: "goldinvest",
        name_en: "GCAP Gold Invest",
        name_th: "โกลด์ อินเวสต์ จีแคป",
        color: "#0C2454",
        asset_classes: &["gold"],
    },
    InvestAppDef {
        id: "thongtae",
        name_en: "Thongtae",
        name_th: "ทองแท้ ไชน์นิ่งโกลด์",
        color: "#540C24",
        asset_classes: &["gold"],
    },
    // Dime! is also a bank wallet (`dime` in banks.rs) for the cash held there; this entry is
    // the same app's investment side, with the bank entry's colour and Play icon. Its display
    // name carries the Invest suffix (like orbixinvest/maybankinvest): ledger account names are
    // unique across types, so a second "DIME" would be refused as account_name_taken on sync.
    // Its id differs from the bank's because an account id is one wallet (see the collision test).
    InvestAppDef {
        id: "dimeinvest",
        name_en: "DIME Invest",
        name_th: "ไดม์ อินเวสต์",
        color: "#F04E98",
        asset_classes: &["stock", "fund"],
    },
];

/// Looks up an investment app by its slug (e.g. `"bitkub"`).
pub fn invest_app_by_id(id: &str) -> Option<&'static InvestAppDef> {
    ALL_INVEST_APPS.iter().find(|app| app.id == id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::banks::{bank_by_id, ALL_BANKS};

    #[test]
    fn registry_has_fifty_nine_entries() {
        assert_eq!(ALL_INVEST_APPS.len(), 59);
    }

    #[test]
    fn dime_is_both_a_bank_wallet_for_its_cash_and_an_investment_app_for_its_holdings() {
        let dime = invest_app_by_id("dimeinvest").expect("dimeinvest is in the registry");
        assert_eq!(dime.name_en, "DIME Invest");
        assert_eq!(dime.name_th, "ไดม์ อินเวสต์");
        assert_eq!(dime.color, "#F04E98");
        assert_eq!(dime.asset_classes, &["stock", "fund"]);
        let bank = bank_by_id("dime").expect("the dime bank entry stays for cash");
        assert_eq!(bank.name_en, "DIME");
        assert_ne!(dime.name_en, bank.name_en, "two DIME accounts would collide on sync by name");
        assert_eq!(bank.kind, "bank");
        assert!(invest_app_by_id("dime").is_none(), "dime itself stays the bank wallet");
    }

    #[test]
    fn ids_are_unique() {
        let mut ids: Vec<&str> = ALL_INVEST_APPS.iter().map(|app| app.id).collect();
        ids.sort_unstable();
        ids.dedup();
        assert_eq!(ids.len(), ALL_INVEST_APPS.len());
    }

    #[test]
    fn no_invest_app_borrows_a_bank_or_cash_id() {
        for app in ALL_INVEST_APPS {
            assert!(app.id != "cash", "{} is the cash account", app.id);
            assert!(
                ALL_BANKS.iter().all(|bank| bank.id != app.id),
                "{} collides with a bank id",
                app.id
            );
        }
    }

    #[test]
    fn every_asset_class_is_known() {
        for app in ALL_INVEST_APPS {
            assert!(
                !app.asset_classes.is_empty(),
                "{} has no asset class",
                app.id
            );
            for class in app.asset_classes {
                assert!(
                    matches!(*class, "fund" | "stock" | "crypto" | "gold"),
                    "{} names asset class {class}",
                    app.id
                );
            }
        }
    }

    #[test]
    fn every_colour_is_a_hex_triplet() {
        for app in ALL_INVEST_APPS {
            let color = app.color;
            let valid = color.len() == 7
                && color.starts_with('#')
                && color[1..].chars().all(|c| c.is_ascii_hexdigit());
            assert!(valid, "{} has colour {color}", app.id);
        }
    }

    #[test]
    fn lookup_by_id() {
        let bitkub = invest_app_by_id("bitkub").expect("bitkub is in the registry");
        assert_eq!(bitkub.name_en, "Bitkub");
        assert_eq!(bitkub.asset_classes, &["crypto"]);
        let innovestx = invest_app_by_id("innovestx").expect("innovestx is in the registry");
        assert_eq!(innovestx.asset_classes, &["fund", "stock", "crypto"]);
        assert!(invest_app_by_id("nope").is_none());
        assert!(invest_app_by_id("kbank").is_none());
    }
}
