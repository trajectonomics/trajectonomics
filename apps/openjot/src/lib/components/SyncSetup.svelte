<script lang="ts">
  // The Sync steps inside the Sync sub-page: the server, then the sync password (Turn on) or the
  // unlock (Add this phone), then the recovery key and the check that it was kept. SyncView says
  // which flow starts and where a resumed one begins; this component owns the steps' fields and
  // their Back claims (`$lib/backClaims`), and reports only that the flow was left or finished.
  import { tick, untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import { api, type SyncPasswordCheck } from "$lib/api";
  import { registerBackClaim } from "$lib/backClaims";
  import { t, type Lang } from "$lib/i18n";
  import type { SyncController } from "$lib/syncController.ts";
  import {
    addFailureStep,
    normaliseGroup,
    pickCheckGroups,
    recoveryGroups,
    recoveryKeyLength,
    RECOVERY_KEY_CHARACTERS,
    relayUrl,
    syncFailureWord,
    turnOnFailureStep,
    type SyncWord,
  } from "$lib/sync.ts";

  type Flow = "turn-on" | "add";
  type Step = "server" | "password" | "unlock" | "working" | "recovery" | "check";

  let {
    lang,
    controller,
    flow,
    resume = false,
    recoveryKey,
    onExit,
    onFinish,
  }: {
    lang: Lang;
    controller: SyncController;
    /** The flow the steps belong to: Turn on, or Add this phone. */
    flow: Flow;
    /** The screen reopened with a recovery key still to confirm, so it starts on that key. */
    resume?: boolean;
    /** The recovery key the store holds until the person confirms it. */
    recoveryKey: string | null;
    /** The person leaves the flow: Back from the server step, or a turn-on whose keys did not reach the Keystore. */
    onExit: (notice?: SyncWord) => void;
    /** The account is on, and the status screen takes over. */
    onFinish: () => void;
  } = $props();

  /** The preference key for the address, kept so a person who leaves to copy the token need not retype it. */
  const RELAY_KEY = "openjot_sync_relay";

  function savedAddress(): string {
    try {
      return localStorage.getItem(RELAY_KEY) ?? "";
    } catch {
      return "";
    }
  }

  function rememberAddress(value: string): void {
    try {
      localStorage.setItem(RELAY_KEY, value);
    } catch {
      // A private window keeps nothing; the address is typed again next time.
    }
  }

  const PASSWORD_LENGTH = 12;
  const DWELL_MS = 300;

  let kind = $state<Flow>(untrack(() => flow));
  let step = $state<Step>(untrack(() => (resume ? "recovery" : "server")));
  let address = $state(untrack(savedAddress));
  let token = $state("");
  // The token's eye and the password's eye are separate: showing one never shows the other. Both start
  // shut, and every step change shuts them again (the effect below).
  let showToken = $state(false);
  let showPassword = $state(false);
  let password = $state("");
  let repeat = $state("");
  let generated = $state(false);
  /** The last answer of `sync_check_password`, and the password it was asked about. */
  let meter = $state<SyncPasswordCheck | null>(null);
  let meterFor = $state<string | null>(null);
  let unlockTab = $state<"password" | "recovery">("password");
  let recoveryTyped = $state("");
  let word = $state<SyncWord | null>(null);
  /** The raw code of the last failed call. The words it picks may hide it, so `hasAccountSync` reads this, not the code line. */
  let failCode = $state<string | null>(null);
  let lengthCount = $state(0);
  let copied = $state(false);
  let copiedPassphrase = $state(false);
  let checkGroups = $state<[number, number]>([0, 1]);
  let checkInputs = $state<[string, string]>(["", ""]);
  let checkWrong = $state(false);
  let checkRefs: (HTMLInputElement | undefined)[] = [];
  /** Changes when a Back claim runs, so the claim is registered again for the step it is on. */
  let claimTick = $state(0);
  /** The step's root. A new step moves focus to its element marked `data-sync-focus`. */
  let root: HTMLElement | undefined = undefined;

  const current = $derived(meter !== null && meterFor === password ? meter : null);
  const score = $derived(current?.score ?? 0);
  const lengthMet = $derived(current !== null && current.length >= PASSWORD_LENGTH);
  const strengthMet = $derived(current !== null && current.score === 4);
  const meetsRule = $derived(current?.ok === true);
  const mismatch = $derived(
    !generated &&
      repeat !== password &&
      Array.from(repeat).length >= Array.from(password).length,
  );
  const canTurnOn = $derived(meetsRule && password === repeat);
  const serverFilled = $derived(address.trim() !== "" && token.trim() !== "");
  const dots = $derived(kind === "turn-on" ? 3 : 2);
  const dotIndex = $derived(
    step === "server" ? 0 : step === "recovery" || step === "check" ? 2 : 1,
  );
  const wordText = $derived(
    word === null ? "" : t(lang, word.key).replace("{n}", String(lengthCount)),
  );
  /** The code line prints the raw code, and only when the words ask for it (`showCode`). */
  const codeLine = $derived(
    word !== null && word.showCode && failCode !== null
      ? t(lang, "syncErrCode").replace("{code}", failCode)
      : "",
  );
  const stepText = $derived(
    t(lang, "syncStepOf").replace("{n}", String(dotIndex + 1)).replace("{total}", String(dots)),
  );
  const keyGroups = $derived(recoveryKey === null ? [] : recoveryGroups(recoveryKey));
  const hasAccountSync = $derived(failCode === "account-has-sync");

  // A claim runs once and is removed, so each step registers its own again. The recovery key step
  // registers none: Back leaves the sub-page, and the key stays in the store until it is confirmed.
  $effect(() => {
    void claimTick;
    if (step === "recovery") return;
    const from = step;
    return registerBackClaim(() => {
      claimTick += 1;
      backFrom(from);
    });
  });

  // Every step opens with both eyes shut and with focus on its heading (the working step has none, so
  // its status section takes focus). The check step is the exception: `openCheck` focuses its first input.
  $effect(() => {
    void step;
    showToken = false;
    showPassword = false;
    if (step === "check") return;
    void tick().then(() => root?.querySelector<HTMLElement>("[data-sync-focus]")?.focus());
  });

  function backFrom(from: Step): void {
    if (from === "server") {
      onExit();
    } else if (from === "password" || from === "unlock") {
      word = null;
      failCode = null;
      step = "server";
    } else if (from === "check") {
      step = "recovery";
    }
    // `working` has nowhere to go back to: the claim only registers again.
  }

  // The sync password's meter. The check waits for 300 ms without a key, and a late answer for older
  // text is ignored, so the meter never shows a score for words the person has moved past.
  let checkSeq = 0;
  $effect(() => {
    const text = password;
    if (text === "") {
      meter = null;
      meterFor = null;
      return;
    }
    const timer = setTimeout(() => {
      const seq = ++checkSeq;
      api.syncCheckPassword(text).then(
        (reply) => {
          if (seq !== checkSeq) return;
          meter = reply;
          meterFor = text;
        },
        () => {
          // The blocking check failed: the meter stays empty, and Turn on stays off.
          if (seq !== checkSeq) return;
          meter = null;
          meterFor = text;
        },
      );
    }, DWELL_MS);
    return () => clearTimeout(timer);
  });

  /** Shows a step's words. `failed` is the raw code of a failed call: kept for `hasAccountSync`, printed only if the words ask. */
  function setWord(key: SyncWord | null, failed: string | null = null): void {
    word = key;
    failCode = key === null ? null : failed;
  }

  function nextFromServer(): void {
    const result = relayUrl(address);
    if (!result.ok) {
      setWord({ key: result.error, showCode: false });
      return;
    }
    rememberAddress(address.trim());
    setWord(null);
    step = kind === "add" ? "unlock" : "password";
  }

  async function makePassphrase(): Promise<void> {
    try {
      const words = await api.syncGeneratePassphrase();
      generated = true;
      password = words;
      repeat = words;
      copiedPassphrase = false;
      setWord(null);
    } catch {
      setWord({ key: "syncErrOther", showCode: false });
    }
  }

  function typeMine(): void {
    generated = false;
    password = "";
    repeat = "";
    copiedPassphrase = false;
  }

  async function copyPassphrase(): Promise<void> {
    try {
      await navigator.clipboard.writeText(password);
      copiedPassphrase = true;
    } catch {
      // The words stay on screen to copy by hand.
    }
  }

  async function turnOn(): Promise<void> {
    const url = relayUrl(address);
    if (!url.ok) {
      step = "server";
      setWord({ key: url.error, showCode: false });
      return;
    }
    step = "working";
    setWord(null);
    const result = await controller.turnOn({
      relayUrl: url.url,
      token: token.trim(),
      password,
    });
    if (result.ok) {
      password = "";
      repeat = "";
      generated = false;
      meter = null;
      meterFor = null;
      step = "recovery";
      return;
    }
    const place = turnOnFailureStep(result.code);
    if (place === "off") {
      onExit(syncFailureWord(result.code, "turn-on"));
      return;
    }
    setWord(syncFailureWord(result.code, "turn-on"), result.code);
    step = place === "server" ? "server" : "password";
  }

  /** The account already has Sync: the same phone joins it instead, keeping the address and the token. */
  function addInstead(): void {
    kind = "add";
    password = "";
    repeat = "";
    generated = false;
    meter = null;
    meterFor = null;
    unlockTab = "password";
    setWord(null);
    step = "unlock";
  }

  async function addPhone(): Promise<void> {
    const url = relayUrl(address);
    if (!url.ok) {
      step = "server";
      setWord({ key: url.error, showCode: false });
      return;
    }
    let secret: { password: string } | { recoveryKey: string };
    if (unlockTab === "password") {
      secret = { password };
    } else {
      const count = recoveryKeyLength(recoveryTyped);
      if (count !== RECOVERY_KEY_CHARACTERS) {
        lengthCount = count;
        setWord({ key: "syncRecoveryLength", showCode: false });
        return;
      }
      secret = { recoveryKey: recoveryTyped.trim() };
    }
    step = "working";
    setWord(null);
    const result = await controller.add({
      relayUrl: url.url,
      token: token.trim(),
      secret,
    });
    if (result.ok) {
      password = "";
      recoveryTyped = "";
      onFinish();
      return;
    }
    setWord(syncFailureWord(result.code, "add"), result.code);
    step = addFailureStep(result.code) === "server" ? "server" : "unlock";
  }

  async function copyKey(): Promise<void> {
    if (recoveryKey === null) return;
    try {
      await navigator.clipboard.writeText(recoveryKey);
      copied = true;
    } catch {
      // The key stays on screen to copy by hand.
    }
  }

  function openCheck(): void {
    checkGroups = pickCheckGroups(Math.random);
    checkInputs = ["", ""];
    checkWrong = false;
    setWord(null);
    step = "check";
    // The first group takes focus once its input is on screen.
    void tick().then(() => checkRefs[0]?.focus());
  }

  /** The check reads the two groups it asked for. A key that is not in the store checks nothing. */
  async function finishCheck(): Promise<void> {
    if (keyGroups.length === 0) return;
    const [first, second] = checkGroups;
    const rightFirst = normaliseGroup(checkInputs[0]) === normaliseGroup(keyGroups[first] ?? "");
    const rightSecond = normaliseGroup(checkInputs[1]) === normaliseGroup(keyGroups[second] ?? "");
    if (!rightFirst || !rightSecond) {
      checkWrong = true;
      return;
    }
    checkWrong = false;
    const result = await controller.confirmRecoveryKey();
    if (result.ok) {
      onFinish();
      return;
    }
    setWord(syncFailureWord(result.code, "confirm"), result.code);
  }

  function checkTyped(slot: 0 | 1, value: string): void {
    checkInputs[slot] = value;
    checkWrong = false;
    if (slot === 0 && normaliseGroup(value).length >= 4) checkRefs[1]?.focus();
  }

  function groupLabel(index: number): string {
    return t(lang, "syncCheckGroup").replace("{n}", String(index + 1));
  }
</script>

<div class="flex flex-col gap-5" data-sync-step={step} bind:this={root}>
  <div class="flex items-center justify-between gap-3">
    <p class="text-xs font-bold text-[var(--text-muted)]">
      {#each Array.from({ length: dots }, (_, index) => index) as index (index)}
        <span
          aria-hidden="true"
          class="inline-block size-2 rounded-full mr-1 {index <= dotIndex
            ? 'bg-[var(--brand)]'
            : 'bg-[var(--border-strong)]'}"
        ></span>
      {/each}
      <span class="sr-only">{stepText}</span>
    </p>
  </div>

  {#if step === "server"}
    <section class="flex flex-col gap-4" aria-labelledby="sync-server-title">
      <h3 id="sync-server-title" tabindex="-1" data-sync-focus class="text-base font-extrabold text-[var(--text-primary)] outline-none">
        {t(lang, "syncServerTitle")}
      </h3>
      <label class="flex flex-col gap-1.5">
        <span class="text-xs font-bold text-[var(--text-muted)]">{t(lang, "syncServerUrl")}</span>
        <input
          type="url"
          inputmode="url"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          placeholder="https://sync.example.com"
          data-sync-address
          value={address}
          oninput={(event) => (address = event.currentTarget.value)}
          class="min-h-11 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--brand)]"
        />
      </label>
      <label class="flex flex-col gap-1.5">
        <span class="text-xs font-bold text-[var(--text-muted)]">{t(lang, "syncServerToken")}</span>
        <span class="relative flex items-center">
          <input
            type={showToken ? "text" : "password"}
            autocapitalize="off"
            autocorrect="off"
            spellcheck="false"
            data-sync-token
            value={token}
            oninput={(event) => (token = event.currentTarget.value)}
            class="w-full min-h-11 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] pl-3 pr-11 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
          />
          <button
            type="button"
            aria-label={showToken ? t(lang, "syncHide") : t(lang, "syncShow")}
            onclick={() => (showToken = !showToken)}
            class="absolute right-1 grid size-11 place-items-center rounded-lg text-[var(--text-muted)]"
          >
            <Icon name={showToken ? "eye-off" : "eye"} class="size-4" />
          </button>
        </span>
      </label>
      {#if word !== null}
        <p role="alert" class="text-xs leading-snug text-rose-600 dark:text-rose-300">
          {wordText}{#if codeLine !== ""}<br />{codeLine}{/if}
        </p>
      {/if}
      <button
        type="button"
        disabled={!serverFilled}
        onclick={nextFromServer}
        class="min-h-12 rounded-2xl bg-[var(--brand)] text-[var(--brand-contrast)] text-sm font-bold shadow-sm disabled:opacity-50 active:bg-[var(--brand-deep)]"
      >
        {t(lang, "syncNext")}
      </button>
    </section>
  {:else if step === "password"}
    <section class="flex flex-col gap-4" aria-labelledby="sync-password-title">
      <div>
        <h3 id="sync-password-title" tabindex="-1" data-sync-focus class="text-base font-extrabold text-[var(--text-primary)] outline-none">
          {t(lang, "syncPasswordTitle")}
        </h3>
        <p class="text-xs text-[var(--text-muted)]">{t(lang, "syncPasswordHint")}</p>
      </div>

      {#if generated}
        <div class="rounded-2xl bg-[var(--bg-input)] border border-[var(--border-subtle)] p-3.5 font-mono text-sm leading-relaxed text-[var(--text-primary)] break-words">
          {password}
        </div>
        <p class="text-xs text-[var(--text-muted)]">{t(lang, "syncPassphraseNote")}</p>
        <div class="flex gap-2">
          <button
            type="button"
            onclick={copyPassphrase}
            class="flex-1 min-h-11 rounded-2xl border border-[var(--brand-border)] text-[var(--brand-text)] text-xs font-bold"
          >
            {copiedPassphrase ? t(lang, "syncCopied") : t(lang, "syncCopy")}
          </button>
          <button
            type="button"
            onclick={makePassphrase}
            class="flex-1 min-h-11 rounded-2xl border border-[var(--brand-border)] text-[var(--brand-text)] text-xs font-bold"
          >
            {t(lang, "syncAnother")}
          </button>
        </div>
      {:else}
        <label class="flex flex-col gap-1.5">
          <span class="sr-only">{t(lang, "syncPasswordTitle")}</span>
          <span class="relative flex items-center">
            <input
              type={showPassword ? "text" : "password"}
              autocomplete="new-password"
              autocapitalize="off"
              autocorrect="off"
              spellcheck="false"
              data-sync-password
              value={password}
              oninput={(event) => (password = event.currentTarget.value)}
              class="w-full min-h-11 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] pl-3 pr-11 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
            />
            <button
              type="button"
              aria-label={showPassword ? t(lang, "syncHide") : t(lang, "syncShow")}
              onclick={() => (showPassword = !showPassword)}
              class="absolute right-1 grid size-11 place-items-center rounded-lg text-[var(--text-muted)]"
            >
              <Icon name={showPassword ? "eye-off" : "eye"} class="size-4" />
            </button>
          </span>
        </label>
      {/if}

      <div class="flex flex-col gap-1.5" data-sync-score={score}>
        <div class="flex gap-1" aria-hidden="true">
          {#each [0, 1, 2, 3] as segment (segment)}
            <span
              class="h-1.5 flex-1 rounded-full {segment < score
                ? 'bg-[var(--brand)]'
                : 'bg-[var(--border-strong)]'}"
            ></span>
          {/each}
        </div>
        <p class="text-xs text-[var(--text-muted)]">
          <span class="{lengthMet ? 'text-[var(--brand-text)] font-bold' : ''}"
            >{lengthMet ? "✓" : "○"} {t(lang, "syncPasswordLength")}</span
          >
          <span class="ml-3 {strengthMet ? 'text-[var(--brand-text)] font-bold' : ''}"
            >{strengthMet ? "✓" : "○"} {t(lang, "syncPasswordStrength")}</span
          >
        </p>
      </div>

      {#if !generated}
        <label class="flex flex-col gap-1.5">
          <span class="text-xs font-bold text-[var(--text-muted)]">{t(lang, "syncPasswordRepeat")}</span>
          <input
            type={showPassword ? "text" : "password"}
            autocomplete="new-password"
            autocapitalize="off"
            autocorrect="off"
            spellcheck="false"
            data-sync-repeat
            value={repeat}
            oninput={(event) => (repeat = event.currentTarget.value)}
            class="min-h-11 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
          />
        </label>
        {#if mismatch}
          <p role="alert" class="text-xs text-rose-600 dark:text-rose-300">{t(lang, "syncPasswordMismatch")}</p>
        {/if}
        <button
          type="button"
          onclick={makePassphrase}
          class="min-h-11 rounded-2xl border border-[var(--brand-border)] text-[var(--brand-text)] text-xs font-bold"
        >
          {t(lang, "syncMakeOne")}
        </button>
      {/if}

      {#if word !== null}
        <p role="alert" class="text-xs leading-snug text-rose-600 dark:text-rose-300">
          {wordText}{#if codeLine !== ""}<br />{codeLine}{/if}
        </p>
      {/if}
      {#if hasAccountSync}
        <button
          type="button"
          onclick={addInstead}
          class="min-h-12 rounded-2xl border border-[var(--brand-border)] text-[var(--brand-text)] text-sm font-bold"
        >
          {t(lang, "syncAddPhone")}
        </button>
      {/if}
      <button
        type="button"
        disabled={!canTurnOn}
        onclick={turnOn}
        class="min-h-12 rounded-2xl bg-[var(--brand)] text-[var(--brand-contrast)] text-sm font-bold shadow-sm disabled:opacity-50 active:bg-[var(--brand-deep)]"
      >
        {t(lang, "syncTurnOn")}
      </button>
      {#if generated}
        <button type="button" onclick={typeMine} class="min-h-11 text-xs font-bold text-[var(--brand-text)] underline underline-offset-2">
          {t(lang, "syncTypeMyOwn")}
        </button>
      {/if}
    </section>
  {:else if step === "unlock"}
    <section class="flex flex-col gap-4" aria-labelledby="sync-unlock-title">
      <h3 id="sync-unlock-title" tabindex="-1" data-sync-focus class="text-base font-extrabold text-[var(--text-primary)] outline-none">
        {t(lang, "syncUnlockTitle")}
      </h3>
      <div class="grid grid-cols-2 gap-2" role="group" aria-label={t(lang, "syncUnlockTitle")}>
        <button
          type="button"
          aria-pressed={unlockTab === "password"}
          onclick={() => (unlockTab = "password")}
          class="min-h-11 rounded-2xl text-xs font-bold {unlockTab === 'password'
            ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] border border-[var(--brand-border)]'
            : 'border border-[var(--border-subtle)] text-[var(--text-muted)]'}"
        >
          {t(lang, "syncPasswordTitle")}
        </button>
        <button
          type="button"
          aria-pressed={unlockTab === "recovery"}
          onclick={() => (unlockTab = "recovery")}
          class="min-h-11 rounded-2xl text-xs font-bold {unlockTab === 'recovery'
            ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] border border-[var(--brand-border)]'
            : 'border border-[var(--border-subtle)] text-[var(--text-muted)]'}"
        >
          {t(lang, "syncRecoveryTitle")}
        </button>
      </div>
      {#if unlockTab === "password"}
        <label class="flex flex-col gap-1.5">
          <span class="sr-only">{t(lang, "syncPasswordTitle")}</span>
          <span class="relative flex items-center">
            <input
              type={showPassword ? "text" : "password"}
              autocomplete="current-password"
              autocapitalize="off"
              autocorrect="off"
              spellcheck="false"
              data-sync-password
              value={password}
              oninput={(event) => (password = event.currentTarget.value)}
              class="w-full min-h-11 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] pl-3 pr-11 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
            />
            <button
              type="button"
              aria-label={showPassword ? t(lang, "syncHide") : t(lang, "syncShow")}
              onclick={() => (showPassword = !showPassword)}
              class="absolute right-1 grid size-11 place-items-center rounded-lg text-[var(--text-muted)]"
            >
              <Icon name={showPassword ? "eye-off" : "eye"} class="size-4" />
            </button>
          </span>
        </label>
      {:else}
        <label class="flex flex-col gap-1.5">
          <span class="sr-only">{t(lang, "syncRecoveryTitle")}</span>
          <textarea
            rows="3"
            autocapitalize="characters"
            autocorrect="off"
            spellcheck="false"
            data-sync-recovery
            value={recoveryTyped}
            oninput={(event) => (recoveryTyped = event.currentTarget.value)}
            class="rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
          ></textarea>
        </label>
      {/if}
      <p class="text-xs text-[var(--text-muted)]">{t(lang, "syncAddNote")}</p>
      {#if word !== null}
        <p role="alert" class="text-xs leading-snug text-rose-600 dark:text-rose-300">
          {wordText}{#if codeLine !== ""}<br />{codeLine}{/if}
        </p>
      {/if}
      <button
        type="button"
        disabled={unlockTab === "password" ? password === "" : recoveryTyped.trim() === ""}
        onclick={addPhone}
        class="min-h-12 rounded-2xl bg-[var(--brand)] text-[var(--brand-contrast)] text-sm font-bold shadow-sm disabled:opacity-50 active:bg-[var(--brand-deep)]"
      >
        {t(lang, "syncAddPhone")}
      </button>
    </section>
  {:else if step === "working"}
    <section class="flex flex-col items-center gap-3 py-10 outline-none" role="status" tabindex="-1" data-sync-focus>
      <Icon name="loader" class="size-7 animate-spin text-[var(--brand)]" />
      <p class="text-sm text-[var(--text-secondary)]">{t(lang, "syncWorking")}</p>
    </section>
  {:else if step === "recovery"}
    <section class="flex flex-col gap-4" aria-labelledby="sync-recovery-title">
      <div>
        <h3 id="sync-recovery-title" tabindex="-1" data-sync-focus class="text-base font-extrabold text-[var(--text-primary)] outline-none">
          {t(lang, "syncRecoveryTitle")}
        </h3>
        <p class="text-xs text-[var(--text-muted)]">{t(lang, "syncRecoveryNote")}</p>
      </div>
      {#if recoveryKey !== null}
        <ol
          class="grid grid-cols-3 gap-x-3 gap-y-2.5 rounded-2xl bg-[var(--bg-input)] border border-[var(--border-subtle)] p-3.5 font-mono text-sm text-[var(--text-primary)]"
        >
          {#each keyGroups as group, index (index)}
            <li class="flex items-baseline gap-1.5">
              <span class="text-[10px] font-bold text-[var(--text-muted)] tabular-nums">{index + 1}</span>
              <span>{group}</span>
            </li>
          {/each}
        </ol>
      {/if}
      <div class="flex items-center justify-between gap-3">
        <button
          type="button"
          onclick={copyKey}
          class="min-h-11 rounded-2xl border border-[var(--brand-border)] px-4 text-xs font-bold text-[var(--brand-text)]"
        >
          {copied ? t(lang, "syncCopied") : t(lang, "syncCopy")}
        </button>
      </div>
      <p class="text-xs text-[var(--text-muted)]">{t(lang, "syncRecoveryReplaces")}</p>
      <button
        type="button"
        disabled={recoveryKey === null}
        onclick={openCheck}
        class="min-h-12 rounded-2xl bg-[var(--brand)] text-[var(--brand-contrast)] text-sm font-bold shadow-sm disabled:opacity-50 active:bg-[var(--brand-deep)]"
      >
        {t(lang, "syncRecoverySaved")}
      </button>
    </section>
  {:else}
    <section class="flex flex-col gap-4" aria-labelledby="sync-check-title">
      <h3 id="sync-check-title" class="text-base font-extrabold text-[var(--text-primary)]">
        {t(lang, "syncCheckTitle")}
      </h3>
      <div class="grid grid-cols-2 gap-3">
        {#each checkGroups as index, slot (slot)}
          <label class="flex flex-col gap-1.5">
            <span class="text-xs font-bold text-[var(--text-muted)]">{groupLabel(index)}</span>
            <input
              bind:this={checkRefs[slot]}
              type="text"
              maxlength="4"
              autocapitalize="characters"
              autocomplete="off"
              autocorrect="off"
              spellcheck="false"
              data-sync-check={slot}
              value={checkInputs[slot]}
              oninput={(event) => checkTyped(slot as 0 | 1, event.currentTarget.value)}
              class="min-h-11 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] px-3 py-2 text-center font-mono text-base uppercase tracking-widest text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
            />
          </label>
        {/each}
      </div>
      {#if checkWrong}
        <p role="alert" class="text-xs text-rose-600 dark:text-rose-300">{t(lang, "syncCheckWrong")}</p>
      {/if}
      {#if word !== null}
        <p role="alert" class="text-xs leading-snug text-rose-600 dark:text-rose-300">
          {wordText}{#if codeLine !== ""}<br />{codeLine}{/if}
        </p>
      {/if}
      <button
        type="button"
        disabled={checkInputs[0] === "" || checkInputs[1] === ""}
        onclick={finishCheck}
        class="min-h-12 rounded-2xl bg-[var(--brand)] text-[var(--brand-contrast)] text-sm font-bold shadow-sm disabled:opacity-50 active:bg-[var(--brand-deep)]"
      >
        {t(lang, "syncFinish")}
      </button>
      <button
        type="button"
        onclick={() => (step = "recovery")}
        class="min-h-11 text-xs font-bold text-[var(--brand-text)] underline underline-offset-2"
      >
        {t(lang, "syncCheckShowAgain")}
      </button>
    </section>
  {/if}
</div>
