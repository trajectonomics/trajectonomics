<script lang="ts">
  // The Account sub-page: the name the app greets the person by, and the optional
  // Trajectonomics account (see PlatformAuth.kt and $lib/platformAccount). Signing in adds a
  // name and a photo to show; nothing in the ledger changes and no record leaves the phone.
  import { untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import { countLabel } from "$lib/countLabel";
  import { t } from "$lib/i18n";
  import { greetingName, otherPhones, type PlatformState } from "$lib/platformAccount";

  let {
    lang,
    displayName = "",
    platform = { status: "signed-out" },
    available = false,
    onChangeDisplayName,
    onSignIn,
    onSignOut,
    onOpenPage,
    syncOn = false,
    onOpenSync,
  }: {
    lang: "en" | "th";
    /** The name saved on this phone; "" until the person sets one. */
    displayName?: string;
    platform?: PlatformState;
    /** True in the Android app and the Demo; false in the browser preview. */
    available?: boolean;
    onChangeDisplayName: (next: string) => void;
    onSignIn: () => void;
    onSignOut: () => void;
    onOpenPage: (path: string) => void;
    /** Sync is on here: the banner says so. */
    syncOn?: boolean;
    /** Opens the in-app Sync sub-page. Absent where Sync is not offered, so the banner has no button. */
    onOpenSync?: () => void;
  } = $props();

  let draft = $state(untrack(() => displayName));
  let photoFailed = $state(false);

  // A new photo deserves a fresh try, even if the last one did not load.
  $effect(() => {
    void platform.picture;
    photoFailed = false;
  });

  const greeting = $derived(greetingName(displayName, platform.name ?? null));
  // The picture and the letter that stands in for it belong to the account, so the account's
  // name picks the letter; the greeting only covers an account without a name.
  const initial = $derived(Array.from(platform.name || greeting)[0] ?? "");
  const accountPage = $derived(lang === "th" ? "/th/account/" : "/account/");
  // The "other phones" banner's count, or null when there is nothing to say.
  const phones = $derived(otherPhones(platform));
  const namePlaceholder = $derived(
    displayName ? t(lang, "onbNamePlaceholder") : platform.name || t(lang, "onbNamePlaceholder"),
  );

  function saveName() {
    onChangeDisplayName(draft);
  }
</script>

<!-- The name: the greeting above, the intro's done step and the Account row use it. -->
<div class="space-y-4">
<section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-2 shadow-xs">
  <label for="account-name" class="text-sm font-bold text-[var(--text-primary)]">
    {t(lang, "yourName")}
  </label>
  <div class="flex gap-2">
    <input
      id="account-name"
      bind:value={draft}
      type="text"
      maxlength="30"
      autocomplete="given-name"
      enterkeyhint="done"
      placeholder={namePlaceholder}
      onkeydown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          saveName();
        }
      }}
      class="flex-1 min-w-0 min-h-11 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--brand)]"
    />
    <button
      type="button"
      onclick={saveName}
      class="min-h-11 px-3.5 py-2 rounded-xl bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-strong)] text-xs font-bold shrink-0 active:opacity-75"
    >
      {t(lang, "save")}
    </button>
  </div>
  <p class="{lang === 'th' ? 'text-[13px]' : 'text-xs'} leading-snug text-[var(--text-muted)]">{t(lang, "accountNameHelper")}</p>
</section>

{#if available}
  {#if platform.status === "signed-out"}
    <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-3 shadow-xs">
      <p class="text-xs text-[var(--text-muted)]">{t(lang, "accountOptional")}</p>
      <button
        type="button"
        onclick={onSignIn}
        class="w-full rounded-full bg-[var(--brand)] py-3 text-sm font-bold text-[var(--brand-contrast)] shadow-sm active:bg-[var(--brand-deep)]"
      >
        {t(lang, "accountSignIn")}
      </button>
      {#if platform.error === "network"}
        <p class="{lang === 'th' ? 'text-[13px]' : 'text-xs'} leading-snug text-[var(--text-muted)]">{t(lang, "accountErrorNetwork")}</p>
      {:else if platform.error === "state" || platform.error === "server"}
        <p class="{lang === 'th' ? 'text-[13px]' : 'text-xs'} leading-snug text-[var(--text-muted)]">{t(lang, "accountErrorServer")}</p>
      {:else if platform.error === "expired"}
        <p class="{lang === 'th' ? 'text-[13px]' : 'text-xs'} leading-snug text-[var(--text-muted)]">{t(lang, "accountErrorExpired")}</p>
      {:else if platform.error === "cancelled"}
        <p class="{lang === 'th' ? 'text-[13px]' : 'text-xs'} leading-snug text-[var(--text-muted)]">{t(lang, "accountSignInNotFinished")}</p>
      {/if}
    </section>
  {:else if platform.status === "signing-in"}
    {#if platform.phase === "exchanging"}
      <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 shadow-xs">
        <div class="flex items-center gap-2.5">
          <Icon name="loader" class="size-5 shrink-0 animate-spin text-[var(--brand)]" />
          <p class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "accountFinishing")}</p>
        </div>
      </section>
    {:else}
      <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-3 shadow-xs">
        <p class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "accountSigningIn")}</p>
        <p class="text-xs text-[var(--text-muted)]">{t(lang, "accountNotBack")}</p>
        <button
          type="button"
          onclick={onSignIn}
          class="w-full rounded-full bg-[var(--brand)] py-3 text-sm font-bold text-[var(--brand-contrast)] shadow-sm active:bg-[var(--brand-deep)]"
        >
          {t(lang, "accountTryAgain")}
        </button>
        <button
          type="button"
          onclick={onSignOut}
          class="min-h-11 px-2 text-xs font-bold text-[var(--text-muted)] underline underline-offset-2 active:opacity-75"
        >
          {t(lang, "cancel")}
        </button>
      </section>
    {/if}
  {:else if platform.status === "signed-in"}
    <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden shadow-xs">
      <div class="flex items-center gap-3 p-4">
        {#if platform.picture && !photoFailed}
          <img
            src={platform.picture}
            alt=""
            class="size-14 shrink-0 rounded-full object-cover"
            onerror={() => (photoFailed = true)}
          />
        {:else}
          <span class="size-14 shrink-0 rounded-full bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center text-xl font-extrabold">
            {#if initial}{initial}{:else}<Icon name="user" class="size-6" />{/if}
          </span>
        {/if}
        <div class="min-w-0">
          <div class="text-base font-extrabold text-[var(--text-primary)] [overflow-wrap:anywhere]">
            {platform.name || t(lang, "account")}
          </div>
          <div class="text-xs text-[var(--text-muted)]">{t(lang, "accountSignedInTo")}</div>
        </div>
      </div>
      {#if phones !== null}
        <div class="flex items-start gap-2.5 mx-4 mb-4 rounded-2xl bg-[var(--brand-soft)] p-3">
          <Icon name="smartphone" class="size-4 shrink-0 mt-0.5 text-[var(--brand)]" />
          <div class="min-w-0 flex-1">
            <p class="text-xs leading-relaxed text-[var(--text-primary)]">
              {syncOn
                ? countLabel(phones, lang, "accountOtherPhonesSyncOne", "accountOtherPhonesSync")
                : countLabel(phones, lang, "accountOtherPhonesOne", "accountOtherPhones")}
            </p>
            {#if onOpenSync}
              <button
                type="button"
                onclick={onOpenSync}
                class="inline-flex min-h-11 items-center -ml-2 px-2 text-xs font-bold text-[var(--brand-text)] underline underline-offset-2 active:opacity-75"
              >
                {t(lang, syncOn ? "accountOpenSync" : "accountSetUpSync")}
              </button>
            {/if}
          </div>
        </div>
      {/if}
      <div class="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
        <button
          type="button"
          onclick={() => onOpenPage(accountPage)}
          class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
        >
          <span class="flex items-center gap-3 min-w-0">
            <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
              <Icon name="database" class="size-4" />
            </span>
            <span class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "accountYourData")}</span>
          </span>
          <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
        </button>
        <button
          type="button"
          onclick={onSignOut}
          class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
        >
          <span class="flex items-center gap-3 min-w-0">
            <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
              <Icon name="arrow-left-right" class="size-4" />
            </span>
            <span class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "accountSignOut")}</span>
          </span>
        </button>
        <button
          type="button"
          onclick={() => onOpenPage(accountPage)}
          class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:opacity-75"
        >
          <span class="flex items-center gap-3 min-w-0">
            <span class="size-9 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
              <Icon name="trash" class="size-4" />
            </span>
            <span class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "accountDelete")}</span>
          </span>
          <Icon name="chevron-right" class="size-4 text-[var(--text-muted)] shrink-0" />
        </button>
      </div>
    </section>
  {:else}
    <section class="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-4 space-y-3 shadow-xs">
      <p class="text-sm font-bold text-[var(--text-primary)]">{t(lang, "accountExpired")}</p>
      <button
        type="button"
        onclick={onSignIn}
        class="w-full rounded-full bg-[var(--brand)] py-3 text-sm font-bold text-[var(--brand-contrast)] shadow-sm active:bg-[var(--brand-deep)]"
      >
        {t(lang, "accountSignIn")}
      </button>
      {#if platform.error === "network"}
        <p class="{lang === 'th' ? 'text-[13px]' : 'text-xs'} leading-snug text-[var(--text-muted)]">{t(lang, "accountErrorNetwork")}</p>
      {:else if platform.error === "state" || platform.error === "server"}
        <p class="{lang === 'th' ? 'text-[13px]' : 'text-xs'} leading-snug text-[var(--text-muted)]">{t(lang, "accountErrorServer")}</p>
      {/if}
    </section>
  {/if}
{/if}
</div>
