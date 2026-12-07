# ADR 0009: A prefixed Language Tree moves from /blog/<lang>/ to /<lang>/blog/

## Status

Accepted, 2026-12-07. Moves the Thai Language Tree that
[ADR 0003](0003-interface-language-and-post-language-are-separate.md) placed under the blog's base.
It keeps [ADR 0004](0004-the-blog-is-served-under-the-sites-host.md)'s one host and one Worker.

## Context

Multilingual static sites on `trajectonomics.com` are moving to one shared address shape,
`/<lang>/<app>/` (and `/<lang>/` for the Site itself), with English at the root and each other
Language under its top-level prefix. Single-language apps (`/docs/`, `/data/`) stay at their root
paths until translated. Previously the blog put its Thai tree inside its own path at `/blog/th/`,
while the Site negotiated language on one URL and 301-redirected `/th/*` to `/`. Moving the blog's
prefixed tree to `/th/blog/` aligns it with the Site's crawlable `/th/...` rollout.

## Decision

- **The Thai tree is `/th/blog/`.** English stays at `/blog/`, unchanged, and English is still the
  root tree and the `x-default` alternate. `treePath` builds `/<lang>/blog<path>` for every prefixed
  Language and `/blog<path>` for the root.
- **The built files do not move.** Astro keeps `base: "/blog"`, so the Thai pages still build to
  `dist/th/...`, and the shared files (`/blog/_astro/*`, `/blog/posts/*`, `/blog/brand/*`) stay served
  once. The Worker reads `/th/blog/<path>` as `/blog/th/<path>` (`buildPathOf`) and rewrites the
  assets' redirects back to the public address, so `/blog/th/` never reaches a reader.
- **The old Thai addresses answer one 301, straight to the final address.** `/blog/th/...` on the
  Site, and `blog.trajectonomics.com/th/...` and `/blog/th/...` on the old host, go to `/th/blog/...`.
  A moved Post's old address goes to its current address in that single redirect. The Worker answers
  these itself, because `_redirects` is read only under the blog's base.
- **Canonicals, `hreflang`, the sitemap and `llms.txt` name the public address.** A Thai page
  passes its `/th/blog/...` path as its canonical. The build fails on any `/blog/th` address.

## Consequences

- Every Thai link inside a Post, and every Thai address in the sitemap and `llms.txt`, is
  `/th/blog/...`. A Thai Translation links to other Posts in its own tree at that address.
- The Site's header still links `/blog/th/` from its Thai pages. That address now answers one
  redirect; the Site moves its link in its own change.
- Adding a prefixed Interface Language now means a new `/<lang>/blog/` route in
  `wrangler.jsonc`'s `routes` and `run_worker_first`, and no change to the built layout.
