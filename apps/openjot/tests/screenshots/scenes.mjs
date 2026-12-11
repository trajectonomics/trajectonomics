// The screens the screenshot test captures. One PNG per scene, named after it,
// in tests/screenshots/baseline/.
//
// A scene is:
//   name     file name of the baseline (kebab-case, unique)
//   fixture  options for fixtureScript() in fixture.mjs: lang, theme, hand, data, onboarding
//   ready    CSS selector that must be visible before `run` starts (default: a Home record row)
//   run      async (page) => {...} steps that bring the app to the screen to capture
//
// `page` offers click(selector), clickText(text, selector?), fill(selector, value),
// waitFor(selector), waitForText(text, selector?) and evaluate(js). Text matching is
// exact, on the element's whole visible text, and skips hidden elements.
//
// To add a scene: add an entry, then run `pnpm test:screenshots:update <name>`
// and look at the new PNG before committing it.

const DARK = { theme: "orange-black" };
// The Appendix A data set: the full month plus three people who owe money back. The Android
// bridge is on so their photos (synthetic SVGs) and the photo controls are drawn (ADR 0015).
const DEBTS = { data: "debts", android: "granted" };
// The base month plus one payslip with its deductions (ADR 0022): net 44,650.00 on 1 March.
const SALARY = { data: "salary" };
// The base month plus one spending split of ฿1,000.00 at Big C on 10 March (ADR 0022); it is rec-15.
const SPLIT = { data: "split" };
// A first run on Android with photo access already allowed.
const FIRST_RUN_ANDROID = { data: "empty", onboarding: "pending", android: "granted" };
// The first scan covers this month and the two before it (FIRST_SCAN_MONTHS): from
// 1 January 2026, 00:00 in Bangkok, because the fixture's clock is 18 March 2026.
const FIRST_SCAN_SINCE = Date.parse("2026-01-01T00:00:00+07:00") / 1000;
const THAI = { lang: "th" };

// Bottom navigation: Home, Wallet, Info. The buttons have no labels, so pick them by
// position. Summary is opened from its quick button on Home, and the word also names
// a pill inside the Summary tab.
const NAV = { home: 1, wallet: 2, settings: 3 };
const openTab = (page, tab) => page.click(`nav.fixed button:nth-of-type(${NAV[tab]})`);

const openSummary = async (page) => {
  await page.click('[data-quick-action="summary"]');
  await page.waitFor('button[aria-label="Previous"]');
  // One tab level above the chart, with Compare as an icon and the period total on the left.
  await page.waitFor('[data-summary-view="compare"]');
  // The Add budget / Add record button belongs to Budgets only, so the overview has none.
  const fab = await page.evaluate("!document.querySelector('[data-summary-fab]')");
  if (!fab) throw new Error("the Add budget button still floats over the overview");
};

const openWallet = async (page) => {
  await openTab(page, "wallet");
  await page.waitFor('[data-wallet="kbank"]');
};

const openWalletWithCard = async (page) => {
  await openWallet(page);
  await page.waitFor('[data-wallet="card_ktc"]');
  await page.waitFor("[data-owed-on-cards]");
};

const openCardSheet = async (page) => {
  await openWalletWithCard(page);
  await page.click('[data-wallet="card_ktc"]');
  await page.waitFor('[role="dialog"][aria-labelledby="wallet-sheet-title"]');
};

const openDebts = async (page) => {
  await page.click('[data-quick-action="debts"]');
  await page.waitFor("[data-debts-total]");
  await page.waitFor('[data-person-card="p-ann"]');
};

/** The person card's one pay-off verb, proved before the shot. */
const openDebtsWithMarkAll = async (page, label = "Mark all paid") => {
  await openDebts(page);
  await page.waitForText(label, "button");
};

/** Opens the full-screen search from Home's header (its label follows the Language). */
const openSearch = async (page, label = "Search") => {
  await page.click(`button[aria-label="${label}"]`);
  await page.waitFor("[data-search-input]");
};

/** Opens one of Home's rows in the record sheet, scrolling it into view first. */
const openHomeRecord = async (page, id) => {
  await page.evaluate(
    `document.querySelector('[data-record-row="${id}"]').scrollIntoView({ block: "center" })`,
  );
  await page.click(`[data-record-row="${id}"] button.relative`);
  await page.waitFor("[data-record-sheet]");
};

const openWalletDetail = async (page) => {
  await openWallet(page);
  await page.click('[data-wallet="kbank"]');
  await page.waitFor('[role="dialog"][aria-labelledby="wallet-sheet-title"]');
};

// The balance session (ADR 0021): the hero's Update balances button starts the walk, and it
// walks the card wallets first, so a bank's main slot is the second step.
const startSession = async (page) => {
  await openWallet(page);
  await page.click("[data-session-start]");
  await page.waitFor("[data-session-skip]");
};

const skipSteps = async (page, count) => {
  for (let step = 0; step < count; step++) await page.click("[data-session-skip]");
};

// With `cards: true` the walk starts on KTC (sessionItems: [slot:card_ktc:main, slot:kbank:main, ...]),
// so one skip reaches K PLUS's main slot.
const sessionOnBankSlot = async (page) => {
  await startSession(page);
  await skipSteps(page, 1);
  await page.waitFor("[data-reconcile-selected]");
};

const openBitkub = async (page) => {
  await openWallet(page);
  await page.waitFor('[data-wallet="bitkub"]');
};

const openBitkubDetail = async (page) => {
  await openBitkub(page);
  await page.click('[data-wallet="bitkub"]');
  await page.waitFor('[role="dialog"][aria-labelledby="wallet-sheet-title"]');
};

// Info → Sync, on a phone whose bridge has Sync's keys (fixture option `sync`, docs/sync-screens.md).
const openSync = async (page, lang = "en") => {
  await openSettings(page, lang);
  await page.clickText(lang === "th" ? "ซิงค์" : "Sync", "button *");
};

const openSettings = async (page, lang = "en") => {
  // The Info hub shows a random quote each time it opens, so pin the draw: the scene is
  // the same picture on every run.
  await page.evaluate("Math.random = () => 0");
  await openTab(page, "settings");
  await page.waitForText(lang === "th" ? "ธีมสีและหน้าตา" : "Appearance & Theme", "button *");
};

export const scenes = [
  // ------------------------------------------------------------------ home ---
  { name: "home", run: (page) => page.waitForText("Total Spending", "div") },
  {
    name: "home-dark",
    fixture: DARK,
    run: (page) => page.waitForText("Total Spending", "div"),
  },
  {
    name: "home-thai",
    fixture: THAI,
    run: async (page) => {
      await page.waitForText("รายจ่ายรวม", "div");
      await page.waitForText("วันนี้", "span");
    },
  },
  {
    // Left-hand mode mirrors the hero's buttons, so the "not in budget" eye moves to the left.
    // The debts data set is the one with money outside the budget, so the eye is drawn.
    name: "home-left-hand",
    fixture: { ...DEBTS, hand: "left" },
    run: async (page) => {
      await page.waitFor("[data-home-hide-nonbudget]");
      await page.waitForText("Total Spending", "div");
    },
  },
  {
    // A day with one transfer says "1 Transfer", and the row itself is a transfer.
    name: "home-one-transfer",
    run: async (page) => {
      await page.evaluate(`(() => {
        const group = [...document.querySelectorAll("[data-day-group]")]
          .find((el) => el.textContent.includes("1 Transfer"));
        group?.scrollIntoView({ block: "center" });
      })()`);
      await page.waitForText("1 Transfer", "span");
    },
  },
  {
    name: "home-empty-month",
    fixture: { data: "empty" },
    ready: 'img[alt="No records yet"]',
  },
  // The one-time "send feedback" card under the hero (#90), in both themes and languages.
  {
    name: "home-feedback-card-thai",
    fixture: { ...THAI, feedbackCard: true },
    run: (page) => page.waitForText("OpenJot เป็นยังไงบ้าง บอกเราได้ใน 1 นาที", "p"),
  },
  {
    name: "home-feedback-card-dark",
    fixture: { ...DARK, feedbackCard: true },
    run: (page) => page.waitForText("How's OpenJot doing? Tell us in a minute.", "p"),
  },
  // The Summary and Budget quick buttons under the notices, above the records. An empty
  // month keeps the picture clear of the ↑ ↓ arrows, whose fallback font differs locally.
  {
    name: "home-quick-menu",
    fixture: { data: "empty", feedbackCard: true },
    ready: 'img[alt="No records yet"]',
    run: async (page) => {
      await page.waitFor("[data-quick-action='summary']");
      await page.waitFor("[data-quick-action='budget']");
      await page.waitFor("[data-quick-action='debts']");
    },
  },
  // Home with both directions: the Debts quick action's dot and +owed/−owe line, the owed
  // notes on the dinner and the taxi, Ann's payback, and Ben's borrowed income and repayment.
  // The later notes are below the fold, so the scene proves them before the shot.
  {
    name: "home-debts",
    fixture: DEBTS,
    run: async (page) => {
      await page.waitFor("[data-debts-quick-dot]");
      await page.waitFor("[data-debts-quick-amount]");
      await page.waitForText("2 people owe 900 ฿", '[data-owed-note="rec-16"]');
      await page.waitForText("Office owes 50 ฿", '[data-owed-note="rec-17"]');
      await page.waitForText("Paid back by Ann", '[data-owed-note="rec-18"]');
      await page.waitForText("You owe Ben 600 ฿", '[data-owed-note="rec-19"]');
      await page.waitForText("Paid back to Ben", '[data-owed-note="rec-20"]');
    },
  },
  // The "not in budget" switch off: the whole list, with the eye-off marker on the rows
  // that count nothing in the budget (the taxi Office pays back and Ben's repayment).
  {
    name: "home-not-in-budget-off",
    fixture: DEBTS,
    run: async (page) => {
      await page.waitFor("[data-home-hide-nonbudget]");
      await page.waitFor('[data-not-in-budget-mark="rec-17"]');
      await page.waitFor('[data-not-in-budget-mark="rec-20"]');
      await page.waitForText("2 people owe 900 ฿", '[data-owed-note="rec-16"]');
      // Showing outside-budget spending, the hero, the pinned header and the day header
      // count every spending record in full.
      const total = await page.evaluate(
        "document.querySelector('[data-home-total]')?.textContent?.trim()",
      );
      if (total !== "24,056.75 ฿") throw new Error(`hero total is ${total}`);
      const sticky = await page.evaluate(
        "document.querySelector('[data-sticky-total]')?.textContent?.trim()",
      );
      if (sticky !== "24,056.75 ฿") throw new Error(`pinned total is ${sticky}`);
      const dinnerDay = await page.evaluate(
        "document.querySelector('[data-day-spending=\"2026-03-17\"]')?.textContent?.trim()",
      );
      if (dinnerDay !== "2,960") throw new Error(`March 17 total is ${dinnerDay}`);
      const bar = await page.evaluate(
        "document.querySelector('[data-spend-day=\"2026-03-17\"] > span')?.style.height",
      );
      if (bar !== "9px") throw new Error(`March 17 strip bar is ${bar}`);
      await page.evaluate("window.scrollTo(0, 250)");
    },
  },
  // The same month with the switch on: the taxi and the repayment are gone, and the dinner
  // shows the person's own ฿450 share. The totals follow the switch too (ADR 0019).
  {
    name: "home-not-in-budget-hidden",
    fixture: DEBTS,
    run: async (page) => {
      await page.click("[data-home-hide-nonbudget]");
      await page.waitFor('[data-home-hide-nonbudget][aria-pressed="true"]');
      const hidden = await page.evaluate(
        `!document.querySelector('[data-record-row="rec-17"]') && !document.querySelector('[data-record-row="rec-20"]')`,
      );
      if (!hidden) throw new Error("rows outside the budget are still drawn");
      const share = await page.evaluate(
        `document.querySelector('[data-record-row="rec-16"] [data-row-amount]')?.getAttribute('data-row-amount') === '45000'`,
      );
      if (!share) throw new Error("the partly owed dinner does not show its own share");
      await page.waitFor('[data-record-row="rec-16"]');
      // Hiding outside-budget spending, every total shows budget-only amounts (ADR 0019).
      const total = await page.evaluate(
        "document.querySelector('[data-home-total]')?.textContent?.trim()",
      );
      if (total !== "22,706.75 ฿") throw new Error(`hero total is ${total}`);
      const sticky = await page.evaluate(
        "document.querySelector('[data-sticky-total]')?.textContent?.trim()",
      );
      if (sticky !== "22,706.75 ฿") throw new Error(`pinned total is ${sticky}`);
      const dinnerDay = await page.evaluate(
        "document.querySelector('[data-day-spending=\"2026-03-17\"]')?.textContent?.trim()",
      );
      if (dinnerDay !== "2,060") throw new Error(`March 17 total is ${dinnerDay}`);
      const bar = await page.evaluate(
        "document.querySelector('[data-spend-day=\"2026-03-17\"] > span')?.style.height",
      );
      if (bar !== "6px") throw new Error(`March 17 strip bar is ${bar}`);
      await page.evaluate("window.scrollTo(0, 250)");
    },
  },
  // "What's new" after an update from 1.2.x to 1.4.0 (#104, #112): 1.2.x recorded no seen
  // version, so the sheet shows 1.4.0 and 1.3.0. With the Android bridge, so the "Turn on"
  // buttons show; the sheet also hides the feedback card on this launch.
  {
    name: "home-whats-new",
    fixture: { android: "granted", appVersion: "1.4.0", whatsNewSeen: null },
    ready: "#whats-new-title",
  },
  {
    name: "home-whats-new-thai-dark",
    fixture: { ...DARK, ...THAI, android: "granted", appVersion: "1.4.0", whatsNewSeen: null },
    ready: "#whats-new-title",
  },
  // The news banner under the hero: the notes were already seen, so no sheet, but the banner
  // (never closed, so 1.4.0's and 1.3.0's news) stays until it is closed.
  {
    name: "home-whats-new-banner",
    fixture: { appVersion: "1.4.0" },
    ready: "#whats-new-banner",
  },
  // Invitations under the quick actions, still due. The default fixture marks them done.
  {
    name: "home-announcements",
    fixture: { announcements: true },
    ready: "[data-home-announcements]",
  },
  {
    name: "home-announcements-thai-dark",
    fixture: { ...DARK, ...THAI, announcements: true },
    ready: "[data-home-announcements]",
  },
  {
    name: "home-announcements-swiped",
    fixture: { announcements: true },
    ready: "[data-home-announcements]",
    run: async (page) => {
      await page.evaluate(`(() => {
        const track = document.querySelector("[data-announcement-track]");
        const cards = track ? track.querySelectorAll("[data-announcement]") : [];
        const card = cards[1];
        if (!track || !card) throw new Error("the announcements track has no second card");
        track.scrollLeft = card.offsetLeft;
        return new Promise((done) => requestAnimationFrame(done));
      })()`);
    },
  },
  // The slip-sharing prompt is the carousel's first slide, with the four invitations behind
  // it: one full-width card and five dots.
  {
    name: "home-announcements-slip-lead",
    fixture: { announcements: true, slipFeedback: true },
    ready: "[data-slip-feedback]",
  },
  {
    // The bottom of the list: the last row sits above the Add Record button, which needs
    // the extra bottom padding.
    name: "home-scrolled",
    run: async (page) => {
      await page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)");
      await page.waitFor('[aria-label="More actions"]');
      await page.waitFor('[data-record-row="rec-15"]');
    },
  },
  {
    name: "home-add-menu",
    run: async (page) => {
      await page.click('[aria-label="More actions"]');
      await page.waitFor('[aria-label="Close menu"]');
      await page.waitForText("Scan E-Slips", "button");
    },
  },
  {
    name: "home-month-picker",
    run: async (page) => {
      await page.click('[aria-label="Previous period"] + button');
      await page.waitFor('[role="dialog"][aria-labelledby="month-sheet-title"]');
    },
  },
  {
    name: "home-filter",
    run: async (page) => {
      await page.click('[aria-label="Filter Records"]');
      await page.waitFor('[role="dialog"][aria-labelledby="filter-sheet-title"]');
    },
  },
  {
    name: "search-results",
    run: async (page) => {
      await openSearch(page);
      await page.fill("[data-search-input]", "st");
      await page.waitForText("Fuel Station", "button *");
    },
  },
  {
    // "189" is in no payee or note here: the row is found by its amount.
    name: "search-amount",
    run: async (page) => {
      await openSearch(page);
      await page.fill("[data-search-input]", "189");
      await page.waitFor('[data-search-row="rec-03"]');
    },
  },
  {
    name: "search-results-thai",
    fixture: THAI,
    run: async (page) => {
      await openSearch(page, "ค้นหา");
      await page.fill("[data-search-input]", "st");
      await page.waitForText("Fuel Station", "button *");
    },
  },

  // ---------------------------------------------------------------- wallet ---
  { name: "wallet", run: openWallet },
  { name: "wallet-thai", fixture: THAI, run: openWallet },
  { name: "wallet-dark", fixture: DARK, run: openWallet },
  { name: "wallet-detail", run: openWalletDetail },
  {
    // The Wallet sheet names the account numbers it learned (ADR 0018), on Main and pockets.
    name: "wallet-detail-accounts",
    run: async (page) => {
      await openWalletDetail(page);
      await page.waitFor('[data-wallet-slot="main"] [data-account-last4="1111"]');
      await page.waitFor('[data-wallet-slot="pocket-kbank-savings"] [data-account-last4="2222"]');
      await page.waitFor('[data-wallet-slot="pocket-kbank-rent"] [data-account-last4="3333"]');
    },
  },
  {
    // A slip-made pocket's stored name is its masked account number (ADR 0018); the list
    // says Pocket 1 and keeps the digits on the second line.
    name: "wallet-pocket-numbered",
    fixture: { numberPocket: true },
    run: async (page) => {
      await openWallet(page);
      await page.evaluate(
        "document.querySelector('[data-wallet=\"scb\"]').scrollIntoView({ block: 'center' })",
      );
      await page.waitFor('[data-pocket-row="pocket-scb-2218"]');
    },
  },
  {
    name: "wallet-pocket-numbered-thai",
    fixture: { ...THAI, numberPocket: true },
    run: async (page) => {
      await openWallet(page);
      await page.evaluate(
        "document.querySelector('[data-wallet=\"scb\"]').scrollIntoView({ block: 'center' })",
      );
      await page.waitFor('[data-pocket-row="pocket-scb-2218"]');
    },
  },
  {
    // The wallet sheet opens at half the screen, with the wallet's balance in reach.
    name: "wallet-sheet-half",
    fixture: { tallWallet: true },
    run: openWalletDetail,
  },
  {
    // Opening the header menu expands the sheet to full, so the whole menu is on screen.
    name: "wallet-sheet-menu",
    fixture: { tallWallet: true },
    run: async (page) => {
      await openWalletDetail(page);
      await page.click('[data-wallet-sheet-actions] button[aria-label="More actions"]');
      await page.waitFor("[data-wallet-sheet-menu]");
    },
  },
  {
    // The second tap of a double tap on Save: the form closes under the finger and the list
    // moves up, so the tap lands on a row. The rows stay deaf for a moment and the wallet
    // sheet keeps its place instead of opening Update balance.
    name: "wallet-pocket-save-twice",
    fixture: { tallWallet: true },
    run: async (page) => {
      await openWalletDetail(page);
      await page.click('[data-wallet-sheet-actions] button[aria-label="More actions"]');
      await page.click('[data-wallet-sheet-action="add-pocket"]');
      await page.fill("#pocket-name", "Online");
      // The menu expands the sheet with it; let that settle, then bring Save into reach and
      // remember the one spot both taps hit.
      await page.evaluate("new Promise((done) => setTimeout(done, 400))");
      await page.evaluate(`(() => {
        const form = document.querySelector("#pocket-name").closest("form");
        form.scrollIntoView({ block: "end" });
        const rect = form.querySelector('button[type="submit"]').getBoundingClientRect();
        window.__tap = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      })()`);
      await page.evaluate(`(async () => {
        const { x, y } = window.__tap;
        document.querySelector("#pocket-name").closest("form").querySelector('button[type="submit"]').click();
        // Wait for the pocket to be made and the form to go, as it does between two taps.
        await new Promise((done) => {
          const tick = () => (document.querySelector("#pocket-name") ? setTimeout(tick, 10) : done());
          tick();
        });
        const target = document.elementFromPoint(x, y);
        const row = target?.closest("[data-wallet-slot]");
        if (!row) {
          throw new Error(
            "the second tap no longer lands on a wallet row: " +
              JSON.stringify({ x, y, viewport: window.innerHeight }) +
              " over " + (target ? target.tagName + "." + target.className : "nothing"),
          );
        }
        row.click();
      })()`);
      await page.waitFor('[role="dialog"][aria-labelledby="wallet-sheet-title"]');
      const opened = await page.evaluate('!!document.querySelector("[data-reconcile-amount]")');
      if (opened) throw new Error("the second tap opened Update balance");
      // Let the deaf window pass, then close the sheet and open it again. The picture is the
      // sheet as anyone opens it, with the new pocket, not wherever the double tap left its
      // scroll and its offset (a fractional offset rendered the rows differently per run).
      await page.evaluate("new Promise((done) => setTimeout(done, 700))");
      await page.evaluate("window.__moojotHandleBack()");
      await page.evaluate(`new Promise((done) => {
        const open = () => document.querySelector('[role="dialog"][aria-labelledby="wallet-sheet-title"]');
        const tick = () => (open() ? setTimeout(tick, 20) : done());
        tick();
      })`);
      await page.click('[data-wallet="kbank"]');
      await page.waitFor('[role="dialog"][aria-labelledby="wallet-sheet-title"]');
    },
  },
  {
    // A checked slot opens with the pad up and its old balance (฿12,450) selected (#1338).
    name: "wallet-reconcile-selected",
    run: async (page) => {
      await openWalletDetail(page);
      await page.click('[data-wallet-slot="main"]');
      await page.waitFor("[data-reconcile-selected]");
    },
  },
  {
    // Typing over the selected ฿12,450 replaces it: 1 3 8 0 0 reads ฿13,800, not 1245013800.
    name: "wallet-reconcile-replace",
    run: async (page) => {
      await openWalletDetail(page);
      await page.click('[data-wallet-slot="main"]');
      await page.waitFor("[data-reconcile-selected]");
      for (const key of ["1", "3", "8", "0", "0"]) await page.click(`[data-numpad-key="${key}"]`);
      await page.clickText("Done");
      await page.waitFor("[data-reconcile-option]");
    },
  },
  {
    // kBANK's main part holds ฿12,450; typing ฿100 leaves a shortfall, explained as spending.
    name: "wallet-reconcile-less",
    run: async (page) => {
      await openWalletDetail(page);
      await page.click('[data-wallet-slot="main"]');
      await page.waitFor("[data-reconcile-amount]");
      await page.click('[data-numpad-key="AC"]');
      await page.click('[data-numpad-key="1"]');
      await page.click('[data-numpad-key="0"]');
      await page.click('[data-numpad-key="0"]');
      await page.clickText("Done");
      await page.click('[data-reconcile-option="spending"]');
      await page.waitFor("[data-reconcile-option]");
    },
  },
  {
    // The same shortfall with the category row opened: the folded row names the guess,
    // and the grid waits under it instead of filling the screen.
    name: "wallet-reconcile-category-open",
    run: async (page) => {
      await openWalletDetail(page);
      await page.click('[data-wallet-slot="main"]');
      await page.waitFor("[data-reconcile-amount]");
      await page.click('[data-numpad-key="AC"]');
      await page.click('[data-numpad-key="1"]');
      await page.click('[data-numpad-key="0"]');
      await page.click('[data-numpad-key="0"]');
      await page.clickText("Done");
      await page.click('[data-reconcile-option="spending"]');
      await page.click("[data-reconcile-category-toggle]");
      await page.waitFor("[data-reconcile-category]");
    },
  },
  {
    // Typing ฿13,000 is more than the app's ฿12,450, explained as income.
    name: "wallet-reconcile-more",
    run: async (page) => {
      await openWalletDetail(page);
      await page.click('[data-wallet-slot="main"]');
      await page.waitFor("[data-reconcile-amount]");
      await page.click('[data-numpad-key="AC"]');
      await page.click('[data-numpad-key="1"]');
      await page.click('[data-numpad-key="3"]');
      await page.click('[data-numpad-key="0"]');
      await page.click('[data-numpad-key="0"]');
      await page.click('[data-numpad-key="0"]');
      await page.clickText("Done");
      await page.click('[data-reconcile-option="income"]');
      await page.waitFor('[data-reconcile-option="income"]');
    },
  },
  {
    // The hero with the session's button and its item count.
    name: "wallet-session-button",
    run: async (page) => {
      await openWallet(page);
      await page.waitFor("[data-session-start]");
    },
  },
  {
    // A bank's main slot, the pad open with the old balance selected (KTC is skipped).
    name: "wallet-session-slot",
    fixture: { cards: true },
    run: sessionOnBankSlot,
  },
  {
    // A new value typed over the old one: the summary line above the pad names the difference.
    name: "wallet-session-difference",
    fixture: { cards: true },
    run: async (page) => {
      await sessionOnBankSlot(page);
      await page.click('[data-numpad-key="AC"]');
      for (const key of ["1", "0", "0", "0", "0"]) await page.click(`[data-numpad-key="${key}"]`);
      await page.waitFor("[data-session-explain]");
    },
  },
  {
    // A holding step: the value pad, the units line and Units changed?. The walk starts on
    // Bitkub's cash slot (sessionItems: [slot:bitkub:main, holding:btc, holding:eth, ...]), so
    // one skip reaches the first holding.
    name: "wallet-session-holding",
    fixture: { invest: true },
    run: async (page) => {
      await startSession(page);
      await skipSteps(page, 1);
      await page.waitFor("[data-session-units]");
    },
  },
  {
    // The end with exactly one item skipped: the walk saves every step it can (the untouched
    // check key) and skips the one first balance with no value yet, TrueMoney, which is last
    // (sessionItems: kbank main, two pockets, scb main, truemoney main).
    name: "wallet-session-summary",
    run: async (page) => {
      await startSession(page);
      for (let step = 0; step < 20; step++) {
        if (await page.evaluate('!!document.querySelector("[data-session-summary-line]")')) break;
        const canSave = await page.evaluate(
          '(() => { const button = document.querySelector(\'button[aria-label="Save"]\'); return !!button && !button.disabled; })()',
        );
        await page.click(canSave ? 'button[aria-label="Save"]' : "[data-session-skip]");
      }
      await page.waitFor("[data-session-summary-line]");
    },
  },
  { name: "wallet-session-thai", fixture: { ...THAI, cards: true }, run: sessionOnBankSlot },
  {
    // The first step on the Demo's card, asking for the amount owed (sessionItems puts KTC first).
    name: "wallet-session-card",
    fixture: { cards: true },
    run: async (page) => {
      await startSession(page);
      await page.waitFor("[data-reconcile-amount]");
    },
  },
  // Credit cards (ADR 0020): KTC owes ฿8,200 and sits in the list with its amount owed, under
  // the header's Owed on cards line.
  { name: "wallet-tab-with-card", fixture: { cards: true }, run: openWalletWithCard },
  { name: "wallet-tab-with-card-dark", fixture: { ...DARK, cards: true }, run: openWalletWithCard },
  { name: "card-sheet", fixture: { cards: true }, run: openCardSheet },
  { name: "card-sheet-dark", fixture: { ...DARK, cards: true }, run: openCardSheet },
  {
    // The check opens on the amount owed, selected, so an untouched check confirms ฿8,200.
    name: "card-check-amount-owed",
    fixture: { cards: true },
    run: async (page) => {
      await openCardSheet(page);
      await page.click('[data-wallet-slot="main"]');
      await page.waitFor("[data-reconcile-selected]");
    },
  },
  {
    name: "card-check-amount-owed-dark",
    fixture: { ...DARK, cards: true },
    run: async (page) => {
      await openCardSheet(page);
      await page.click('[data-wallet-slot="main"]');
      await page.waitFor("[data-reconcile-selected]");
    },
  },
  {
    // The minus key types a credit: AC, −, 2, 0, 0 is ฿-200, and the check key stays enabled.
    name: "card-check-in-credit",
    fixture: { cards: true },
    run: async (page) => {
      await openCardSheet(page);
      await page.click('[data-wallet-slot="main"]');
      await page.waitFor("[data-reconcile-amount]");
      await page.click('[data-numpad-key="AC"]');
      await page.click('[data-numpad-key="-"]');
      await page.click('[data-numpad-key="2"]');
      await page.click('[data-numpad-key="0"]');
      await page.click('[data-numpad-key="0"]');
      await page.waitForText("-200", "[data-reconcile-amount] span");
    },
  },
  {
    name: "card-check-in-credit-dark",
    fixture: { ...DARK, cards: true },
    run: async (page) => {
      await openCardSheet(page);
      await page.click('[data-wallet-slot="main"]');
      await page.waitFor("[data-reconcile-amount]");
      await page.click('[data-numpad-key="AC"]');
      await page.click('[data-numpad-key="-"]');
      await page.click('[data-numpad-key="2"]');
      await page.click('[data-numpad-key="0"]');
      await page.click('[data-numpad-key="0"]');
      await page.waitForText("-200", "[data-reconcile-amount] span");
    },
  },
  {
    // Pay the bill from the card's menu: a transfer into KTC, from Cash, starting on ฿8,200.
    name: "card-pay-the-bill",
    fixture: { cards: true },
    run: async (page) => {
      await openCardSheet(page);
      await page.click('[data-wallet-sheet-actions] button[aria-label="More actions"]');
      await page.click('[data-wallet-sheet-action="pay-the-bill"]');
      await page.waitFor("[data-record-sheet]");
    },
  },
  {
    name: "card-pay-the-bill-dark",
    fixture: { ...DARK, cards: true },
    run: async (page) => {
      await openCardSheet(page);
      await page.click('[data-wallet-sheet-actions] button[aria-label="More actions"]');
      await page.click('[data-wallet-sheet-action="pay-the-bill"]');
      await page.waitFor("[data-record-sheet]");
    },
  },
  // Investment apps and a Bitkub wallet with two crypto holdings (ADR 0014).
  { name: "wallet-invest", fixture: { invest: true }, run: openBitkub },
  { name: "wallet-invest-thai", fixture: { ...THAI, invest: true }, run: openBitkub },
  { name: "wallet-invest-dark", fixture: { ...DARK, invest: true }, run: openBitkub },
  { name: "wallet-invest-detail", fixture: { invest: true }, run: openBitkubDetail },
  {
    // The update sheet of a holding: BTC's check, with its cost and the remove button.
    name: "wallet-holding-edit",
    fixture: { invest: true },
    run: async (page) => {
      await openBitkubDetail(page);
      await page.click('[role="dialog"] [data-holding-row="holding-bitkub-btc"]');
      await page.waitFor("[data-holding-sheet]");
    },
  },
  {
    // The add-wallet picker's investment section, above the banks in the sheet.
    name: "wallet-add-sheet",
    fixture: { invest: true },
    run: async (page) => {
      await openBitkub(page);
      await page.click("[data-wallet-fab] button");
      await page.waitFor('[data-add-wallet-section="invest"]');
    },
  },
  {
    // Adding an investment app opens its first holding form straight away.
    name: "wallet-holding-add",
    fixture: { invest: true },
    run: async (page) => {
      await openBitkub(page);
      await page.click("[data-wallet-fab] button");
      await page.waitFor('[data-available-wallet="innovestx"]');
      await page.click('[data-available-wallet="innovestx"]');
      await page.waitFor("[data-holding-sheet]");
    },
  },
  {
    // The units field takes numbers only: "BTC" typed into it leaves the field empty,
    // where a phone keyboard has no way to stop the letters.
    name: "wallet-holding-add-text-refused",
    fixture: { invest: true },
    run: async (page) => {
      await openBitkub(page);
      await page.click("[data-wallet-fab] button");
      await page.waitFor('[data-available-wallet="innovestx"]');
      await page.click('[data-available-wallet="innovestx"]');
      await page.waitFor("[data-holding-sheet]");
      await page.fill("#holding-units", "BTC");
    },
  },
  {
    // The name field's catalogue suggestions: "K-USA" lists the K-USA fund classes under it.
    name: "holding-symbol-suggest",
    fixture: { invest: true },
    run: async (page) => {
      await openBitkub(page);
      await page.click("[data-wallet-fab] button");
      await page.waitFor('[data-available-wallet="innovestx"]');
      await page.click('[data-available-wallet="innovestx"]');
      await page.waitFor("[data-holding-sheet]");
      await page.click("#holding-name");
      await page.fill("#holding-name", "K-USA");
      await page.waitFor("[data-symbol-option]");
    },
  },
  {
    // The difference is ฿550: the card stays closed and says who owes what until it is tapped.
    name: "wallet-reconcile-payback-closed",
    fixture: { data: "debts" },
    run: async (page) => {
      await openWalletDetail(page);
      await page.click('[data-wallet-slot="main"]');
      await page.waitFor("[data-reconcile-amount]");
      await page.click('[data-numpad-key="AC"]');
      await page.click('[data-numpad-key="1"]');
      await page.click('[data-numpad-key="3"]');
      await page.click('[data-numpad-key="0"]');
      await page.click('[data-numpad-key="0"]');
      await page.click('[data-numpad-key="0"]');
      await page.clickText("Done");
      await page.waitFor("[data-reconcile-paybacks-toggle]");
    },
  },
  {
    // ฿13,000 against the app's ฿12,450: ฿550 more. Ann's ฿450 dinner is ticked as a
    // payback, so ฿100 still needs an explanation.
    name: "wallet-reconcile-payback",
    fixture: { data: "debts" },
    run: async (page) => {
      await openWalletDetail(page);
      await page.click('[data-wallet-slot="main"]');
      await page.waitFor("[data-reconcile-amount]");
      await page.click('[data-numpad-key="AC"]');
      await page.click('[data-numpad-key="1"]');
      await page.click('[data-numpad-key="3"]');
      await page.click('[data-numpad-key="0"]');
      await page.click('[data-numpad-key="0"]');
      await page.click('[data-numpad-key="0"]');
      await page.clickText("Done");
      await page.waitFor("[data-reconcile-paybacks-toggle]");
      await page.click("[data-reconcile-paybacks-toggle]");
      await page.waitFor('[data-payback-checkbox="d-ann-dinner"]');
      await page.click('[data-payback-checkbox="d-ann-dinner"]');
      await page.waitFor("[data-reconcile-left]");
    },
  },
  {
    // ฿12,900 against ฿12,450: exactly Ben's ฿450 dinner. Nothing is left to explain,
    // so the resolution choices are gone and Save sends the payback alone.
    name: "wallet-reconcile-payback-exact",
    fixture: { data: "debts" },
    run: async (page) => {
      await openWalletDetail(page);
      await page.click('[data-wallet-slot="main"]');
      await page.waitFor("[data-reconcile-amount]");
      await page.click('[data-numpad-key="AC"]');
      await page.click('[data-numpad-key="1"]');
      await page.click('[data-numpad-key="2"]');
      await page.click('[data-numpad-key="9"]');
      await page.click('[data-numpad-key="0"]');
      await page.click('[data-numpad-key="0"]');
      await page.clickText("Done");
      await page.waitFor("[data-reconcile-paybacks-toggle]");
      await page.click("[data-reconcile-paybacks-toggle]");
      await page.waitFor('[data-payback-checkbox="d-ben-dinner"]');
      await page.click('[data-payback-checkbox="d-ben-dinner"]');
      await page.waitFor('[data-reconcile-paybacks][data-covered="true"]');
    },
  },

  // ---------------------------------------------------------------- record ---
  {
    name: "record-add",
    run: async (page) => {
      await page.clickText("Add Record");
      await page.waitForText("Paste");
      await page.waitFor("[data-numpad-hide]");
      await page.waitFor('[data-numpad-key="="]');
    },
  },
  {
    name: "record-add-dark",
    fixture: DARK,
    run: async (page) => {
      await page.clickText("Add Record");
      await page.waitForText("Paste");
      await page.waitFor("[data-numpad-hide]");
      await page.waitFor('[data-numpad-key="="]');
    },
  },
  {
    name: "record-add-wallet-picker",
    run: async (page) => {
      await page.clickText("Add Record");
      await page.waitForText("Paste");
      await page.waitFor("[data-numpad-hide]");
      await page.click("[data-wallet-picker-toggle]");
      await page.waitFor('[data-wallet-option="truemoney"]');
    },
  },
  {
    name: "record-edit",
    run: async (page) => {
      await page.click("[data-swipe-row] button.relative");
      await page.waitFor('input[placeholder="Payee"]');
    },
  },
  {
    // The pad's chevron hides it; Save stays visible and says why it is off (#1287).
    name: "record-add-zero-hint",
    run: async (page) => {
      await page.clickText("Add Record");
      await page.waitFor("[data-numpad-hide]");
      await page.click("[data-numpad-hide]");
      await page.waitFor("[data-amount-hint]");
    },
  },
  {
    // A half-typed record asks before the header's X discards it (#1285).
    name: "record-leave-dialog",
    run: async (page) => {
      await page.clickText("Add Record");
      await page.waitFor("[data-numpad-hide]");
      await page.click('[data-numpad-key="1"]');
      await page.click('[data-numpad-key="2"]');
      await page.click('[data-record-sheet] header > button[aria-label="Close"]');
      await page.waitFor("[data-leave-dialog]");
    },
  },
  {
    // An edited record's date reads the Thai way: BE year, Thai month (#1292).
    name: "record-edit-thai",
    fixture: THAI,
    run: async (page) => {
      await openHomeRecord(page, "rec-01");
      await page.waitForText("พ. 18 มี.ค. 69", "span");
    },
  },
  {
    // The sheet's trash leaves the same undo toast a swipe leaves (#1285).
    name: "record-delete-undo",
    run: async (page) => {
      await openHomeRecord(page, "rec-01");
      await page.click('[data-record-sheet] header button[aria-label="Delete"]');
      await page.waitFor('[role="status"]');
    },
  },
  // ADR 0022: the Payslip button on the Income tab opens the Salary form, prefilled from the
  // newest salary (its deductions and wallet), with the gross pay selected for typing.
  {
    name: "record-salary-new",
    fixture: SALARY,
    run: async (page) => {
      await page.clickText("Add Record");
      await page.waitForText("Paste");
      await page.clickText("Income");
      await page.click("[data-payslip-button]");
      await page.waitFor("[data-salary-sheet]");
      await page.waitForText("−2,100", '[data-salary-row="tax"] span');
      await page.waitForText("44,650", "[data-salary-net]");
    },
  },
  // ADR 0022: a salary is one Home row of its net pay, with the Salary badge.
  {
    name: "home-salary-row",
    fixture: SALARY,
    run: async (page) => {
      await page.evaluate(
        `document.querySelector('[data-record-row="rec-15"]').scrollIntoView({ block: "center" })`,
      );
      await page.waitFor("[data-salary-badge]");
    },
  },
  // ADR 0022: a split is one Home row of its wallet effect, with the Split badge.
  {
    name: "home-split-row",
    fixture: SPLIT,
    run: async (page) => {
      await page.evaluate(
        `document.querySelector('[data-record-row="rec-16"]').scrollIntoView({ block: "center" })`,
      );
      await page.waitFor("[data-split-badge]");
    },
  },
  // ADR 0022: with Edit split transactions off (the default), a split opens read-only.
  {
    name: "record-split-readonly",
    fixture: SPLIT,
    run: async (page) => {
      await page.evaluate(
        `document.querySelector('[data-record-row="rec-16"]').scrollIntoView({ block: "center" })`,
      );
      await page.click('[data-record-row="rec-16"] button.relative');
      await page.waitFor("[data-split-view]");
      await page.waitFor("[data-split-open-settings]");
    },
  },
  // ADR 0022: Settings → Advanced holds Edit split transactions, just above Help.
  {
    name: "settings-advanced",
    run: async (page) => {
      await openSettings(page);
      await page.evaluate(
        `document.getElementById("settings-row-edit-split").scrollIntoView({ block: "center" })`,
      );
      await page.waitFor('[data-setting="edit-split"]');
    },
  },
  // ADR 0022: with the setting on, the record sheet of a split opens its parts section.
  {
    name: "record-split-edit",
    fixture: SPLIT,
    run: async (page) => {
      await openSettings(page);
      await page.click('[data-setting="edit-split"]');
      await page.waitFor('[data-setting="edit-split"] input:checked');
      await openTab(page, "home");
      await page.evaluate(
        `document.querySelector('[data-record-row="rec-16"]').scrollIntoView({ block: "center" })`,
      );
      await page.click('[data-record-row="rec-16"] button.relative');
      await page.waitFor("[data-record-sheet]");
      await page.waitFor("[data-split-parts]");
    },
  },
  // ADR 0017: Add record's Invest tab is a buy, an amount paid from a Wallet or Outside
  // into a holding, with the units it bought.
  {
    name: "record-add-invest",
    fixture: { invest: true },
    run: async (page) => {
      await page.clickText("Add Record");
      await page.waitForText("Paste");
      await page.clickText("Invest");
      await page.click("[data-holding-picker-toggle]");
      await page.waitFor('[data-holding-option="holding-bitkub-btc"]');
      await page.click('[data-holding-option="holding-bitkub-btc"]');
      await page.fill("[data-invest-units]", "0.001");
      await page.click("[data-record-amount]");
      await page.waitFor("[data-numpad-hide]");
      await page.click('[data-numpad-key="3"]');
      await page.click('[data-numpad-key="0"]');
      await page.click('[data-numpad-key="0"]');
      await page.click('[data-numpad-key="0"]');
      await page.waitFor("[data-invest-units]");
    },
  },
  {
    // The picker's new holding, written with the same Wallet, class, market and name
    // fields HoldingSheet's add form takes.
    name: "record-add-invest-new",
    fixture: { invest: true },
    run: async (page) => {
      await page.clickText("Add Record");
      await page.waitForText("Paste");
      await page.clickText("Invest");
      await page.click("[data-numpad-hide]");
      await page.click("[data-holding-picker-toggle]");
      await page.waitFor('[data-holding-option="new"]');
      await page.click('[data-holding-option="new"]');
      await page.waitFor('[data-new-holding-wallet="innovestx"]');
      await page.click('[data-new-holding-wallet="innovestx"]');
      await page.click('[data-asset-class="fund"]');
      await page.waitFor("[data-new-holding]");
      await page.evaluate(
        'document.querySelector("[data-new-holding]").scrollIntoView({ block: "center" })',
      );
    },
  },
  {
    // Home's buy row: the route into Bitkub's BTC and the units it bought.
    name: "home-invest-row",
    fixture: { invest: true },
    run: async (page) => {
      await page.waitFor('[data-record-row="rec-invest-1"]');
      await page.evaluate(
        'document.querySelector(\'[data-record-row="rec-invest-1"]\').scrollIntoView({ block: "center" })',
      );
      await page.waitFor("[data-transfer-units]");
      await page.waitForText("+0.01 BTC", "[data-transfer-units]");
    },
  },

  // ---------------------------------------------------------------- debts ---
  { name: "debts", fixture: DEBTS, run: (page) => openDebtsWithMarkAll(page) },
  {
    name: "debts-thai",
    fixture: { ...DEBTS, ...THAI },
    run: (page) => openDebtsWithMarkAll(page, "ทำเครื่องหมายจ่ายครบ"),
  },
  { name: "debts-dark", fixture: { ...DEBTS, ...DARK }, run: (page) => openDebtsWithMarkAll(page) },
  {
    name: "debts-people",
    fixture: DEBTS,
    run: async (page) => {
      await openDebts(page);
      await page.click('[data-debts-tab="people"]');
      await page.waitFor('[data-person-row="p-ann"]');
    },
  },
  {
    // Ann's page: her photo, phone and note, her open dinner debt and her history.
    name: "debts-person",
    fixture: DEBTS,
    run: async (page) => {
      await openDebts(page);
      await page.click('[data-debts-tab="people"]');
      await page.click('[data-person-row="p-ann"]');
      await page.waitFor('[data-person-page="p-ann"]');
      await page.waitForText("081-234-5678", "*");
    },
  },
  {
    // Ann's edit sheet over her page: the photo, phone and note fields, the counter and
    // the archive button held off by her open debt.
    name: "debts-person-edit",
    fixture: DEBTS,
    run: async (page) => {
      await openDebts(page);
      await page.click('[data-debts-tab="people"]');
      await page.click('[data-person-row="p-ann"]');
      await page.click("[data-person-edit]");
      await page.waitFor("[data-person-edit-sheet]");
    },
  },
  {
    // Ben's dinner bill opened at full screen from the Owed to you tab.
    name: "debts-photo-viewer",
    fixture: DEBTS,
    run: async (page) => {
      await openDebts(page);
      await page.waitFor('[data-debt-photo="d-ben-dinner"]');
      await page.click('[data-debt-photo="d-ben-dinner"]');
      await page.waitFor("[data-photo-viewer]");
    },
  },
  {
    // The default month has no debts: the robot and the two ways to start one.
    name: "debts-empty",
    run: async (page) => {
      await page.click('[data-quick-action="debts"]');
      await page.waitFor("[data-debts-empty]");
      await page.waitForText("No one owes you money", "p");
    },
  },
  {
    // Ben's dinner, paid back: the sheet opens prefilled with all of it.
    name: "debts-payback-sheet",
    fixture: DEBTS,
    run: async (page) => {
      await openDebts(page);
      await page.click('[data-debt-done="d-ben-dinner"]');
      await page.waitFor("[data-payback-amount]");
      await page.waitForText("Paid back by Ben", "h2");
    },
  },
  {
    // The Team Dinner's owed-back card, already on because the record has two debts.
    name: "record-edit-owed",
    fixture: DEBTS,
    run: async (page) => {
      await openHomeRecord(page, "rec-16");
      await page.evaluate(
        'document.querySelector("[data-owed-card]").scrollIntoView({ block: "start" })',
      );
      await page.waitFor('[data-debt-person="p-ann"]');
      await page.waitFor("[data-owed-summary]");
    },
  },
  {
    // The owed-back card is already on because the record has two debts, and the debts cover
    // ฿900 of the ฿1,350 dinner: the not-in-budget switch is off with the part hint (ADR 0019).
    name: "record-edit-not-in-budget-part",
    fixture: DEBTS,
    run: async (page) => {
      await openHomeRecord(page, "rec-16");
      await page.evaluate(
        'document.querySelector("[data-not-in-budget-card]").scrollIntoView({ block: "start" })',
      );
      await page.waitForText("900 ฿ owed back is already outside", "p");
      await page.waitFor("[data-not-in-budget-switch]");
    },
  },
  {
    // Office pays the whole ฿50 taxi back, so the switch is derived ON and disabled.
    name: "record-edit-not-in-budget-full",
    fixture: DEBTS,
    run: async (page) => {
      await openHomeRecord(page, "rec-17");
      await page.evaluate(
        'document.querySelector("[data-not-in-budget-card]").scrollIntoView({ block: "start" })',
      );
      await page.waitForText("Owed back in full", "p");
      await page.waitFor("[data-not-in-budget-switch]:disabled");
    },
  },
  {
    // A plain bill with no debts: the person sets the mark by hand, and it stays on.
    name: "record-edit-not-in-budget-hand",
    fixture: DEBTS,
    run: async (page) => {
      await openHomeRecord(page, "rec-05");
      await page.evaluate(
        'document.querySelector("[data-not-in-budget-card]").scrollIntoView({ block: "start" })',
      );
      await page.click("[data-not-in-budget-switch]");
      await page.waitFor('[data-not-in-budget-switch][aria-checked="true"]');
    },
  },
  {
    // Ben's row of the same card with the dinner's bill photo on it.
    name: "record-edit-owed-photo",
    fixture: DEBTS,
    run: async (page) => {
      await openHomeRecord(page, "rec-16");
      await page.evaluate(
        'document.querySelector("[data-owed-card]").scrollIntoView({ block: "start" })',
      );
      await page.waitFor('[data-debt-photo-person="p-ben"]');
      await page.evaluate(
        'document.querySelector(\'[data-debt-photo-person="p-ben"]\').scrollIntoView({ block: "center" })',
      );
    },
  },
  {
    // Ann's ฿450 payback is an income record: its Paid back by card sits above the switch.
    name: "record-edit-paid-back-by",
    fixture: DEBTS,
    run: async (page) => {
      await openHomeRecord(page, "rec-18");
      await page.evaluate(
        'document.querySelector("[data-paid-back-by-card]").scrollIntoView({ block: "center" })',
      );
      await page.waitFor('[data-payback-person="p-ann"]');
    },
  },

  {
    // The You owe tab: Ben's borrowed ฿600, the only debt in that direction, under the
    // same one verb as the Owed tab.
    name: "debts-you-owe",
    fixture: DEBTS,
    run: async (page) => {
      await openDebts(page);
      await page.click('[data-debts-tab="youOwe"]');
      await page.waitFor('[data-person-card="p-ben"]');
      await page.waitFor('[data-debt-row="d-ben-borrowed"]');
      await page.waitForText("Mark all paid", "button");
    },
  },
  {
    // Paying Ben back: the sheet says "Pay Ben back" and moves money out.
    name: "debts-you-owe-payback-sheet",
    fixture: DEBTS,
    run: async (page) => {
      await openDebts(page);
      await page.click('[data-debts-tab="youOwe"]');
      await page.click('[data-debt-done="d-ben-borrowed"]');
      await page.waitFor("[data-payback-amount]");
      await page.waitForText("Pay Ben back", "h2");
    },
  },
  {
    // The You owe tab with no borrowed debts: the robot and the two ways to add one.
    name: "debts-you-owe-empty",
    run: async (page) => {
      await page.click('[data-quick-action="debts"]');
      await page.waitFor("[data-debts-total]");
      await page.click('[data-debts-tab="youOwe"]');
      await page.waitFor("[data-debts-empty-you-owe]");
      await page.waitForText("You don't owe anyone", "p");
    },
  },
  {
    // Ben's borrowed income: the "I need to pay this back" card is already on.
    name: "record-edit-borrowed",
    fixture: DEBTS,
    run: async (page) => {
      await openHomeRecord(page, "rec-19");
      await page.evaluate(
        'document.querySelector("[data-owe-card]").scrollIntoView({ block: "start" })',
      );
      await page.waitFor('[data-debt-person="p-ben"]');
      await page.waitFor("[data-owe-summary]");
    },
  },
  {
    // Ben's ฿400 repayment is a spending record: its "Paid back to" card sits above the switch.
    name: "record-edit-paid-back-to",
    fixture: DEBTS,
    run: async (page) => {
      await openHomeRecord(page, "rec-20");
      await page.evaluate(
        'document.querySelector("[data-paid-back-to-card]").scrollIntoView({ block: "center" })',
      );
      await page.waitFor('[data-payback-to-person="p-ben"]');
    },
  },
  {
    // ฿11,850 against K PLUS's ฿12,450: ฿600 less, exactly Ben's borrowed debt, ticked
    // as repaid. Nothing is left to explain, so the resolution choices are gone.
    name: "wallet-reconcile-repay",
    fixture: DEBTS,
    run: async (page) => {
      await openWalletDetail(page);
      await page.click('[data-wallet-slot="main"]');
      await page.waitFor("[data-reconcile-amount]");
      await page.click('[data-numpad-key="AC"]');
      await page.click('[data-numpad-key="1"]');
      await page.click('[data-numpad-key="1"]');
      await page.click('[data-numpad-key="8"]');
      await page.click('[data-numpad-key="5"]');
      await page.click('[data-numpad-key="0"]');
      await page.clickText("Done");
      await page.waitFor("[data-reconcile-repays-toggle]");
      await page.click("[data-reconcile-repays-toggle]");
      await page.waitFor('[data-payback-checkbox="d-ben-borrowed"]');
      await page.click('[data-payback-checkbox="d-ben-borrowed"]');
      await page.waitFor('[data-reconcile-repays][data-covered="true"]');
    },
  },

  // --------------------------------------------------------------- summary ---
  { name: "summary", run: openSummary },
  { name: "summary-dark", fixture: DARK, run: openSummary },
  { name: "summary-thai", fixture: THAI, run: openSummary },
  {
    name: "summary-compare",
    run: async (page) => {
      await openSummary(page);
      await page.click('[data-summary-view="compare"]');
      await page.waitFor('[data-compare-current]');
    },
  },
  {
    name: "summary-budgets",
    run: async (page) => {
      await page.click('[data-quick-action="budget"]');
      await page.waitForText("Add Budget");
      await page.waitFor("[data-summary-fab]");
    },
  },
  {
    // The debts data set in Budget view: no non-budget tiles. The shared switch
    // starts in All spending, so the scene flips it once (#1490).
    name: "summary-debts",
    fixture: { data: "debts" },
    run: async (page) => {
      await openSummary(page);
      await page.waitFor('[data-category-row="cat_food"]');
      await page.waitFor("[data-non-budget-toggle]");
      await page.click("[data-non-budget-toggle]");
      await page.waitFor('[data-non-budget-toggle][aria-pressed="true"]');
    },
  },
  {
    // All spending (the shared switch's default, #1490): Lent and To reimburse
    // join Spending as their own hatched tiles.
    name: "summary-non-budget",
    fixture: { data: "debts" },
    run: async (page) => {
      await openSummary(page);
      await page.waitFor("[data-non-budget-toggle]");
      await page.waitFor("[data-treemap-nonbudget]");
      await page.waitFor("[data-non-budget-chip]");
    },
  },
  {
    // The same All spending view on Income: the payback Ann sent is its own tile and row.
    name: "summary-non-budget-income",
    fixture: { data: "debts" },
    run: async (page) => {
      await openSummary(page);
      await page.waitFor("[data-non-budget-toggle]");
      await page.click('[data-summary-tab="income"]');
      await page.waitFor('[data-treemap-category="nonbudget:payback"]');
      // Income is not Budgets: Compare stays, the Add budget button does not.
      await page.waitFor('[data-summary-view="compare"]');
      const fab = await page.evaluate("!document.querySelector('[data-summary-fab]')");
      if (!fab) throw new Error("the Add budget button floats over Income");
    },
  },
  {
    name: "summary-non-budget-dark",
    fixture: { ...DARK, data: "debts" },
    run: async (page) => {
      await openSummary(page);
      await page.waitFor("[data-non-budget-toggle]");
      await page.waitFor("[data-treemap-nonbudget]");
      await page.waitFor("[data-non-budget-chip]");
    },
  },

  // -------------------------------------------------------------- settings ---
  { name: "settings", run: openSettings },
  // On Android My Moo also has the app lock switch (#79).
  { name: "settings-app-lock", fixture: { android: "granted" }, run: openSettings },
  // On Android My Moo also has the daily reminder (#80), here switched on.
  {
    name: "settings-reminder",
    fixture: { android: "granted", reminder: true },
    run: async (page) => {
      await openSettings(page);
      // Scroll to the bottom so the reminder's time picker is in view.
      await page.evaluate("window.scrollTo(0, document.body.scrollHeight)");
      await page.waitFor('input[type="time"]');
    },
  },
  { name: "settings-dark", fixture: DARK, run: openSettings },
  // The "What's new" page in My Moo (#104), opened from the bell. The version is already seen,
  // so Home shows no sheet. With the Android bridge, so the "Turn on" buttons show here too.
  {
    name: "settings-whats-new",
    fixture: { android: "granted", appVersion: "1.4.0" },
    run: async (page) => {
      await openSettings(page);
      await page.click("#settings-whats-new");
      await page.waitForText("Fingerprint app lock", "div");
    },
  },
  {
    name: "settings-appearance",
    run: async (page) => {
      await openSettings(page);
      await page.clickText("Appearance & Theme", "button *");
      await page.waitFor('button[aria-label="Back"]');
    },
  },
  {
    name: "settings-categories",
    run: async (page) => {
      await openSettings(page);
      await page.clickText("Categories & Tags", "button *");
      await page.waitFor('button[aria-label="Delete Food"]');
    },
  },
  {
    name: "settings-rules",
    run: async (page) => {
      await openSettings(page);
      await page.clickText("Auto-Categorize Rules", "button *");
      await page.waitFor('button[aria-label="Delete rule"]');
    },
  },
  // The hub scrolled to its end: the robot peeks over the navigation, clear of the last row.
  {
    name: "info-scrolled-bottom",
    run: async (page) => {
      await openSettings(page);
      await page.evaluate("window.scrollTo(0, document.body.scrollHeight)");
      // The robot is decorative (aria-hidden), so wait for it in the DOM, not by visibility.
      await page.evaluate(`(async () => {
        for (let i = 0; i < 100; i += 1) {
          if (document.querySelector('img[src*="peek-info"]')) return;
          await new Promise((done) => setTimeout(done, 50));
        }
        throw new Error("the peek robot did not appear at the end of Info");
      })()`);
    },
  },
  // Back from the feedback form closes it and leaves Info on Info, not Home (#1292).
  {
    name: "info-feedback-back",
    run: async (page) => {
      await openSettings(page);
      await page.evaluate(
        "document.querySelector('[data-feedback-row]').scrollIntoView({ block: 'center' })",
      );
      await page.click("[data-feedback-row]");
      await page.waitFor("[data-feedback-sheet]");
      await page.evaluate("window.__moojotHandleBack()");
      await page.evaluate(`(async () => {
        for (let i = 0; i < 100; i += 1) {
          if (!document.querySelector("[data-feedback-sheet]")) return;
          await new Promise((done) => setTimeout(done, 50));
        }
        throw new Error("the feedback sheet stayed open after Back");
      })()`);
      await page.waitFor("#settings-whats-new");
      await page.evaluate("window.scrollTo(0, 0)");
    },
  },
  {
    name: "settings-about",
    run: async (page) => {
      await openSettings(page);
      await page.clickText("About", "button *");
      await page.waitForText("Open-source licenses", "button *");
    },
  },
  // The Account page: the typed name and the optional Trajectonomics sign-in. The name is
  // empty here, so the field's placeholder shows the account's name once signed in.
  {
    name: "settings-account",
    fixture: { android: "granted" },
    run: async (page) => {
      await openSettings(page);
      await page.clickText("Account", "button *");
      await page.waitForText("Sign in", "button");
    },
  },
  // Signed in as Nok with no photo, so the name's first letter stands in for the picture.
  {
    name: "settings-account-signed-in",
    fixture: { android: "granted", platform: "signed-in" },
    run: async (page) => {
      await openSettings(page);
      await page.clickText("Account", "button *");
      await page.waitForText("Sign out", "button *");
    },
  },
  // The same account also signed in on a second phone: the card says so, with a button to set up Sync.
  {
    name: "settings-account-other-phones",
    fixture: { android: "granted", platform: "signed-in-phones", sync: "off" },
    run: async (page) => {
      await openSettings(page);
      await page.clickText("Account", "button *");
      await page.waitForText("Set up Sync", "button");
    },
  },
  // The sign-in is still in the browser: the page offers Try again above Cancel.
  {
    name: "settings-account-signing-in",
    fixture: { android: "granted", platform: "signing-in" },
    run: async (page) => {
      await openSettings(page);
      await page.clickText("Account", "button *");
      await page.waitForText("Try again", "button");
    },
  },
  {
    name: "settings-account-signing-in-th",
    fixture: { ...THAI, android: "granted", platform: "signing-in" },
    run: async (page) => {
      await openSettings(page, "th");
      await page.clickText("บัญชี", "button *");
      await page.waitForText("ลองอีกครั้ง", "button");
    },
  },
  // The browser handed the code back and the app is exchanging it: a spinner, and no
  // Try again or Cancel, because the sign-in is nearly done.
  {
    name: "settings-account-finishing",
    fixture: { android: "granted", platform: "signing-in-exchanging" },
    run: async (page) => {
      await openSettings(page);
      await page.clickText("Account", "button *");
      await page.waitForText("Finishing sign-in…", "p");
    },
  },
  // The person closed the browser without finishing: the normal Sign in button, with one
  // quiet line instead of waiting ten minutes behind "finish in the browser".
  {
    name: "settings-account-not-finished",
    fixture: { android: "granted", platform: "signed-out-cancelled" },
    run: async (page) => {
      await openSettings(page);
      await page.clickText("Account", "button *");
      await page.waitForText("Sign-in wasn't finished. Tap Sign in to try again.", "p");
    },
  },
  // The other-phones banner in Thai.
  {
    name: "settings-account-other-phones-th",
    fixture: { ...THAI, android: "granted", platform: "signed-in-phones", sync: "off" },
    run: async (page) => {
      await openSettings(page, "th");
      await page.clickText("บัญชี", "button *");
      await page.waitForText("ตั้งค่าซิงค์", "button");
    },
  },

  // -------------------------------------------------------------- sync ---
  // Sync's screens (docs/sync-screens.md, section 11). Each opens Info → Sync in the state its fixture names.
  { name: "sync-off", fixture: { android: "granted", sync: "off" }, run: async (page) => {
    await openSync(page);
    await page.waitForText("Turn on Sync", "button");
  } },
  { name: "sync-off-thai", fixture: { ...THAI, android: "granted", sync: "off" }, run: async (page) => {
    await openSync(page, "th");
    await page.waitForText("เปิดซิงค์", "button");
  } },
  // Step 1 with the address and the token typed.
  { name: "sync-server", fixture: { android: "granted", sync: "off" }, run: async (page) => {
    await openSync(page);
    await page.clickText("Turn on Sync", "button");
    await page.fill("[data-sync-address]", "https://sync.example.com");
    await page.fill("[data-sync-token]", "fixture-token");
    await page.waitForText("Next", "button");
  } },
  // Step 2: a typed password the meter scores in full, and its repeat.
  { name: "sync-password", fixture: { android: "granted", sync: "off" }, run: async (page) => {
    await openSync(page);
    await page.clickText("Turn on Sync", "button");
    await page.fill("[data-sync-address]", "https://sync.example.com");
    await page.fill("[data-sync-token]", "fixture-token");
    await page.clickText("Next", "button");
    await page.fill("[data-sync-password]", "Lantern-copper-7");
    await page.fill("[data-sync-repeat]", "Lantern-copper-7");
    await page.waitFor('[data-sync-score="4"]');
  } },
  // Step 2 with Make one for me: six words in clear text, scored in full.
  { name: "sync-password-generated", fixture: { android: "granted", sync: "off" }, run: async (page) => {
    await openSync(page);
    await page.clickText("Turn on Sync", "button");
    await page.fill("[data-sync-address]", "https://sync.example.com");
    await page.fill("[data-sync-token]", "fixture-token");
    await page.clickText("Next", "button");
    await page.clickText("Make one for me", "button");
    await page.waitFor('[data-sync-score="4"]');
  } },
  // The recovery key on its first showing, in light and dark.
  { name: "sync-recovery-key", fixture: { android: "granted", sync: "recovery" }, run: async (page) => {
    await openSync(page);
    await page.waitForText("I saved it", "button");
  } },
  { name: "sync-recovery-key-dark", fixture: { ...DARK, android: "granted", sync: "recovery" }, run: async (page) => {
    await openSync(page);
    await page.waitForText("I saved it", "button");
  } },
  // The check: Math.random is pinned by openSettings, so groups 1 and 2 are asked.
  { name: "sync-recovery-check", fixture: { android: "granted", sync: "recovery" }, run: async (page) => {
    await openSync(page);
    await page.clickText("I saved it", "button");
    await page.waitForText("Finish", "button");
  } },
  // Add this phone: the address is typed, and the unlock step asks for the sync password.
  { name: "sync-add-unlock", fixture: { android: "granted", sync: "off" }, run: async (page) => {
    await openSync(page);
    await page.clickText("Add this phone", "button");
    await page.fill("[data-sync-address]", "https://sync.example.com");
    await page.fill("[data-sync-token]", "fixture-token");
    await page.clickText("Next", "button");
    await page.waitForText("Unlock your records", "h3");
  } },
  // Turn on, when this server already has Sync: the password step keeps what was typed, shows the
  // words, and offers Add this phone (the fixture's sync_turn_on refuses with account-has-sync).
  { name: "sync-turn-on-has-sync", fixture: { android: "granted", sync: "off", syncTurnOnError: "account-has-sync" }, run: async (page) => {
    await openSync(page);
    await page.clickText("Turn on Sync", "button");
    await page.fill("[data-sync-address]", "https://sync.example.com");
    await page.fill("[data-sync-token]", "fixture-token");
    await page.clickText("Next", "button");
    await page.fill("[data-sync-password]", "Lantern-copper-7");
    await page.fill("[data-sync-repeat]", "Lantern-copper-7");
    await page.waitFor('[data-sync-score="4"]');
    await page.clickText("Turn on Sync", "button");
    await page.waitForText("This server already has your Sync. Add this phone instead.", "p");
    await page.waitForText("Add this phone", "button");
  } },
  // The status screen when Sync is up to date, in light and dark.
  { name: "sync-idle", fixture: { android: "granted", sync: "idle" }, run: async (page) => {
    await openSync(page);
    await page.waitForText("Up to date", "p");
  } },
  { name: "sync-idle-dark", fixture: { ...DARK, android: "granted", sync: "idle" }, run: async (page) => {
    await openSync(page);
    await page.waitForText("Up to date", "p");
  } },
  // A hold, with its two counts, in English and in Thai.
  { name: "sync-held", fixture: { android: "granted", sync: "held" }, run: async (page) => {
    await openSync(page);
    await page.waitForText("Check before this phone changes", "h3");
  } },
  { name: "sync-held-thai", fixture: { ...THAI, android: "granted", sync: "held" }, run: async (page) => {
    await openSync(page, "th");
    await page.waitForText("ตรวจก่อนที่เครื่องนี้จะเปลี่ยน", "h3");
  } },
  // A problem: the server cannot be reached.
  { name: "sync-problem", fixture: { android: "granted", sync: "problem" }, run: async (page) => {
    await openSync(page);
    await page.waitForText("Can't reach your server. Changes stay on this phone and sync later.", "p");
  } },
  // The owner deleted the synced space: sync has stopped, and the person is told once (#1554, item 7).
  { name: "sync-deleted", fixture: { android: "granted", sync: "deleted" }, run: async (page) => {
    await openSync(page);
    await page.waitForText("Sync has stopped: the owner deleted this synced space.", "p");
    await page.waitForText("Your records are still on this phone.", "p");
    const hasSyncNow = await page.evaluate(
      `Array.from(document.querySelectorAll("button")).some((b) => b.textContent?.trim() === "Sync now")`,
    );
    if (hasSyncNow) throw new Error("Sync now button must not appear for a deleted space");
  } },
  // A phone restored from a copy: add it again.
  { name: "sync-restored", fixture: { android: "granted", sync: "restored" }, run: async (page) => {
    await openSync(page);
    await page.waitForText("Add this phone", "button");
  } },
  // Turn off, with its confirm block open.
  { name: "sync-turn-off", fixture: { android: "granted", sync: "idle" }, run: async (page) => {
    await openSync(page);
    await page.clickText("Turn off Sync", "button");
    await page.waitForText("Turn off on this phone", "button");
  } },
  // Home's card for a hold, above the quick actions.
  // The card and a record row load after the first paint, so the capture waits for both.
  { name: "home-sync-held", fixture: { android: "granted", sync: "held" }, run: async (page) => {
    await page.waitFor("[data-sync-home-card]");
    await page.waitFor("[data-swipe-row]");
  } },
  // The other-phones banner when Sync is on here: its button opens Sync.
  { name: "settings-account-other-phones-sync", fixture: { android: "granted", platform: "signed-in-phones", sync: "idle" }, run: async (page) => {
    await openSettings(page);
    await page.clickText("Account", "button *");
    await page.waitForText("Open Sync", "button");
  } },

  // -------------------------------------------------------------- app lock ---
  // The opt-in lock (#79) after the person closed Android's unlock prompt.
  { name: "app-lock", fixture: { android: "granted", appLock: true }, ready: "#lock-title" },
  { name: "app-lock-dark", fixture: { ...DARK, android: "granted", appLock: true }, ready: "#lock-title" },
  { name: "app-lock-thai", fixture: { ...THAI, android: "granted", appLock: true }, ready: "#lock-title" },

  // ------------------------------------------------------------ onboarding ---
  {
    name: "onboarding-welcome",
    fixture: { data: "empty", onboarding: "pending" },
    ready: "#onb-title-0",
  },
  {
    name: "onboarding-private",
    fixture: { data: "empty", onboarding: "pending" },
    ready: "#onb-title-0",
    run: async (page) => {
      await page.click('button[aria-label="Go to step 2"]');
      await page.waitFor("#onb-title-1");
    },
  },
  {
    // The usage stats are opt-in: the page highlights what is sent and what never is.
    name: "onboarding-stats",
    fixture: { data: "empty", onboarding: "pending" },
    ready: "#onb-title-0",
    run: async (page) => {
      await page.click('button[aria-label="Go to step 3"]');
      await page.waitFor("#onb-title-2");
    },
  },
  {
    name: "onboarding-stats-dark",
    fixture: { ...DARK, data: "empty", onboarding: "pending" },
    ready: "#onb-title-0",
    run: async (page) => {
      await page.click('button[aria-label="Go to step 3"]');
      await page.waitFor("#onb-title-2");
    },
  },
  {
    name: "onboarding-scan",
    fixture: { data: "empty", onboarding: "pending" },
    ready: "#onb-title-0",
    run: async (page) => {
      await page.click('button[aria-label="Go to step 4"]');
      await page.waitFor("#onb-title-3");
    },
  },
  {
    name: "onboarding-setup",
    fixture: { data: "empty", onboarding: "pending" },
    ready: "#onb-title-0",
    run: async (page) => {
      await page.click('button[aria-label="Go to step 5"]');
      await page.waitFor("#onb-title-4");
    },
  },
  {
    name: "onboarding-habits",
    fixture: { data: "empty", onboarding: "pending" },
    ready: "#onb-title-0",
    run: async (page) => {
      await page.click('button[aria-label="Go to step 6"]');
      await page.waitFor("#onb-title-5");
    },
  },
  {
    // The last step says the first scan starts on "Let's go" (#47).
    name: "onboarding-done-scan",
    fixture: FIRST_RUN_ANDROID,
    ready: "#onb-title-0",
    run: async (page) => {
      await page.click('button[aria-label="Go to step 8"]');
      await page.waitFor("#onb-title-7");
    },
  },
  {
    // Finishing the first tour starts the scan by itself (#47).
    name: "onboarding-first-scan",
    fixture: FIRST_RUN_ANDROID,
    ready: "#onb-title-0",
    run: async (page) => {
      await page.click('button[aria-label="Go to step 8"]');
      await page.waitFor("#onb-title-7");
      await page.clickText("Let's go");
      await page.waitForText("Scanning new slips...", "*");
      await page.evaluate(`(() => {
        const scans = window.__moojotScans;
        if (scans.length !== 1 || scans[0].sinceSec !== ${FIRST_SCAN_SINCE}) {
          throw new Error("expected one scan since ${FIRST_SCAN_SINCE}, got " + JSON.stringify(scans));
        }
      })()`);
    },
  },

  // --------------------------------------------------------------- guides ---
  // The wallet guide, over the Wallet tab, in both themes.
  {
    name: "guide-wallet",
    fixture: { showGuides: ["wallet"] },
    run: async (page) => {
      await openTab(page, "wallet");
      await page.waitFor("[data-guide-sheet][data-guide-id='wallet']");
      await page.waitForText("Got it");
    },
  },
  {
    name: "guide-wallet-dark",
    fixture: { ...DARK, showGuides: ["wallet"] },
    run: async (page) => {
      await openTab(page, "wallet");
      await page.waitFor("[data-guide-sheet][data-guide-id='wallet']");
      await page.waitForText("Got it");
    },
  },
  // The investment guide, on a Wallet visit where the wallet guide itself will not open.
  {
    name: "guide-invest",
    fixture: { showGuides: ["invest"] },
    run: async (page) => {
      await openTab(page, "wallet");
      await page.waitFor("[data-guide-sheet][data-guide-id='invest']");
      await page.waitForText("Your investments", "h2");
    },
  },
  // The eye button's guide, over Home, where the month has money outside the budget.
  {
    name: "guide-not-in-budget",
    fixture: { ...DEBTS, showGuides: ["not-in-budget"] },
    run: async (page) => {
      await page.waitFor("[data-guide-sheet][data-guide-id='not-in-budget']");
      await page.waitForText("Spending outside the budget", "h2");
      await page.waitForText("Got it");
    },
  },
  // The slips guide, replayed from Info's How to use page.
  {
    name: "guide-slips",
    run: async (page) => {
      await openSettings(page);
      await page.click("[data-howto-open]");
      await page.waitFor("[data-howto-guide='slips']");
      await page.evaluate(
        "document.querySelector('[data-howto-guide=\"slips\"]').scrollIntoView({ block: 'center' })",
      );
      await page.click("[data-howto-guide='slips']");
      await page.waitFor("[data-guide-sheet][data-guide-id='slips']");
      await page.waitForText("Your slips, read for you", "h2");
    },
  },
  // Info's How to use row: the welcome tour and every guide, one tap away.
  {
    name: "guide-howto",
    run: async (page) => {
      await openSettings(page);
      await page.evaluate("document.querySelector('[data-howto]').scrollIntoView({ block: 'start' })");
      await page.waitFor("[data-howto-open]");
      await page.waitForText("How to use", "div");
      await page.waitForText("Tour and 9 guides", "div");
    },
  },
  // The How to use page: the welcome tour, then one row per guide.
  {
    name: "info-howto",
    run: async (page) => {
      await openSettings(page);
      await page.click("[data-howto-open]");
      await page.waitFor("[data-howto-guide='reminder']");
      await page.waitForText("Welcome tour");
    },
  },
  // A guide replayed from How to has nothing to suppress: no "Don't show again" button (#1292).
  {
    name: "guide-replay-no-dismiss",
    run: async (page) => {
      await openSettings(page);
      await page.click("[data-howto-open]");
      await page.waitFor("[data-howto-guide='wallet']");
      await page.click("[data-howto-guide='wallet']");
      await page.waitFor("[data-guide-sheet][data-guide-id='wallet']");
      await page.evaluate(`(() => {
        if (document.querySelector("[data-guide-dismiss]")) {
          throw new Error("a replayed guide offered Don't show again");
        }
      })()`);
      await page.waitForText("Got it");
    },
  },
  // The widget guide when the launcher cannot pin: the manual steps, not the pin button.
  {
    name: "guide-widget-steps",
    run: async (page) => {
      await openSettings(page);
      await page.click("[data-howto-open]");
      await page.waitFor("[data-howto-guide='widget']");
      await page.evaluate(
        "document.querySelector('[data-howto-guide=\"widget\"]').scrollIntoView({ block: 'center' })",
      );
      await page.click("[data-howto-guide='widget']");
      await page.waitFor("[data-guide-sheet][data-guide-id='widget']");
      await page.waitForText("Long-press your home screen → Widgets → OpenJot", "p");
    },
  },
  // After the tour, the first new jot asks to turn the daily reminder on.
  {
    name: "guide-reminder-prompt",
    fixture: { reminderPrompt: true },
    run: async (page) => {
      await page.clickText("Add Record");
      await page.waitFor("[data-record-sheet]");
      await page.click('[data-numpad-key="5"]');
      await page.click('[data-numpad-key="0"]');
      await page.clickText("Save");
      await page.waitFor("[data-guide-sheet][data-guide-id='reminder']");
      await page.waitForText("Remind me to jot each day?", "h2");
      await page.waitForText("Turn on");
      await page.waitForText("Not now");
    },
  },
];
