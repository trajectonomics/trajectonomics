---
title: Track wealth and spending together in a free Android app
description: OpenJot keeps your everyday spending, bank and e-wallet balances, funds, stocks, crypto and gold, and who owes whom in one ledger on your phone. Here is how the Wallet tab adds them up and where each number comes from.
type: guide
products: [openjot]
publishedOn: 2026-12-07
draft: false
cover:
  src: /blog/posts/track-assets-and-expenses/cover.webp
  alt: A dark illustration of a spending strip above four investment cards with a rising line, bars, a gold bar and a crypto coin, with the title "Track Wealth & Spending" and the kicker "GUIDE · OPENJOT" in the top sky.
  width: 1024
  height: 1024
---

Most money apps follow only what you spend. Your wealth sits somewhere else, in a bank balance, a fund app, a crypto exchange and a gold account. [OpenJot](https://trajectonomics.com/openjot/) keeps both in one ledger on your phone: your everyday spending, your bank and e-wallet balances, your investments, and the money other people owe you or you owe them. It is free and [open source under AGPL-3.0-only](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/LICENSE).

## Four kinds of investment

An investment is a **holding**: one asset, in one Wallet, of one asset class. OpenJot has four asset classes, and the app draws each one with its own badge ([`holdings.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/holdings.ts)):

- **Fund** (กองทุน)
- **Stock** (หุ้น), with a market of Thai (SET and mai) or US
- **Crypto** (คริปโต)
- **Gold** (ทอง)

Holdings can live in any bank, e-wallet or investment-app Wallet—for example, Dime, which is a bank Wallet—so you do not need a separate account just to track an investment. The registry also ships 58 investment apps, and each one stays hidden until you add a holding to it, so the list of accounts you see is only the ones you use ([ADR 0014](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0014-investments-are-holdings-valued-from-their-newest-price.md), [`invest_apps.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/invest_apps.rs)).

## How a holding gets its value

You never type a market price. You record a **holding check**: how many units you have, what the app says they are worth, and what you paid in total. Each check is appended, not overwritten, so the history stays ([ADR 0014](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0014-investments-are-holdings-valued-from-their-newest-price.md)).

In **v1.10.0**, each holding is valued from your latest check, and a holding that you have not checked for a while keeps its last known value rather than dropping to zero. In the **upcoming release after v1.10.0** (`main`), OpenJot also compares your latest check against a public crypto price feed from Bitkub's THB ticker ([`prices.js`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/site/prices.js)), while funds, stocks and gold continue to follow your checks.

Units are exact decimals, not floating-point numbers, so what you type is what gets stored ([ADR 0014](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0014-investments-are-holdings-valued-from-their-newest-price.md)).

## Cash and invested, side by side

The Wallet tab's header splits **Total assets** into two parts, **Cash** and **Invested** ([`WalletView.svelte`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/components/WalletView.svelte)). Invested is the sum of the known values of your holdings. An investment app's cash slot counts only once you use it, so an app that holds no cash does not ask for a balance you don't have ([ADR 0014](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0014-investments-are-holdings-valued-from-their-newest-price.md), "Wallet totals").

## Update every balance in one walk (upcoming after v1.10.0)

In the upcoming release after v1.10.0 (`main`), checking all your accounts becomes one guided session that steps through every bank slot, e-wallet and holding, one ordinary check each, with progress saved on the phone ([ADR 0021](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0021-a-balance-session-is-a-series-of-ordinary-checks.md), [`balanceSession.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/balanceSession.ts)).

## Who owes whom

Money a friend owes you, or money you owe, is a **debt** with its own direction, `owedToYou` or `youOwe`, and its own status, open, paid or forgiven ([`debts.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/debts.ts)). The rules are in [ADR 0013](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0013-money-owed-back-is-a-debt-on-a-spending-record.md) and [ADR 0015](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0015-money-the-person-owes-is-a-borrowed-debt-on-an-income-record.md). The part of a debt that is not budget spending is listed on its own, so it is kept out of your budget's totals ([`debts.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/debts.ts)).

## Everything stays on the phone

Your records, amounts and holdings stay in the app's database on your phone, and the [privacy policy](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.md) says so. Once the public crypto price feed ships after v1.10.0, it asks only for the asset classes you hold, as plain file names, with no holding, amount or identifier attached ([privacy policy, Investment prices](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.md#investment-prices)).

When you want your data elsewhere, export it. Records export as CSV or JSON ([`commands.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/commands.rs)). The backup file includes your holdings and their checks. It leaves out the public price cache ([ADR 0014](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0014-investments-are-holdings-valued-from-their-newest-price.md), "Writes").

Related reading: [Budget from payday](/blog/guides/budget-from-payday/), [Auto-track Thai bank slips](/blog/guides/auto-track-thai-bank-slips/), [Import Thai credit card statements](/blog/guides/import-thai-credit-card-statements/) and [OpenJot vs MeowJot](/blog/compare/openjot-vs-meowjot/). For the app itself, see [OpenJot](/openjot/).
