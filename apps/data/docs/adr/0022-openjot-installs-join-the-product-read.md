# ADR 0022: OpenJot installs join the product read

## Status

Accepted, 2026-12-06. Follows [ADR 0018](0018-product-stats-are-pulled-hourly-and-kept-per-day.md)
and [ADR 0020](0020-page-views-join-the-product-read.md): the same hourly tick and the same
one-row-per-metric-per-day table serve a sixth figure.

## Context

The product read served five figures: weekly `traj` people, GitHub stars, npm downloads, annual
recurring revenue and website page views. OpenJot (Android, application id
`com.trajectonomics.openjot`) had no live install count on the data site. Google Play offers no
simple REST endpoint for install counts; Play Console writes monthly UTF-16 CSV statistics reports
into a private Cloud Storage bucket for the developer account, read by a service account granted
read-only access to Play's bulk reports.

## Decision

- **Read the overview installs CSV only.** Each hourly tick mints a fresh RS256 OAuth2 access token
  through WebCrypto against the fixed Google token URL (`https://oauth2.googleapis.com/token`) with
  the `devstorage.read_only` scope, never trusting `token_uri` from the key JSON and never caching
  the token across ticks. It fetches
  `stats/installs/installs_com.trajectonomics.openjot_<YYYYMM>_overview.csv` from Cloud Storage
  with `redirect: "manual"` and a 10-second timeout. No country, device, app-version, carrier,
  language, OS-version, rating or crash report is read.
- **Count `Active Device Installs`, not `Total User Installs`.** Closed-testing devices appear in
  `Active Device Installs` while `Total User Installs` reads zero during closed testing, so active
  device installs is the honest measure from the start.
- **Pure, strict UTF-16 parser.** A BOM (`FF FE` for UTF-16 LE or `FE FF` for UTF-16 BE) is
  required. Columns are matched by exact header name (`Date`, `Active Device Installs`, and
  `Package name` when present), never by position. Every kept row for `com.trajectonomics.openjot`
  must have a real `YYYY-MM-DD` day and a safe non-negative integer value, or the whole file fails;
  rows dated after the tick's UTC day are dropped; duplicate days take the last occurrence. A
  header-only file returns an empty list rather than failing.
- **Store each row's own report day, and handle multi-day lag.** Play's overview reports lag by
  several days, not hours. Each parsed row is stored under its own `day`, never today, so one tick
  backfills the month's series without falsifying dates. No freshness alert treats a multi-day lag
  as stale, and the tile displays `"Play report for <day>"` instead of the fetch timestamp.
- **Fall back to the previous month at month boundaries.** Because the current month's file can be
  absent (HTTP 404) or header-only for the first several days of a month, the tick reads the
  current UTC `YYYYMM` first and falls back to the previous UTC month (wrapping January to the
  previous December) if it 404s or has no data rows. If neither month yields rows, the metric is
  skipped with one warning and the last good row stands.
- **Both credentials are optional Worker secrets.** `PLAY_SA_KEY` (the service-account JSON) and
  `PLAY_REPORTS_BUCKET` (the bare bucket name, with no `gs://` and no validated prefix because Play
  uses shapes like `pubsite_prod_…`) are both Worker secrets so neither the key nor the bucket name
  appears in this public repository. Either secret missing skips the metric with one warning and
  never fails the tick. Logs never include the bucket name, key, token or response body.
- **The read serves six aggregates.** `openjot_installs` joins `MetricId`, `PRODUCT_TILE_IDS`
  (after `arr_usd_cents`), `PRODUCT_METRIC_IDS`, `PRODUCT_GOALS` (with no goal bar) and
  `product_metric` with no schema migration. `PRODUCT_SHAPE` becomes `3`, so a page built for six
  ids is never served a cached five-metric body.

## Consequences

- Only the UTC day and `Active Device Installs` enter `traj-data`; no device, country, version or
  user detail is stored or served.
- A delayed Play Console grant, missing secret or upstream outage logs one status-only warning and
  leaves the other five metrics and any prior `openjot_installs` rows intact.
- Because the tile shows the report's own day rather than the fetch hour, readers see Play's real
  reporting lag instead of a misleading timestamp.
