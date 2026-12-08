---
status: accepted
---

# The home states the goal, and OpenRetire gets its own page

On 2026-12-03 the owner asked for the Site's root to become the organisation's home rather than the
OpenRetire product's home. Until this record, `/` was the product landing page: its hero was the live
Dashboard ([ADR 0035](./0035-the-hero-is-the-live-demo.md)), its Features, agents section and FAQ
described OpenRetire, and the page's share card, structured data and install window were the product's.
OpenJot already had a page of its own at `/openjot/` ([ADR 0032](./0032-the-site-serves-openjot-at-openjot.md)),
and the organisation had no page that stated what it is for.

The owner's request: the root names the goal — informed decisions about money — and presents both
products, one card each, before any product's detail. OpenRetire keeps everything the root used to
say, at `/openretire/`, in the shape the OpenJot page already has.

## Decision

- **The root is the organisation's home.** `OrgHome.astro` renders one hero that states the goal and
  one button down to the products, a Products section with an OpenRetire card first and an OpenJot
  card second, a "How we build" section with the four principles, and a "Built in the open" section
  that links the data site, the blog, the docs and the GitHub repository. The header gains an
  OpenRetire link before OpenJot, and the org home marks neither as current.
- **OpenRetire keeps the old home's words and machinery at `/openretire/`.** The hero, the live
  Demo window, Features, the agents comparison, the FAQ and the install window move to
  `OpenRetirePage.astro` unchanged, with the product's Dictionary renamed from Trajectonomics to
  OpenRetire. The page keeps the SoftwareApplication and FAQ structured data (ADR 0030), the chart
  share card (ADR 0036) and the canonical address `https://trajectonomics.com/openretire/`.
- **The root states the Site and the Organisation.** Its structured data names the WebSite at the one
  address in the page's Language, and the Organization; OpenRetire's page keeps the Organization, its
  SoftwareApplication and the FAQ, and no WebSite node of its own. The root's share card is a text
  card that prints the headline and both product names; neither card claims a product fact the root
  does not show. The root is now one Language's home at the one clean URL, as before, and the Worker
  resolves the Language for it and for every product page
  ([ADR 0020](./0020-the-site-has-one-address.md), [ADR 0042](./0042-thai-is-the-default-language.md)).
- **Crawlers see the same split.** `sitemap.xml` lists `/openretire/`, the root `llms.txt` opens with
  the organisation and its goal and links both product pages, and `llms-full.txt` keeps OpenRetire's
  facts under its own OpenRetire heading pointing at `/openretire/`.
- **Old links keep working.** A request to `/openretire` answers a 301 to `/openretire/`, exactly as
  the other page addresses do, and the Thai build path `/th/openretire/` is never an address.

## Consequences

- ADR 0035's hero and ADR 0039's "the home wins the hero" now describe OpenRetire's page, not the
  root; ADR 0020's one-address rule still holds for every page, now including `/openretire/`.
- The root's built-file checks judge the organisation's words: title, description, WebSite and
  Organization structured data, the org share card and the organisation footer. The product
  checks — the live window, the demo links, the FAQ block and the install window — judge
  `openretire/index.html` and `th/openretire/index.html` instead; the facts strip, the disclaimer
  and the release line belong to the product footer, so they judge every product page (OpenRetire,
  OpenJot and Sync). No check is deleted.
- The organisation home ends with an organisation footer: the brand block, the mascot, three
  columns — the two products and the live demo; the repository, the organisation and the licence;
  the docs, the blog and the data site — and the cookie reset. It carries no facts strip, disclaimer
  or release line: those state what a visitor installs and the limits they meet, which are the
  product pages' claims, so the organisation footer keeps only what the organisation does.
- The WebSite node moves to the root, the page that owns the Site's one address; OpenRetire's graph
  keeps the Organization, its SoftwareApplication and the FAQ, and its `@id`s still point at the
  same Organization, so a crawler reads the Site's name once and each product's claims on its own
  page.
- `apps/web`'s hosted Demo is still linked from the OpenRetire card on the root as well as from the
  OpenRetire page, so a visitor can meet the product before reading its page.
- The two products' words live in their own Dictionaries; the organisation's words live in
  `OrgDictionary`, one per Language, and the same keys must exist in both.

Amended by ADR 0046 (2026-12-06): the OpenRetire page drops its version pill, CLI button and agents section, its hero fits one screen in two columns from 64 rem, and the product footer loses its CLI links, its third fact and its release line.

> Amended 2026-12-08 ([ADR 0052](./0052-every-page-ends-with-the-organisation-footer.md)): no page has a product footer any more. Every page ends with the organisation footer, and the disclaimer is OpenRetire's alone, after its FAQ.
