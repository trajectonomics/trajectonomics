# Glossary

The blog's words. Code, tests, commit messages and pull request titles use them exactly; a synonym
in a diff is a defect. The Theme and brand words (Theme, Theme role, Favicon Set, Brand Typeface)
are `packages/brand`'s.

## Post

One published article on the blog, one Markdown file under `src/content/posts/`. Every Post has
exactly one **Post Type**.

## Translation

One Post written in one **Post Language**: `src/content/posts/<slug>/<language>.md`. A Post's
Translations share its type, Products, publication date, last-edit date, draft flag and cover image.

## Post Language

A Language a Post is written in, one per **Translation**. Most Posts are not in every Language.

## Interface Language

The Language the Shell and a page's labels are read in. Each one has a **Dictionary** and a
**Language Tree**. It is separate from a Post Language ([ADR 0003](docs/adr/0003-interface-language-and-post-language-are-separate.md)).

## Root Language

The Interface Language built at the blog's base, English: the canonical front page, the
`x-default` alternate and the page a miss answers with. It is a build fact, not the Language a
request gets when nothing chooses (`ROOT_LANGUAGE` in `src/lib/languages.ts`).

## Default Language

The Language the shared rule answers when no Visitor signal chooses: Thai, the owner's decision of
2026-11-30. It lives in `@trajectonomics/language`, never in the blog.

## Language Choice Cookie

The one first-party cookie `traj_lang`, written only when a reader picks a Language in the
**Language Menu**, with a one-year lifetime. On `trajectonomics.com` it names
`Domain=trajectonomics.com`, so the Site, the blog and the auth pages read the same choice; the
writer also expires the old host-only cookie first. A request that carries several values uses the
last one the rule speaks ([ADR 0006](docs/adr/0006-the-front-page-follows-the-shared-language-rule.md)).

## Language Choice Parameter

The query parameter `lang` a **Language Menu** entry carries. The Worker stores the choice it names
and redirects to the same page with every other parameter kept byte for byte.

## Language Tree

Every page of the blog in one Interface Language: English at the blog's base (`/blog/`), every
other Language under its own top-level prefix, such as `/th/blog/`. Every Post has a page in every tree.

## Dictionary

Every word one Interface Language shows outside a Post: `src/lib/dictionary-<language>.ts`.

## Fallback

What a page shows when its Post has no Translation in the page's Interface Language: the English
Translation, else the Post's own, with a notice that says so. A page that falls back is not indexed
in its own right: its canonical is the native page.

## Language Menu

The header's links to the same page in every Language Tree, each named in its own Language. A link
also stores the choice in the shared `traj_lang` cookie, so the Site, the blog and the auth pages
serve that Language too (ADR 0005, ADR 0006).

## Post Type

What kind of Post it is, in the front page's order: `compare`, `release`, `guide`, `essay` or
`news`. The front page filters by Post Type, Post Language and Product, in one bar.

## Product

One of our products a Post is about (`traj` or `openjot`); empty for general posts. Every
Translation of a Post carries the same `products` list.

## Hub

The page one **Product**'s Posts are gathered on, at `/blog/<product>/` in each Language Tree
(`/th/blog/<product>/` in Thai). It lists every Post about the Product that is written in the tree's
Language, grouped by **Post Type**, and states the FAQ the page shows ([ADR 0010](docs/adr/0010-the-blog-has-a-hub-page-per-product.md)).
The Products with a hub are `HUB_PRODUCTS` in `src/lib/hubs.ts`.

## Compare Page

A structured template for a `compare` Post: two **Subjects** set against each other in a spec table
with an owner-written **Verdict**, rendered from one content entry. General comparison Posts (such
as multi-way tier or budget breakdowns) also use Post Type `compare`.

## Subject

One of the two things a Compare Page compares, such as `traj` or a vanilla agent.

## Vanilla Agent

A coding agent working alone, with no `traj` available.

## Verdict

The Compare Page's judgement of which Subject is better, and for what. Owner-written, never written
by an agent.

## Owner-written Value

A value only the owner writes: the Verdict and each row's better side. Until the owner writes it, a
**Placeholder** marks it, and a published Post that still carries one fails the build.

## Placeholder

The token `[OWNER TO WRITE]`, standing for an Owner-written Value not written yet.

## Site Home

`https://trajectonomics.com/`: the Site's landing page, which the header's brand mark links to.

## Docs Portal

The product documentation at `/docs/` on the Site, which the header's Docs link names.

## Shell

The header, the dark footer and the Not-found page that every page sits inside.

## Not-found Page

`404.html`, the blog's own 404 body inside the Shell, answered for every miss.
