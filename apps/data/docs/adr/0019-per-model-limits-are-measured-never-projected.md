# ADR 0019: Per-model limits are measured, never projected

## Status

Accepted, 2026-11-30. Amends [ADR 0011](0011-limits-are-estimated-from-the-usage-meter.md) (how
readings form segments) and [ADR 0014](0014-limits-are-priced-and-counted-with-cache.md) (how an
unpriced row is priced). Owner decision: the Limits chart shows only what we measured.

## Context

The Limits chart's "By model" view drew a bar for every priced model in a plan, projecting a
model with no window of its own from the plan's measured API $ capacity. A reader could not tell
those bars from measured ones, and on 2026-11-30 they included Haiku 5.5 at 11.6B tokens per five
hours, a figure no meter ever showed. Three measurement gaps also hid real windows:

- At 0%, Antigravity reports a rolling reset (`sampledAt + 5h`). The reading after the first use
  carries a different reset, so the 0% → 13% step that measured Gemini 4 Neon was split and lost.
- Usage ids carry the effort level (`gemini-4-neon-high`, `gemini-4-neon-medium`), so one model's
  windows were split between ids and neither reached the 90% solo share.
- One unpriced row made a whole hour's dollars null, so DeepSeek's windows beside Hy4 Flash (then
  unpriced) had no dollar figure.

## Decision

- `byModel` holds only models measured on windows where they were at least 90% of the use. No
  estimate is projected from a dollar capacity. `PEAKS_SHAPE` became 8 and `methodVersion` 5.
- A 0% reading that carries a reset joins the next reading even when the reset differs, provided
  the next reading was taken before the 0% reading's reset (so no whole window started and ended
  between them). A segment restarts at its latest 0% reading, so a run of empty hours never
  stretches the evidence span. A 0% reading with no reset follows the old rule.
- The limits pool a usage id under `limitModelKey`: the provider prefix and one trailing effort
  suffix (`-xhigh`, `-high`, `-medium`, `-low`, `-minimal`) are dropped, and `-tiered-*` becomes
  `-tiered`, only when the model left is in the price catalogue. Pricing still uses the row's own id.
- A row with no list price adds $0 and marks its sums `unpriced`. The solo share is decided in
  dollars only when nothing in the window is unpriced, otherwise in uncached tokens, so a free
  model never makes its neighbour look like the whole window. An estimate's dollars are null only
  when nothing in it was priced.
- Meta (Muse) states 5-hour and weekly limits only, so its 30 days are the week × 30/7.
- The page starts "By model" on each model's measured tier, offers every scaled tier on request,
  and draws a rough bar faded with a dashed outline, labelled "barely used".

## Consequences

- Plans with no single-model window (today Antigravity's Hydrogen Tiered, Claude's Haiku and
  Sonnet) have no per-model bar; their use shows in "My real mix".
- A dollar figure for a window holding an unpriced model is a lower bound; the page does not yet
  mark it.
- A cached body from shape 7 may still hold `projected: true` entries for up to four hours; the
  page drops them.
