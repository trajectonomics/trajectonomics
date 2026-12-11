// The 59 investment apps a Wallet can be, in the order
// docs/design/invest-icons/manifest.json lists them. The Rust registry
// (src-tauri/src/invest_apps.rs) and this list are generated from that manifest and must name
// exactly the same ids in the same order; tests/unit/invest-apps.test.mjs checks it.
//
// See docs/adr/0014-investments-are-holdings-valued-from-their-newest-price.md.

import type { AssetClass } from "./types";

export interface InvestApp {
  id: string;
  nameEn: string;
  nameTh: string;
  /** Brand colour as a `#RRGGBB` hex string. */
  color: string;
  /** The asset classes this app can hold, in manifest order. */
  classes: readonly AssetClass[];
}

export const INVEST_APPS: readonly InvestApp[] = Object.freeze([
  { id: "bitkub", nameEn: "Bitkub", nameTh: "บิทคับ", color: "#0CCC6C", classes: ["crypto"] },
  { id: "innovestx", nameEn: "InnovestX", nameTh: "อินโนเวสท์เอกซ์", color: "#542484", classes: ["fund", "stock", "crypto"] },
  { id: "binanceth", nameEn: "Binance TH", nameTh: "บินแนนซ์ ทีเอช", color: "#E4B40C", classes: ["crypto"] },
  { id: "webullth", nameEn: "Webull TH", nameTh: "เว็บบูล ประเทศไทย", color: "#0C3CFC", classes: ["stock"] },
  { id: "finnomena", nameEn: "Finnomena", nameTh: "ฟินโนมีนา", color: "#E4FC3C", classes: ["fund", "stock"] },
  { id: "kmyfunds", nameEn: "K-My Funds", nameTh: "เค-มาย ฟันด์", color: "#245454", classes: ["fund"] },
  { id: "hshgoldnow", nameEn: "Gold Now (HSH)", nameTh: "ฮั่วเซ่งเฮง โกลด์ นาว", color: "#243C54", classes: ["gold"] },
  { id: "liberator", nameEn: "Liberator", nameTh: "ลิเบอเรเตอร์", color: "#0C24E4", classes: ["stock"] },
  { id: "orbix", nameEn: "Orbix", nameTh: "ออร์บิกซ์", color: "#0C3C24", classes: ["crypto"] },
  { id: "bitazza", nameEn: "Bitazza", nameTh: "บิทาซซ่า", color: "#0CFC84", classes: ["crypto"] },
  { id: "coinsth", nameEn: "Coins TH", nameTh: "คอยน์ส", color: "#246CCC", classes: ["crypto"] },
  { id: "kucointh", nameEn: "KuCoin TH", nameTh: "คูคอยน์ ประเทศไทย", color: "#0CB484", classes: ["crypto"] },
  { id: "zcomex", nameEn: "Z.com EX", nameTh: "ซีดอทคอม อีเอ็กซ์", color: "#CC2424", classes: ["crypto"] },
  { id: "kubwallet", nameEn: "KUB Wallet", nameTh: "คับ วอลเล็ต", color: "#0CB454", classes: ["crypto"] },
  { id: "pi", nameEn: "Pi Financial", nameTh: "พาย ไฟแนนเชียล", color: "#24CC9C", classes: ["stock", "fund"] },
  { id: "finansiahero", nameEn: "Finansia HERO", nameTh: "ไฟแนนเซีย ฮีโร่", color: "#3C3C6C", classes: ["stock"] },
  { id: "streaming", nameEn: "Streaming", nameTh: "สตรีมมิ่ง เซ็ทเทรด", color: "#0C3CFC", classes: ["stock"] },
  { id: "kstradeplus", nameEn: "KS Trade Plus", nameTh: "เคเอส เทรด พลัส", color: "#243C3C", classes: ["stock"] },
  { id: "ksone", nameEn: "KS One", nameTh: "เคเอส วัน", color: "#245454", classes: ["stock"] },
  { id: "kcybertrade", nameEn: "K-Cyber Trade", nameTh: "เค ไซเบอร์ เทรด", color: "#54CC9C", classes: ["stock"] },
  { id: "yuantanavi", nameEn: "Yuanta Navi", nameTh: "หยวนต้า นาวี", color: "#0C549C", classes: ["stock"] },
  { id: "yuantaglobal", nameEn: "Yuanta Global Plus", nameTh: "หยวนต้า โกลบอล พลัส", color: "#0C549C", classes: ["stock"] },
  { id: "wealthconnex", nameEn: "Wealth Connex", nameTh: "เวลธ์ คอนเน็กซ์", color: "#0C2454", classes: ["stock", "fund"] },
  { id: "krungsristockexpert", nameEn: "Krungsri Stock Expert", nameTh: "กรุงศรี สต็อก เอ็กซ์เพิร์ท", color: "#FCCC0C", classes: ["stock"] },
  { id: "krungsrifund", nameEn: "iFund Krungsri", nameTh: "ไอฟันด์ กรุงศรี", color: "#CCB46C", classes: ["fund"] },
  { id: "maybankinvest", nameEn: "Maybank Invest", nameTh: "เมย์แบงก์ อินเวสต์", color: "#CCCC6C", classes: ["stock"] },
  { id: "poemsth", nameEn: "POEMS", nameTh: "โพเอมส์ ประเทศไทย", color: "#0C243C", classes: ["stock"] },
  { id: "kgipowertrade", nameEn: "KGI Power Trade", nameTh: "เคจีไอ พาวเวอร์เทรด", color: "#0C246C", classes: ["stock"] },
  { id: "kgiwealth", nameEn: "KGI Wealth", nameTh: "เคจีไอ เวลธ์", color: "#0C0C54", classes: ["fund"] },
  { id: "aspsmart", nameEn: "ASP Smart", nameTh: "เอเอสพี สมาร์ท", color: "#0C0C54", classes: ["stock"] },
  { id: "cgsith", nameEn: "CGSI", nameTh: "ซีจีเอสไอ ประเทศไทย", color: "#E40C24", classes: ["stock"] },
  { id: "wealthme", nameEn: "WealthMe", nameTh: "เวลธ์มี", color: "#0C9CE4", classes: ["stock", "fund"] },
  { id: "thinkplus", nameEn: "Think+", nameTh: "ธนชาต ธิงค์พลัส", color: "#0C3C6C", classes: ["stock"] },
  { id: "wealthmagik", nameEn: "WealthMagik", nameTh: "เวลธ์มาจิก", color: "#3CB4E4", classes: ["stock", "fund"] },
  { id: "ibkr", nameEn: "IBKR Mobile", nameTh: "ไอบีเคอาร์", color: "#E40C24", classes: ["stock"] },
  { id: "ibkrglobaltrader", nameEn: "IBKR GlobalTrader", nameTh: "ไอบีเคอาร์ โกลบอลเทรดเดอร์", color: "#E40C24", classes: ["stock"] },
  { id: "jittawealth", nameEn: "Jitta Wealth", nameTh: "จิตตะ เวลธ์", color: "#0CCCB4", classes: ["fund", "stock"] },
  { id: "scbamfundclick", nameEn: "SCBAM Fund Click", nameTh: "เอสซีบีเอเอ็ม ฟันด์คลิก", color: "#542484", classes: ["fund"] },
  { id: "krungsrifunds", nameEn: "Krungsri @ccess", nameTh: "แอคเซส โมบายล์ กรุงศรี", color: "#FCCC0C", classes: ["fund"] },
  { id: "bblam", nameEn: "BBLAM", nameTh: "บัวหลวง ฟันด์", color: "#243C84", classes: ["fund"] },
  { id: "bffundtrading", nameEn: "BF Fund Trading", nameTh: "บีเอฟ ฟันด์ เทรดดิ้ง", color: "#0C24B4", classes: ["fund"] },
  { id: "principalth", nameEn: "Principal TH", nameTh: "พรินซิเพิล ไทย", color: "#0C9CE4", classes: ["fund"] },
  { id: "uobam", nameEn: "UOBAM Invest", nameTh: "ยูโอบี แอสเสท", color: "#243C84", classes: ["fund"] },
  { id: "tiscofunds", nameEn: "TISCO My Funds", nameTh: "ทิสโก้ มาย ฟันด์", color: "#246CB4", classes: ["fund"] },
  { id: "mfcwealth", nameEn: "MFC Wealth", nameTh: "เอ็มเอฟซี เวลธ์", color: "#CC0C0C", classes: ["fund"] },
  { id: "ktamfunds", nameEn: "KTAM Smart Trade", nameTh: "กรุงไทย สมาร์ท เทรด", color: "#0CB4E4", classes: ["fund"] },
  { id: "eastspring", nameEn: "Eastspring M Choice", nameTh: "อีสท์สปริง เอ็ม ชอยส์", color: "#E42424", classes: ["fund"] },
  { id: "oneam", nameEn: "ONEAM", nameTh: "วันแอสเสท", color: "#3C546C", classes: ["fund"] },
  { id: "lhfund", nameEn: "LHFund Online", nameTh: "แอลเอชฟันด์ ออนไลน์", color: "#0C9C9C", classes: ["fund"] },
  { id: "orbixinvest", nameEn: "Orbix Invest", nameTh: "ออร์บิกซ์ อินเวสต์", color: "#E4546C", classes: ["fund"] },
  { id: "mtsgold", nameEn: "MTS Gold", nameTh: "ออมทอง x แม่ทองสุก", color: "#FC0C3C", classes: ["gold"] },
  { id: "mtsgoldx", nameEn: "MTSGoldX", nameTh: "เอ็มทีเอส โกลด์เอ็กซ์", color: "#0C2454", classes: ["gold"] },
  { id: "ausiris", nameEn: "Ausiris", nameTh: "ออสิริส", color: "#0C2454", classes: ["gold"] },
  { id: "allgold", nameEn: "ALLGOLD", nameTh: "ออลโกลด์ ออโรร่า", color: "#FC9C0C", classes: ["gold"] },
  { id: "ylg", nameEn: "YLG Gold", nameTh: "วายแอลจี", color: "#CCB46C", classes: ["gold"] },
  { id: "gold2go", nameEn: "GOLD2go", nameTh: "โกลด์ทูโก อินเตอร์โกลด์", color: "#0C9CE4", classes: ["gold"] },
  { id: "goldinvest", nameEn: "GCAP Gold Invest", nameTh: "โกลด์ อินเวสต์ จีแคป", color: "#0C2454", classes: ["gold"] },
  { id: "thongtae", nameEn: "Thongtae", nameTh: "ทองแท้ ไชน์นิ่งโกลด์", color: "#540C24", classes: ["gold"] },
  { id: "dimeinvest", nameEn: "DIME Invest", nameTh: "ไดม์ อินเวสต์", color: "#F04E98", classes: ["stock", "fund"] },
]);

const KNOWN = new Set<string>(INVEST_APPS.map((app) => app.id));

/** True when the id is one of the investment apps (not a bank, wallet or cash). */
export function isInvestApp(id: string): boolean {
  return KNOWN.has(id);
}

/** The asset classes an investment app can hold, in manifest order; empty for an unknown id. */
export function investAppClasses(id: string): readonly AssetClass[] {
  return INVEST_APPS.find((app) => app.id === id)?.classes ?? [];
}
