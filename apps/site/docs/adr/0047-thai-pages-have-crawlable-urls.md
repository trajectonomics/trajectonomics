---
status: accepted
---

> Amends [ADR 0020](./0020-the-site-has-one-address.md) and [ADR 0042](./0042-thai-is-the-default-language.md):
> the Thai copy of every page has its own crawlable address under `/th/`, with `hreflang` alternates that
> name both copies. The root multilingual rule is [root ADR 0009](../../../docs/adr/0009-one-multilingual-url-rule-for-static-sites.md).

# Thai pages have crawlable URLs, and the root follows the visitor

ADR 0020 gave the Site one address, so a search engine saw one English page and no Thai page could be
indexed. ADR 0042 made Thai the Default Language and kept the Thai home at a build path no address named.
Both were right for a site with one reader per address, and both kept Thai out of the index: a Thai
product page had no URL that a crawler could fetch, and a Thai reader who opened `/` saw a page that no
search result led to.

The owner asked for Thai pages a search engine can index, in 2026-12-07's thread "Crawlable Thai URLs",
and for the Thai and English copies to name each other.

## Decision

- **Every page has two crawlable addresses.** English is at the root: `/`, `/openretire/`, `/openjot/`,
  `/sync/` and `/platform/`. Thai is under `/th/`: `/th/`, `/th/openretire/`, `/th/openjot/`, `/th/sync/`
  and `/th/platform/`.
- **A Thai address answers 200 Thai for every visitor.** The Worker never sends a visitor away from `/th/`,
  whatever the browser, the country, the stored choice or the crawler says. A crawler and a shared Thai
  link always reach the Thai page they name.
- **A root address follows the visitor.** The Worker runs the Language rule (ADR 0042). A visitor whose
  Language is Thai is sent with a 302 to the same page under `/th/`, with the query string kept and
  `Cache-Control: no-store`. Every other visitor gets the English page with 200. A crawler that names
  no Language and comes from abroad reads English (`NO_BROWSER_LANGUAGE_ABROAD`).
- **The Language menu goes to the copy in the chosen Language.** An entry links `<page in that Language>?lang=<code>`,
  so `/openjot/?lang=th` answers 302 to `/th/openjot/`, and `/th/openjot/?lang=en` answers 302 to `/openjot/`.
  The query's other parameters stay. A code the Site does not speak stores nothing and keeps the page's own
  Language.
- **Each copy names itself and every other copy.** The canonical and `og:url` are the copy's own absolute
  URL. Every indexed page carries `hreflang="en"`, `hreflang="th"` and `hreflang="x-default"`: the two
  copies name each other, and `x-default` names the English copy. The Sitemap lists all ten addresses,
  each `<url>` with the same three alternates.
- **Old addresses keep answering.** `/en` and `/en/*` answer 301 to the English copy of the page, or to
  `/`. A path without its slash answers 301 to the slashed address, keeping the query. `/th` answers 301
  to `/th/`, so it no longer goes to `/`. Until `apps/blog` mounts `/th/blog*`, `/th/blog/` answers a
  non-cached 302 (`Cache-Control: no-store`) to `/blog/th/` so browsers never cache a loop across the
  blog migration. The root-to-Thai 302 carries `Clear-Site-Data: "cache"` so returning visitors with
  the retired `301 /th/* -> /` cached do not loop.
- **Structured data and links follow the copy.** The OpenJot page's WebSite, MobileApplication and FAQPage
  name the copy's own URL. The MobileApplication names its download (`/openjot/download`) and its
  screenshot (`/openjot/home.webp`) and lists the features in its Language. The header, the footer and the
  organisation home link the Thai copies on a Thai page.

## Considered Options

- **Keep one address and add `hreflang` to the English page only.** Rejected: a Thai copy named nowhere
  stays unindexed, and `hreflang` needs both URLs to be reachable.
- **Redirect `/th/...` away to the root, as ADR 0020 did.** Rejected: it made the Thai copy unfetchable for a
  crawler, which is the defect this record fixes.
- **Serve Thai at the root for Thai visitors, and English at `/en/`.** Rejected: it moves the root's
  answer to a second URL the owner did not ask for, and a 200 at the root for two Languages is the case
  ADR 0020 gave up.

## Consequences

- ADR 0020's statements "one address, one canonical, one `x-default`, no per-Language alternate" and "Thai
  is not indexed" no longer hold; ADR 0042's "`/th` answers 301 to `/`" and "the Thai home is not linked,
  listed, canonicalized or advertised" no longer hold either. The build checks and the local probe now
  enforce the rules in this record.
- The Language menu's links change from `/?lang=<code>` to `<page>?lang=<code>`, so the page a visitor
  reads stays the page they chose.
- A Thai visitor who opens `/` is sent to `/th/` once, so the first Thai load is one redirect longer, and
  the response is never cached (`Cache-Control: no-store`).
- Deployment: the Router must not declare `locales` on the `/` route (web-router#32), or `/th/...` cannot
  reach the Site. This record does not change the Router, and the probe cannot see it.

> Amended 2026-12-08 ([ADR 0049](./0049-the-openjot-page-is-one-hero-and-one-strip.md)): the OpenJot page has no FAQ, so its Structured data has no `FAQPage`.
