// The amount half of search: a query that is only a number also matches each record's
// amount, so "539" finds ฿539.00 and ฿1,539.50. The app's own backend keeps the same
// rule in Rust (`amount_pattern` in src-tauri/src/commands.rs); this twin covers the
// Demo build's in-memory backend (src/lib/demo/commands.ts).

/**
 * The needle to find inside an amount written in baht with two decimals, or `null` when
 * the query is not an amount. Commas, spaces, a baht sign and a trailing "baht", "thb" or
 * "บาท" are cleaned out first, and a trailing dot is dropped. A single bare digit is not
 * an amount (too many records would match it), but a decimal is: "5.5" is allowed.
 */
export function amountNeedle(query: string): string | null {
  let cleaned = query.toLowerCase().replace(/[,\s฿]/g, "");
  for (const suffix of ["baht", "thb", "บาท"]) {
    if (cleaned.endsWith(suffix)) {
      cleaned = cleaned.slice(0, -suffix.length);
      break;
    }
  }
  cleaned = cleaned.replace(/\.+$/, "");
  return /^(?:[0-9]{2,}(?:\.[0-9]{0,2})?|[0-9]+\.[0-9]{1,2})$/.test(cleaned) ? cleaned : null;
}
