---
title: Budget from payday, not from the 1st
description: OpenJot's Month Start Day runs your budget from any day from 1 to 28, so a payday on the 25th makes the cycle the 25th to the 24th. Here is how the cycle is counted, and how the daily allowance follows it.
type: guide
products: [openjot]
publishedOn: 2026-12-07
draft: false
cover:
  src: /blog/posts/budget-from-payday/cover.webp
  alt: A dark illustration of a budget dial and three spending bars, with the title "Budget From Payday" and the kicker "GUIDE · OPENJOT" in the top sky.
  width: 1024
  height: 1024
---

Most budgets start on the 1st, but your money may not. If you are paid on the 25th, a budget that resets on the 1st splits every pay cycle in two. [OpenJot](https://trajectonomics.com/openjot/) lets the month start on any day from 1 to 28, so a budget can follow your payday. You set it once, during onboarding or in Settings, and the periods the app shows follow it.

The limit is 28 because that day exists in every month. A value of 29, 30 or 31 is clamped to 28 in both the app and the backend ([`period.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/period.ts), [`analytics.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/analytics.rs)).

## How a custom cycle is counted

Say you are paid on the 25th. Your cycle runs from the 25th of one month to the 24th of the next. The app's own comment gives the same example: with a start day of 25, the period 25 Oct to 24 Nov 2026 is keyed `2026-10`, the calendar month it starts in ([`period.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/period.ts)).

The backend works it out the same way. Any date before the start day belongs to the previous cycle, and each cycle ends the day before the next one starts ([`compute_month_period_on` in `analytics.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/analytics.rs)).

## How the daily allowance follows the cycle

A budget card in Summary shows **Avg. daily left**, the money still free in the budget spread over the days still left. The backend counts it this way ([`analytics.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/analytics.rs), the budget block):

- `total_days` is the length of the cycle itself, not of the calendar month.
- `elapsed_days` counts today, and `days_remaining` is `total_days` minus `elapsed_days`.
- The daily figure is the remaining amount divided by `days_remaining`. On the last day it is the whole remainder.

So the number reads the cycle you were paid into, and it changes length with the cycle. For example, a 10,000 baht budget for the 25 Oct to 24 Nov cycle has 31 days. On 1 Nov, 8 days have elapsed, so 23 remain. With 3,000 baht spent, 7,000 ÷ 23 is about 304 baht a day. This is arithmetic from the formula above, not a screen capture.

The screen is [`SummaryView.svelte`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/components/SummaryView.svelte), where the card shows "Avg. daily left".

## What it costs

A custom cycle is free in OpenJot. The compare table lists "Custom month start" as free ([OpenJot vs MeowJot](/blog/compare/openjot-vs-meowjot/), checked 24 Nov 2026). The same post says MeowJot keeps custom month cycles in its Silver plan.

## Set it up

1. Open onboarding and find **Month Start Day**, or open Settings. The onboarding hint reads "The day your month starts, like payday." The control stops at 1 and 28 ([`Onboarding.svelte`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/components/Onboarding.svelte)).
2. Pick your payday. Check the cycle label on Home: a start day other than 1 shows a range such as "25 Oct - 24 Nov" instead of a month name ([`+page.svelte`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/routes/+page.svelte)).

Related reading: [Install OpenJot on Android](/blog/guides/install-openjot-on-android/), [Track wealth and spending](/blog/guides/track-assets-and-expenses/), [Auto-track Thai bank slips](/blog/guides/auto-track-thai-bank-slips/) and [Import Thai credit card statements](/blog/guides/import-thai-credit-card-statements/). For the app itself, see [OpenJot](/openjot/).
