# ADR 0018: Product stats are pulled hourly and kept per day

## Status

Accepted, 2026-11-30. Follows [ADR 0001](0001-static-pages-cached-read-api.md): no data bakes into
the build.

## Context

The data site already publishes usage totals from the collector's hourly ingest, but nothing showed
the four numbers the organisation actually watches: weekly people, GitHub stars, npm downloads and
annual recurring revenue. Each number has a different owner, so none of them arrives through the
collector's auth-token ingest. The product page needs them without a rebuild when a vendor changes
its figure.

## Decision

- **Four outside sources, one hourly tick.** The Worker's existing cron pulls PostHog (`weekly_people`),
  GitHub (`github_stars`), npm (`npm_weekly_downloads`) and Polar (`arr_usd_cents`) with `Promise.allSettled`
  and writes one row per metric per UTC day into `product_metric`. `fetched_at` records the last
  successful read. Revenue is Polar's own `annual_recurring_revenue`, in integer cents, with a null
  figure read as zero; the Worker never computes it from subscriptions.
- **A weekly person is an install, not a run.** PostHog counts distinct ids that ran
  `traj_command_run` on at least two different UTC days in the last 35 days, and at least once in
  the last 7. The owner's machines are left out. Package scanners and one-off sandboxes run once on
  one day and are not people. The HogQL query selects only `count()` in its result: no id returns
  from PostHog or enters D1.
- **Secrets are optional.** A missing PostHog key or Polar token skips that metric with one warning.
  A failed or malformed source is left out of the hour's rows, so its earlier row keeps standing and
  the page shows the last good value with its own `fetched_at`. GitHub's token is optional; npm needs
  none.
- **The owner exclusion fails closed.** An empty, missing or partly invalid owner-id list skips
  `weekly_people` entirely; only a list of valid UUIDs is quoted into the query.
- **Outbound reads time out.** Every vendor fetch is aborted after 10 seconds, so one slow source
  cannot hold the hourly tick open.
- **The read serves aggregates only.** `GET /data/api/product` returns all four ids, each with its
  newest row and an ascending daily series capped at 90 days, cached for 15 minutes. No id, event or
  vendor detail leaves the Worker.
- **No breakdowns until ten weekly people.** Command, version and operating-system breakdowns would
  each rest on too few distinct installs to mean anything. They appear only once the people figure
  reaches ten a week.

## Consequences

- A vendor outage shows an older number with its real fetch time, never a zero.
- A metric with no goal yet (`npm_weekly_downloads`, `arr_usd_cents`) shows its number and sparkline
  with no progress bar.
- The count comes from anonymous events anyone could send, so a sudden jump is checked before it is
  believed.
- Adding a fifth metric means a new id and a source; `product_metric` is one row per metric and
  day, so it needs no migration. The page and the read shape change together, with the body's
  cache-key shape (`PRODUCT_SHAPE`) bumped. [ADR 0020](0020-page-views-join-the-product-read.md)
  takes that path for website page views and accepts a rounded non-integer ARR.
