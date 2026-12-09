# ADR 0011: The blog has a hub page per product

## Status

Accepted, 2026-12-09. Adds a page per Product to each Language Tree that
[ADR 0003](0003-interface-language-and-post-language-are-separate.md) and
[ADR 0009](0009-the-thai-tree-moves-to-the-prefixed-blog-path.md) describe. The FAQ it shows left the
OpenJot landing page in the Site's [ADR 0049](../../../site/docs/adr/0049-the-openjot-page-is-one-hero-and-one-strip.md).

## Context

The front page filters Posts by Product with `?product=openjot`. A filtered list is one address with
no page of its own: the page's canonical is `/blog/`, so no crawlable address gathers OpenJot's guides.
The OpenJot landing page no longer states its questions, and those answers had no other home.

## Decision

- **A hub page per Product, in every Language Tree.** `/blog/openjot/` in English, `/th/blog/openjot/`
  in Thai. `HUB_PRODUCTS` in `src/lib/hubs.ts` lists the hubs. A hub lists every Post whose `products`
  names its Product and that is written in the hub's Language, grouped by Post Type and newest first.
- **A hub states what a search engine reads.** Its own `<title>`, meta description, canonical and
  reciprocal `hreflang` (`x-default` on the English address), a `BreadcrumbList` (Blog, then OpenJot),
  and a `FAQPage` that states exactly the five questions the page shows. It has a sitemap entry with
  the newest edit of its Posts, and the English hub is listed in `llms.txt`.
- **A route names its Product as a static folder.** The routes are `src/pages/openjot/index.astro` and
  `src/pages/[lang]/openjot/index.astro`. Astro's `routeComparator` (`astro/dist/core/routing/priority.js`)
  sorts two dynamic routes of the same shape by their pattern text, so a `[product]` route would share its
  shape with `[lang]` and `[type]/[slug]` and have no static segment to tell them apart. A test
  checks that no hub name is a Language or a Post Type folder, and that both route files exist.
- **A Post about a hub's Product shows its trail** above the title, "Blog › OpenJot" (each step a
  link), and states the same `BreadcrumbList` with the Post as its last step.
- **The front page links each hub** from its heading row, beside the filter bar. The filter bar is
  hidden until JavaScript runs, so a link there would be missing for a reader without it.
- **The title suffix is `Trajectonomics` in both Languages**, so a Post's `<title>` ends with the
  organisation's name. A hub's title is written in full.

## Consequences

- A Post joins or leaves a hub by its `products` field. No list is kept by hand, and the sitemap and
  `llms.txt` follow the same field.
- Adding a product means one line in `HUB_PRODUCTS`, its content in `hub-copy.ts`, its copy in the two
  Language files, and two route files. The type checker refuses a product that has no copy.
- The FAQ's answers are the hub's copy and its structured data at once, so one edit changes both. The
  copy is the owner's, and the Thai copy passed the Thai check (AGENTS.md rule 9) before it shipped.
