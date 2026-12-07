---
status: accepted
---

> Amended on 2026-12-07: the Thai copy of every page is served at its own `/th/` address, which every visitor
> reaches and a crawler can index, and `/th` answers 301 to `/th/` rather than to `/`; see
> [ADR 0047](./0047-thai-pages-have-crawlable-urls.md).

# Thai is the Default Language, through one shared rule

The Site answered English when nothing chose: the stored choice, then `Accept-Language`, then
`cf-ipcountry`, then English ([ADR 0020](./0020-the-site-has-one-address.md)). On 2026-11-30 the owner
made Thai the Language a visitor gets when no signal chooses, and this record amends ADR 0020's order.
The rule moves into `@trajectonomics/language`, so the Site and any later static site read the same one.

## Decision

- **The order is: the stored choice, the browser Language, the country, the crawler's English, the
  Default Language.**
  1. The Language choice cookie `traj_lang` always wins. Unchanged.
  2. Else `Accept-Language`: the highest positive quality among supported Languages wins, and the first
     listed tag wins a tie. Unchanged.
  3. Else `cf-ipcountry`: `TH` selects Thai, unless a `th` tag at quality zero rejects it. Unchanged.
  4. Else, when the header names no browser Language at all (missing, empty, or nothing but `*`) and the
     country is known but chooses no Language, the answer is English, so a crawler that sends no
     `Accept-Language` keeps reading English.
  5. Else the Default Language, Thai. A `q=0` tag that rejects Thai makes the answer the first supported
     Language that is not rejected; if every Language is rejected, the answer is still Thai.
- **Thai is one constant.** `DEFAULT_LANGUAGE` in `packages/language/src/config.ts` is the one place to
  change it, and `NO_BROWSER_LANGUAGE_ABROAD` beside it is the one place to change the crawler's English.
  No consumer writes either answer again.
- **The country map has one source.** The package owns `COUNTRIES` (`th` claims `TH`), and the Site's
  `LanguageEntry` no longer carries a country list.
- **English stays the root language, not the default.** The Language built at the assets root is still
  English: the canonical home, `llms.txt`, the Not-found page and the blog path. `ROOT_LANGUAGE` names
  that build fact, and it no longer decides what a visitor gets.
- **The rule is pure and shared.** `chooseLanguage` takes the stored choice, the header, the country and
  the Default Language, and returns a Language: data in, data out, no I/O and no clock. The Site's Worker
  passes the request's values and nothing else.

## Considered Options

- **Keep English as the default.** Rejected by the owner on 2026-11-30: Thai is the Site's first audience.
- **Answer Thai everywhere, including to a crawler with no signals.** Rejected: a search engine that sends
  no `Accept-Language` would index Thai, and the English root language is what the canonical and
  `llms.txt` describe.
- **Keep the rule in `apps/site`.** Rejected: the order is the Site's product decision, and a second static
  site should not copy it. The package is the one place it lives.
- **Make the country override an explicit rejection of Thai.** Rejected: a `th` tag at quality zero still
  means Thai is not acceptable, as ADR 0020 decided.
