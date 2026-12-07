# ADR 0009: One multilingual URL rule for the static sites

## Status

Accepted, 2026-12-07 (owner, thread "Crawlable Thai URLs"; `apps/site` ADR 0047 is the first
record that applies it). It amends the URL rule of
[`apps/site` ADR 0020](../../apps/site/docs/adr/0020-the-site-has-one-address.md), and it does not
change root [ADR 0001](0001-trajectonomics-is-the-platform.md).

## Context

The static sites serve one host, `trajectonomics.com`, and each product or section is mounted at its
own path (ADR 0033 in `apps/site`). Two Languages are built: English and Thai. Until now the two
disagreed on the URL. The Site built Thai at a build path that no crawler could index, and the blog
built its Thai tree under `/blog/th/`. A search engine that sees one address per page cannot choose
the right Language for a reader, and a shared Thai link must stay Thai when someone opens it.

## Decision

- **Every page built in more than one Language has a URL in each.** English sits at the app's own
  path, and Thai sits under the Thai prefix: `/openjot/` and `/th/openjot/`, `/` and `/th/`.
- **Each copy names itself and every other copy.** The canonical is the copy's own absolute URL. Each
  copy carries `hreflang` alternates for every Language it is built in, and `x-default` names the
  English copy.
- **A single-language app keeps its path.** `/docs/` and `/data/` stay at `/docs/` and `/data/` until
  they are translated; they gain a Thai copy under `/th/` only when that copy exists.
- **A root address follows the visitor, and a Thai address does not.** A root address answers the
  Language the visitor's signals choose, and redirects a Thai visitor to the Thai copy. A Thai address
  answers Thai for every visitor, so a crawler and a shared link always reach the page they name.
- **Old prefixes redirect to the same page in English.** `/en/...` answers 301 to the root copy.

## Consequences

- The blog's Thai tree stays at `/blog/th/` for now (blog ADR 0003), because `apps/blog` is outside
  this rule's first change. The Site's `/th/blog/` answers 301 to `/blog/th/`, so a Thai link reaches
  the post. Moving the blog's Thai tree under `/th/blog/` is a later change, in `apps/blog`.
- Each product page's sitemap entry lists every Language's copy with the same alternates, so a crawler
  reads one list of ten addresses for five pages.
- A new Language adds one copy of every multilingual page and one entry in each alternate list. The
  build checks enforce it: a page missing an alternate fails the build.
