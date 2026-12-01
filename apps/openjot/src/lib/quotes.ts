// The quote on the Info hero, in the app's Language: a Thai app shows one of the Thai
// verses, an English app one of the English quotes, never a mix.

export type QuoteLanguage = "en" | "th";

export interface Quote {
  text: string;
  author: string;
  lang: QuoteLanguage;
}

export const QUOTES: readonly Quote[] = [
  { text: "สันโดษเป็นทรัพย์อย่างยิ่ง", author: "พระพุทธเจ้า (ธรรมบท)", lang: "th" },
  { text: "ความไม่มีโรคเป็นลาภอันประเสริฐ", author: "พระพุทธเจ้า (ธรรมบท)", lang: "th" },
  { text: "ตนแลเป็นที่พึ่งแห่งตน", author: "พระพุทธเจ้า (ธรรมบท)", lang: "th" },
  {
    text: "Beware of little expenses; a small leak will sink a great ship.",
    author: "Benjamin Franklin",
    lang: "en",
  },
  { text: "Price is what you pay. Value is what you get.", author: "Warren Buffett", lang: "en" },
  {
    text: "It is not the man who has too little, but the man who craves more, that is poor.",
    author: "Seneca",
    lang: "en",
  },
  {
    text: "Annual income twenty pounds, annual expenditure nineteen nineteen and six, result happiness.",
    author: "Charles Dickens, David Copperfield",
    lang: "en",
  },
];

/**
 * The quote for a `random` in 0-1, the way `Math.random()` gives it: the index is
 * floor(random * length), clamped so a 1 or a stray value still lands on a quote. Only
 * the quotes in `lang` are in the draw.
 */
export function pickQuote(random: number, lang: QuoteLanguage): Quote {
  const quotes = QUOTES.filter((quote) => quote.lang === lang);
  const index = Number.isFinite(random)
    ? Math.min(quotes.length - 1, Math.max(0, Math.floor(random * quotes.length)))
    : 0;
  return quotes[index];
}
