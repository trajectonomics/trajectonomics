// The Tauri command surface. Each wrapper is checked for the command name and the exact
// argument object the Rust side names, because a renamed key fails at runtime, not at build.
import { test } from "node:test";
import assert from "node:assert/strict";

const calls = [];
const replies = new Map();

globalThis.window = {
  __TAURI_INTERNALS__: {
    invoke: async (command, args) => {
      calls.push({ command, args });
      return replies.has(command) ? replies.get(command) : { command };
    },
  },
};

const {
  api,
  hasAndroidBridge,
  triggerAndroidDownloadOrShare,
} = await import("../../src/lib/api.ts");

function reset() {
  calls.length = 0;
  replies.clear();
}

/** Call one wrapper and return the recorded command and args. */
async function record(call) {
  reset();
  const result = await call();
  assert.equal(calls.length, 1, "one invoke");
  return { ...calls[0], result };
}

const statementInput = {
  kind: "spending",
  amountSatang: 10000,
  localDate: "2026-12-06",
  accountId: "kbank",
  categoryId: "cat_food",
  tagIds: [],
};
const holdingInput = {
  accountId: "kbank",
  assetClass: "stock",
  market: "th",
  name: "SCB",
  units: "10",
  valueSatang: 10000,
  costSatang: 9000,
};
const personInput = { name: "Ann", phone: null, note: null, photoPath: null };
const settings = { language: "en", monthStartDay: 1 };

test("pocket and holding wrappers send every argument by name", async () => {
  const cases = [
    [() => api.createPocket("scb", "Travel", "plane", "#aabbcc"), "create_pocket", {
      accountId: "scb", name: "Travel", icon: "plane", color: "#aabbcc",
    }],
    [() => api.renamePocket("p1", "Trip"), "rename_pocket", { id: "p1", name: "Trip" }],
    [() => api.updatePocket("p1", "Trip", null, "#ffffff"), "update_pocket", {
      id: "p1", name: "Trip", icon: null, color: "#ffffff",
    }],
    [() => api.archivePocket("p1"), "archive_pocket", { id: "p1" }],
    [() => api.removeWallet("scb"), "remove_wallet", { accountId: "scb" }],
    [() => api.removePocket("p1", true), "remove_pocket", { id: "p1", moveToMain: true }],
    [() => api.reconcileGuess("scb", "p1"), "reconcile_guess", { accountId: "scb", pocketId: "p1" }],
    [() => api.reconcileBalance({ accountId: "scb", actualSatang: 100 }), "reconcile_balance", {
      input: { accountId: "scb", actualSatang: 100 },
    }],
    [() => api.addHolding(holdingInput), "add_holding", { input: holdingInput }],
    [() => api.buyHolding({ recordId: "r1" }), "buy_holding", { input: { recordId: "r1" } }],
    [() => api.updateHolding({ holdingId: "h1" }), "update_holding", {
      input: { holdingId: "h1" },
    }],
    [() => api.removeHolding("h1"), "remove_holding", { holdingId: "h1" }],
    [() => api.getWallets(), "get_wallets", {}],
  ];
  for (const [call, command, args] of cases) {
    const sent = await record(call);
    assert.equal(sent.command, command);
    assert.deepEqual(sent.args, args, command);
  }
});

test("record, account and category wrappers send every argument by name", async () => {
  const cases = [
    [() => api.upsertBudget({ scopeType: "category" }), "upsert_budget", {
      input: { scopeType: "category" },
    }],
    [() => api.deleteBudget("b1"), "delete_budget", { id: "b1" }],
    [() => api.saveRecord(statementInput), "save_record", { input: statementInput }],
    [() => api.setRecordCategory("r1", "c1"), "set_record_category", {
      recordId: "r1", categoryId: "c1",
    }],
    [() => api.deleteRecord("r1"), "delete_record", { id: "r1" }],
    [() => api.deleteRecurringRule("rule1"), "delete_recurring_rule", { ruleId: "rule1" }],
    [() => api.postDueRecurringRecords(), "post_due_recurring_records", {}],
    [() => api.searchRecords("noodle"), "search_records", { query: "noodle" }],
    [() => api.getRecord("r1"), "get_record", { id: "r1" }],
    [() => api.getAccounts(), "get_accounts", {}],
    [() => api.toggleAccountEnabled("scb", false), "toggle_account_enabled", {
      id: "scb", enabled: false,
    }],
    [() => api.createCategory({ nameEn: "Hobbies" }), "create_category", {
      input: { nameEn: "Hobbies" },
    }],
    [() => api.deleteCategory("c1"), "delete_category", { id: "c1" }],
    [() => api.getCategories(), "get_categories", {}],
    [() => api.getTags(), "get_tags", {}],
    [() => api.createTag("trip"), "create_tag", { name: "trip", color: null }],
    [() => api.createTag("trip", "#123456"), "create_tag", { name: "trip", color: "#123456" }],
    [() => api.toggleTagDisabled("t1", true), "toggle_tag_disabled", { id: "t1", disabled: true }],
    [() => api.getSettings(), "get_settings", {}],
    [() => api.updateSettings(settings), "update_settings", { settings }],
  ];
  for (const [call, command, args] of cases) {
    const sent = await record(call);
    assert.equal(sent.command, command);
    assert.deepEqual(sent.args, args, command);
  }
});

test("slip, donation and intake wrappers send every argument by name", async () => {
  const candidates = [{ mediaId: "m1" }];
  const shownMeta = { amountSatang: 100, payee: "Shop" };
  const feedback = { message: "Nice", replyEmail: null, lang: "en", platform: null };
  const cases = [
    [() => api.getAlbumScanKeywords(), "get_album_scan_keywords", {}],
    [() => api.listKnownSlipMediaIds(), "list_known_slip_media_ids", {}],
    [() => api.rememberScannedMedia(["m1"]), "remember_scanned_media", { ids: ["m1"] }],
    [() => api.listScannedMonths(), "list_scanned_months", {}],
    [() => api.rememberScannedMonths(["2026-12"]), "remember_scanned_months", {
      months: ["2026-12"],
    }],
    [() => api.importSlipCandidates(candidates), "import_slip_candidates", { candidates }],
    [() => api.reparseAllSlips(), "reparse_all_slips", {}],
    [() => api.slipRereadPreview(), "slip_reread_preview", {}],
    [() => api.slipRereadApply(["r1", "r2"]), "slip_reread_apply", { recordIds: ["r1", "r2"] }],
    [() => api.slipFeedbackPrompt(), "slip_feedback_prompt", {}],
    [() => api.slipFeedbackAnswer("dismiss"), "slip_feedback_answer", { choice: "dismiss" }],
    [() => api.donationCandidates("th", "android"), "donation_candidates", {
      lang: "th", platform: "android",
    }],
    [() => api.donationImage("r1"), "donation_image", { recordId: "r1" }],
    [() => api.sendDonation("r1", "en", null, shownMeta, "abc"), "send_donation", {
      recordId: "r1", lang: "en", platform: null, shownMeta, imageBase64: "abc",
    }],
    [() => api.intakeReceipts(), "intake_receipts", {}],
    [() => api.intakeReceiptsStatus(), "intake_receipts_status", {}],
    [() => api.deleteIntakeReceipt("i1"), "delete_intake_receipt", { id: "i1" }],
    [() => api.getBackfillTargets(), "get_backfill_targets", {}],
    [() => api.applySlipBackfill([{ contentSha256: "x" }]), "apply_slip_backfill", {
      items: [{ contentSha256: "x" }],
    }],
    [() => api.listPayeeRules(), "list_payee_rules", {}],
    [() => api.upsertPayeeRule("noodle", "c1"), "upsert_payee_rule", {
      pattern: "noodle", categoryId: "c1",
    }],
    [() => api.deletePayeeRule("rule1"), "delete_payee_rule", { id: "rule1" }],
    [() => api.autoCategorizeUncategorized(), "auto_categorize_uncategorized", {}],
    [() => api.suggestCategories(["r1"]), "suggest_categories", { recordIds: ["r1"] }],
    [() => api.exportRecordsCsv(), "export_records_csv", {}],
    [() => api.exportBackupJson(), "export_backup_json", {}],
    [() => api.sendFeedback(feedback), "send_feedback", { input: feedback }],
  ];
  for (const [call, command, args] of cases) {
    const sent = await record(call);
    assert.equal(sent.command, command);
    assert.deepEqual(sent.args, args, command);
  }
});

test("people, debts and photos send every argument by name", async () => {
  const cases = [
    [() => api.listPeople(), "list_people", {}],
    [() => api.suggestDebtPerson("Ann"), "suggest_debt_person", { payee: "Ann" }],
    [() => api.savePerson(personInput), "save_person", { input: personInput }],
    [() => api.archivePerson("p1"), "archive_person", { id: "p1" }],
    [() => api.listDebts("all"), "list_debts", { status: "all" }],
    [() => api.payBack({ debtId: "d1" }), "pay_back", { input: { debtId: "d1" } }],
    [() => api.setDebtForgiven("d1", true), "set_debt_forgiven", {
      debtId: "d1", forgiven: true,
    }],
    [() => api.photoPathsInUse(), "photo_paths_in_use", {}],
  ];
  for (const [call, command, args] of cases) {
    const sent = await record(call);
    assert.equal(sent.command, command);
    assert.deepEqual(sent.args, args, command);
  }
});

test("home, summary and compare drop an empty account filter and keep a real one", async () => {
  let sent = await record(() => api.getHomeData(0));
  assert.deepEqual(sent.args, { periodOffset: 0, accountIds: null });
  assert.deepEqual(sent.result, { command: "get_home_data" });

  sent = await record(() => api.getHomeData(1, ["scb", "kbank"]));
  assert.deepEqual(sent.args, { periodOffset: 1, accountIds: ["scb", "kbank"] });

  sent = await record(() => api.getHomeData(0, []));
  assert.deepEqual(sent.args, { periodOffset: 0, accountIds: null });

  sent = await record(() => api.getSummaryData(0, "spending"));
  assert.deepEqual(sent.args, {
    periodOffset: 0,
    kind: "spending",
    accountIds: null,
    includeNonBudget: false,
  });
  sent = await record(() => api.getSummaryData(2, "income", ["scb"], true));
  assert.deepEqual(sent.args, {
    periodOffset: 2,
    kind: "income",
    accountIds: ["scb"],
    includeNonBudget: true,
  });

  sent = await record(() => api.getCompareData(0, "spending"));
  assert.deepEqual(sent.args, {
    periodOffset: 0,
    kind: "spending",
    months: 6,
    accountIds: null,
    includeNonBudget: false,
  });
  sent = await record(() => api.getCompareData(1, "income", 3, ["scb"], true));
  assert.deepEqual(sent.args, {
    periodOffset: 1,
    kind: "income",
    months: 3,
    accountIds: ["scb"],
    includeNonBudget: true,
  });
});

test("getBudgets sends the filter, and the reply passes through unchanged", async () => {
  let sent = await record(() => api.getBudgets(0));
  assert.deepEqual(sent.args, { periodOffset: 0, accountIds: null });
  sent = await record(() => api.getBudgets(3, ["scb"]));
  assert.deepEqual(sent.args, { periodOffset: 3, accountIds: ["scb"] });

  reset();
  replies.set("get_accounts", [{ id: "scb" }]);
  assert.deepEqual(await api.getAccounts(), [{ id: "scb" }]);
});

test("an import with no password sends null, and a real one is kept", async () => {
  let sent = await record(() => api.importStatementPdf("JVBERi0="));
  assert.deepEqual(sent.args, { input: { pdfBase64: "JVBERi0=", password: null } });
  sent = await record(() => api.importStatementPdf("JVBERi0=", ""));
  assert.deepEqual(sent.args, { input: { pdfBase64: "JVBERi0=", password: null } });
  sent = await record(() => api.importStatementPdf("JVBERi0=", "secret"));
  assert.deepEqual(sent.args, { input: { pdfBase64: "JVBERi0=", password: "secret" } });
});

test("the Android bridge is reported only when Android answers it is native", () => {
  const saved = globalThis.window;
  try {
    globalThis.window = undefined;
    assert.equal(hasAndroidBridge(), false);

    globalThis.window = {};
    assert.equal(hasAndroidBridge(), false);

    globalThis.window = { MooJotAndroid: { isAndroidNative: () => false } };
    assert.equal(hasAndroidBridge(), false);

    globalThis.window = { MooJotAndroid: { isAndroidNative: () => true } };
    assert.equal(hasAndroidBridge(), true);
  } finally {
    globalThis.window = saved;
  }
});

test("a share goes through Android's file bridge when it is there", () => {
  const saved = globalThis.window;
  const shared = [];
  try {
    globalThis.window = {
      MooJotAndroid: {
        isAndroidNative: () => true,
        shareTextFile: (filename, mimeType, content) => {
          shared.push({ filename, mimeType, content });
          return true;
        },
      },
    };
    assert.equal(triggerAndroidDownloadOrShare("a.csv", "text/csv", "x,y"), true);
    assert.deepEqual(shared, [{ filename: "a.csv", mimeType: "text/csv", content: "x,y" }]);
  } finally {
    globalThis.window = saved;
  }
});

test("in a browser the same share downloads a blob through an anchor", () => {
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    createObjectURL: URL.createObjectURL,
    revokeObjectURL: URL.revokeObjectURL,
  };
  const clicked = [];
  const created = [];
  const revoked = [];
  try {
    globalThis.window = {};
    globalThis.document = {
      createElement: (tag) => {
        assert.equal(tag, "a");
        return {
          click() {
            clicked.push(this.download);
          },
        };
      },
    };
    URL.createObjectURL = (blob) => {
      created.push(blob);
      return "blob:demo";
    };
    URL.revokeObjectURL = (url) => revoked.push(url);

    assert.equal(triggerAndroidDownloadOrShare("a.csv", "text/csv", "x,y"), true);
    assert.equal(created.length, 1);
    assert.equal(created[0].type, "text/csv");
    assert.deepEqual(clicked, ["a.csv"]);
    assert.deepEqual(revoked, ["blob:demo"]);
  } finally {
    globalThis.window = saved.window;
    globalThis.document = saved.document;
    URL.createObjectURL = saved.createObjectURL;
    URL.revokeObjectURL = saved.revokeObjectURL;
  }
});

test("the sync wrappers name their command and send the arguments by name", async () => {
  const cases = [
    [
      () => api.syncCheckPassword("correct horse battery"),
      "sync_check_password",
      { password: "correct horse battery" },
    ],
    [() => api.syncGeneratePassphrase(), "sync_generate_passphrase", {}],
    [() => api.syncUnlock(""), "sync_unlock", { keystoreBlob: "" }],
    [
      () => api.syncTurnOn({ relayUrl: "http://10.0.2.2:8787", token: "t", password: "p" }),
      "sync_turn_on",
      { relayUrl: "http://10.0.2.2:8787", token: "t", password: "p" },
    ],
    [
      () =>
        api.syncAddPhone({
          relayUrl: "https://sync.example.com",
          token: null,
          password: null,
          recoveryKey: "k",
        }),
      "sync_add_phone",
      { relayUrl: "https://sync.example.com", token: null, password: null, recoveryKey: "k" },
    ],
    [() => api.syncDecideHold(true), "sync_decide_hold", { approve: true }],
    [() => api.syncNow(), "sync_now", {}],
    // The sharing wrappers (docs/sync-screens.md, section 13): the names and the argument keys the Rust side takes.
    [() => api.syncSpaces(), "sync_spaces", {}],
    [() => api.syncRequests(), "sync_requests", {}],
    [() => api.syncShared(), "sync_shared", {}],
    [
      () => api.syncSpaceCreate({ kind: "household", name: "Home", myName: "Ann", summaries: null }),
      "sync_space_create",
      { kind: "household", name: "Home", myName: "Ann", summaries: null },
    ],
    [
      () => api.syncInvite({ spaceId: "s1", role: "writer", history: "from-now" }),
      "sync_invite",
      { spaceId: "s1", role: "writer", history: "from-now" },
    ],
    [
      () => api.syncJoinSpace({ link: "https://relay.test/join", myName: "Ben" }),
      "sync_join_space",
      { link: "https://relay.test/join", myName: "Ben" },
    ],
    [
      () => api.syncAdmit({ inviteId: "i1", code: "01234567 12345678" }),
      "sync_admit",
      { inviteId: "i1", code: "01234567 12345678" },
    ],
    [() => api.syncDecline({ inviteId: "i1" }), "sync_decline", { inviteId: "i1" }],
    [
      () => api.syncAccept({ spaceId: "s1", code: "01234567 12345678" }),
      "sync_accept",
      { spaceId: "s1", code: "01234567 12345678" },
    ],
    [() => api.syncMembers({ spaceId: "s1" }), "sync_members", { spaceId: "s1" }],
    [
      () => api.syncRemove({ spaceId: "s1", accountId: "acct_b", dryRun: true }),
      "sync_remove",
      { spaceId: "s1", accountId: "acct_b", dryRun: true },
    ],
    [() => api.syncLeave({ spaceId: "s1" }), "sync_leave", { spaceId: "s1" }],
    [
      () => api.syncSetRole({ spaceId: "s1", accountId: "acct_b", role: "reader" }),
      "sync_set_role",
      { spaceId: "s1", accountId: "acct_b", role: "reader" },
    ],
    [
      () => api.syncSummaries({ spaceId: "s1", summaries: ["openjot.month-summary"] }),
      "sync_summaries",
      { spaceId: "s1", summaries: ["openjot.month-summary"] },
    ],
  ];
  for (const [call, command, args] of cases) {
    const sent = await record(call);
    assert.equal(sent.command, command);
    assert.deepEqual(sent.args, args, command);
  }
});
