---
status: accepted
---

# The Blog measures pageviews from the page itself

The Blog reported nothing about its readers, so nobody could say whether a Post was read or found through a search engine. The owner asked for it to be measured on 2026-11-30, as the Site and the Docs Portal already are; the three share one PostHog project and one ingestion key. Its pages are whole documents served under `/blog/` by the `blog` Worker; the Blog has no client-side router, so a pageview is one document load.

## Decision

1. **PostHog is the Blog's analytics service.** The project is `268299` on the EU host, the same project the Site and the Docs Portal write to. Its ingestion key is public by design — it can only write events — so it is committed in `src/lib/analytics/posthog.ts`.
2. **The page posts the event itself.** It sends a JSON body to `https://eu.i.posthog.com/i/v0/e/` with `navigator.sendBeacon` and a `text/plain` body, falling back to `fetch` with `keepalive`. No `posthog-js`, no third-party script, no banner and no cookie of the Blog's own.
3. **One pageview per document load.** The Blog has no client-side router, so `$pageview` is sent once when the page's script runs. A reader who opens another page loads another document and is counted again.
4. **The reader's id comes from the Site's cookies, and only with their yes.** The Blog reads `traj_consent` and `traj_vid` from `document.cookie` and never writes either. A reader who granted consent is counted under the Site's visitor id; anyone else gets a fresh id per pageview, and the event says `consent: "cookieless"`. `$process_person_profile` is `false` on every event, so PostHog keeps no person.
5. **Only the production host is measured.** The page sends nothing unless `location.hostname` is `trajectonomics.com`, which keeps `workers.dev` and `localhost` out of the project without a build flag the served page could not read.
6. **An opt-out wins.** A reader whose browser reports `navigator.doNotTrack === "1"` or `navigator.globalPrivacyControl === true` is not measured at all.
7. **The payloads are pure functions with tests.** `pageviewProperties`, `capturePayload`, `shouldSend` and `readerIdentity` live in `src/lib/analytics/` beside their unit tests; only `client.ts` touches the browser. `src/layouts/Layout.astro` loads it with one ordinary Astro `<script>` so every page counts, the Not-found Page included.

## Considered Options

- **`posthog-js`.** Rejected: it is a third-party script of 40 KB or more loaded from another origin, and this measurement needs one event per document.
- **A pageview in the Worker from request logs.** Rejected: Workers Static Assets logs say a file was fetched, not which document a reader opened.
- **The Docs Portal's Client Router hook.** Rejected: the Blog loads no Client Router, so a page-load event would never fire and the first page would be the only one counted.
- **No analytics.** Rejected by the owner's request; the Blog would keep no evidence of which Posts are read, from where, and in which Language.

## Consequences

- Which Posts are read, from where and in which Language becomes a number.
- The Blog writes to a third party on the reader's behalf. It sends no cookie, no id that survives the page, and no content of the page; it sends the address, the referrer, the title and the `lang`.
- A reader with JavaScript off is not measured at all. That is an absence of evidence, not zero readers.
- The numbers follow the Site's cookie choice as the Docs Portal's do ([docs ADR 0016](https://github.com/trajectonomics/trajectonomics/blob/main/apps/docs/docs/adr/0016-the-portal-follows-the-sites-cookie-choice.md)).
