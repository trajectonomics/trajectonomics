#!/usr/bin/env node
// Regression test for the welcome tour: no step scrolls on a 360×640 phone, in Thai and English.
// A step that needs its page to scroll loses the rest of its content below the fold, so each
// step's scroll container must be exactly as tall as it is.
//
// Zero dependencies, like month-swipe-width.mjs: builds the app with Vite (unless --no-build),
// serves build/ with node:http, launches headless Chrome and drives it over the DevTools
// Protocol. The fake backend is the screenshot fixture, so the tour opens on empty data.
//
// Usage:  node tests/e2e/onboarding-no-scroll.mjs              (builds first)
//         node tests/e2e/onboarding-no-scroll.mjs --no-build   (reuse build/)
// Env:    CHROME_BIN=/path/to/chrome   (default: google-chrome / chromium on PATH)
//
// Exit codes: 0 = pass, or skipped because no browser was found; 1 = failure.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { fixtureScript } from "../screenshots/fixture.mjs";
import { BUILD_DIR, Cdp, buildApp, findChrome, launchChrome, serveBuild, sleep } from "./harness.mjs";

const VIEWPORT = { width: 360, height: 640 };
const LANGUAGES = ["th", "en"];
// A step change walks the band to the new step's height over STAGE_WALK_MS (730ms); measure after it.
const WALK_SETTLE_MS = 900;

const log = (...args) => console.log("[onboarding-no-scroll]", ...args);

async function measureTour(chromeBin, lang) {
  const chrome = launchChrome(chromeBin);
  const { server, url } = await serveBuild();
  let cdp;
  try {
    cdp = await Cdp.connect(await chrome.endpoint);
    const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
    const send = (method, params) => cdp.send(method, params, sessionId);
    const evaluate = async (expression) => {
      const { result, exceptionDetails } = await send("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (exceptionDetails) throw new Error(`Page error: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
      return result.value;
    };

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", { ...VIEWPORT, deviceScaleFactor: 1, mobile: true });
    await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: fixtureScript({ lang, data: "empty", onboarding: "pending" }),
    });

    const loaded = cdp.waitFor("Page.loadEventFired", sessionId);
    await send("Page.navigate", { url });
    await loaded;

    const deadline = Date.now() + 15000;
    while (!(await evaluate(`!!document.getElementById("onb-title-0")`))) {
      if (Date.now() > deadline) throw new Error("The welcome tour never opened");
      await sleep(100);
    }
    await sleep(WALK_SETTLE_MS);

    const count = await evaluate(`document.querySelectorAll('[role="dialog"] section').length`);
    const rows = [];
    for (let i = 0; i < count; i += 1) {
      await evaluate(`document.querySelector('[role="dialog"] nav').querySelectorAll("button")[${i}].click()`);
      await sleep(WALK_SETTLE_MS);
      rows.push({
        lang,
        step: i + 1,
        ...(await evaluate(`(() => {
          const section = document.querySelectorAll('[role="dialog"] section')[${i}];
          return {
            title: section.querySelector('[id^="onb-title-"]')?.textContent.trim() ?? "",
            scrollHeight: section.scrollHeight,
            clientHeight: section.clientHeight,
          };
        })()`)),
      });
    }
    return rows;
  } finally {
    cdp?.close();
    chrome.close();
    server.close();
  }
}

async function main() {
  const chromeBin = findChrome();
  if (!chromeBin) {
    log(
      process.env.CHROME_BIN
        ? `SKIP: CHROME_BIN=${process.env.CHROME_BIN} does not exist.`
        : "SKIP: no Chrome/Chromium found on PATH. Set CHROME_BIN to run this test.",
    );
    return 0;
  }

  if (!process.argv.includes("--no-build") || !existsSync(join(BUILD_DIR, "index.html"))) {
    log("building with vite...");
    if (!buildApp()) {
      log("FAIL: vite build failed");
      return 1;
    }
  }

  log(`browser: ${chromeBin}, viewport ${VIEWPORT.width}×${VIEWPORT.height}`);
  const failures = [];
  for (const lang of LANGUAGES) {
    const rows = await measureTour(chromeBin, lang);
    for (const row of rows) {
      const scrolls = row.scrollHeight > row.clientHeight + 1;
      log(`${row.lang} step ${row.step} "${row.title}": scrollHeight ${row.scrollHeight}, clientHeight ${row.clientHeight}${scrolls ? "  <- scrolls" : ""}`);
      if (scrolls) failures.push(`${row.lang} step ${row.step} "${row.title}" scrolls by ${row.scrollHeight - row.clientHeight}px`);
    }
  }
  if (failures.length) {
    log(`FAIL: ${failures.length} tour step(s) scroll at ${VIEWPORT.width}×${VIEWPORT.height}:`);
    for (const f of failures) log(`  - ${f}`);
    return 1;
  }
  log(`PASS: no welcome tour step scrolls at ${VIEWPORT.width}×${VIEWPORT.height}, in ${LANGUAGES.join(" and ")}.`);
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    log(`FAIL: ${error.stack ?? error}`);
    process.exit(1);
  },
);
