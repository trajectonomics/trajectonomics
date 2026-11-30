# ADR 0020: Page views join the product read

## Status

Accepted, 2026-12-01. Follows [ADR 0018](0018-product-stats-are-pulled-hourly-and-kept-per-day.md):
the same hourly tick and the same one-row-per-metric-per-day table serve a fifth figure.

## Context

The product page showed four numbers: weekly people, GitHub stars, npm downloads and annual
recurring revenue. The Site, the Docs Portal and the Blog each already post one `$pageview` event
per page to the same PostHog EU project, under `surface` `site`, `docs` and `blog`. That count is
the smallest honest measure that those pages are read, and it needs no new vendor or secret: the
Worker already holds a PostHog personal API key for the people query.

Polar's metrics schema types `annual_recurring_revenue` as an integer, a decimal number or null.
The old parser accepted only an integer, so a period whose figure arrived with cents was dropped as
malformed.

## Decision

- **One query returns the daily counts.** The tick sends the fixed HogQL query over `$pageview`
  events whose `properties.surface` is `site`, `docs` or `blog`, grouped by the UTC day of
  `timestamp`, from 89 days back to the end of today. It selects `day` and `count()` only.
- **The parser is pure and strict.** Every row must be a real `YYYY-MM-DD` day and a safe
  non-negative integer count, or the whole body is malformed. A row dated after the tick's day is
  dropped, because anyone can send a future-dated event with the public key and that must not stop
  the count. An empty result is no measurement. Days missing between the first returned day and today are stored as 0;
  no day before the first returned one is invented.
- **One tick backfills the history.** `ProductRow` carries an optional `day`, and the upsert writes
  `row.day ?? day`. The page-view source returns its whole series and the other four sources return
  one figure for the tick's day, so the existing single `DB.batch` writes the backfill and the day's
  counts together. `product_metric` already holds a row per metric and day, so no migration is
  needed.
- **The read serves five aggregates.** `site_page_views` joins `MetricId`, `PRODUCT_METRIC_IDS`,
  `PRODUCT_GOALS` (with no goal) and the product payload. `PRODUCT_SHAPE` becomes `2`, so a page
  built for five ids is never served a cached four-metric body; the page also treats a missing id
  as no measurement rather than crashing.
- **The figure is views, not people.** The page shows the sum of the last 30 UTC days ending on the
  latest day, or "since <first day>" while the series is younger, with the latest day's count "so
  far" (that day was still running when read) and one bar per day. It says in its InfoTip that these are page views, that a reader without the
  cookie looks like a new person on every view, that Do Not Track and Global Privacy Control
  suppress the count, that our own visits and some bots are included, that anyone could send these
  events, and that days are UTC.
- **Revenue is rounded, not rejected.** A finite non-negative `annual_recurring_revenue` number is
  rounded to integer cents; null stays 0; negative, NaN, infinity and strings are still malformed.

## Consequences

- The count is PostHog's `$pageview` count only: no distinct id, person or session is returned to
  the Worker or stored in `traj-data`, and no install id is needed for this metric.
- A page-view day that PostHog has not received yet is a real zero once the series has started, so
  the chart's stub is a measured quiet day, not a gap.
- Our own visits are in the count, unlike `weekly_people`, which excludes the owner's machines.
  Bots that execute the page script are counted too.
- A vendor change to the metric or the query shape can be spotted by the parser returning null:
  the tick then leaves the earlier series standing and logs one warning.
