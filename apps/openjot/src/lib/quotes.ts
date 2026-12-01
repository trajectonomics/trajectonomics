// The quote on the Info hero. Each one is shown in its own language whatever the app's
// Language is, so a Thai verse stays Thai on an English phone and the reverse.

export interface Quote {
  text: string;
  author: string;
}

export const QUOTES: readonly Quote[] = [
  { text: "สันโดษเป็นทรัพย์อย่างยิ่ง", author: "พระพุทธเจ้า (ธรรมบท)" },
  { text: "ความไม่มีโรคเป็นลาภอันประเสริฐ", author: "พระพุทธเจ้า (ธรรมบท)" },
  { text: "ตนแลเป็นที่พึ่งแห่งตน", author: "พระพุทธเจ้า (ธรรมบท)" },
  {
    text: "Beware of little expenses; a small leak will sink a great ship.",
    author: "Benjamin Franklin",
  },
  { text: "Price is what you pay. Value is what you get.", author: "Warren Buffett" },
  {
    text: "It is not the man who has too little, but the man who craves more, that is poor.",
    author: "Seneca",
  },
  {
    text: "Annual income twenty pounds, annual expenditure nineteen nineteen and six, result happiness.",
    author: "Charles Dickens, David Copperfield",
  },
];

/**
 * The quote for a `random` in 0-1, the way `Math.random()` gives it: the index is
 * floor(random * length), clamped so a 1 or a stray value still lands on a quote.
 */
export function pickQuote(random: number): Quote {
  const index = Number.isFinite(random)
    ? Math.min(QUOTES.length - 1, Math.max(0, Math.floor(random * QUOTES.length)))
    : 0;
  return QUOTES[index];
}
