<script lang="ts">
  // The one announcement area on Home, under the quick actions: the slip cards handed in as
  // `lead`, then the ids it is given, one full-width slide at a time. It reports taps. Storage
  // stays in the page.
  import type { Snippet } from "svelte";
  import type { IconName } from "@trajectonomics/brand/current/icons.mjs";
  import Icon from "$lib/components/Icon.svelte";
  import type { AnnouncementId, InviteId } from "$lib/announcements";
  import type { AppUpdateState } from "$lib/appUpdate";
  import { slideIndexAt } from "$lib/announcementCarousel";
  import { t, type I18nKey } from "$lib/i18n";

  let {
    ids,
    lang,
    appUpdate = { state: "none" },
    whatsNewTitle = "",
    whatsNewBody = "",
    lead,
    leadCount = 0,
    onAction,
    onDismiss,
  }: {
    ids: readonly AnnouncementId[];
    lang: "en" | "th";
    /** The Google Play update the "update" card shows, read by the page. */
    appUpdate?: AppUpdateState;
    whatsNewTitle?: string;
    whatsNewBody?: string;
    /** Slides drawn before the announcement cards, each already wrapped by the page. */
    lead?: Snippet;
    /** How many of the lead slides draw a card right now: the dots count them too. */
    leadCount?: number;
    onAction: (id: AnnouncementId) => void;
    onDismiss: (id: AnnouncementId) => void;
  } = $props();

  const INVITES: Record<InviteId, { icon: IconName; title: I18nKey; body: I18nKey; action: I18nKey }> = {
    wallet: {
      icon: "wallet",
      title: "inviteWalletTitle",
      body: "inviteWalletBody",
      action: "inviteWalletAction",
    },
    debts: {
      icon: "hand-coins",
      title: "inviteDebtsTitle",
      body: "inviteDebtsBody",
      action: "inviteDebtsAction",
    },
    widget: {
      icon: "smartphone",
      title: "inviteWidgetTitle",
      body: "inviteWidgetBody",
      action: "inviteWidgetAction",
    },
    reminder: {
      icon: "bell",
      title: "inviteReminderTitle",
      body: "inviteReminderBody",
      action: "inviteReminderAction",
    },
  };

  let activeIndex = $state(0);
  const total = $derived(leadCount + ids.length);

  function view(id: AnnouncementId): {
    icon: IconName;
    title: string;
    body: string | null;
    action: string | null;
    dismiss: string;
  } {
    if (id === "update") {
      if (appUpdate.state === "downloaded") {
        return {
          icon: "sparkles",
          title: t(lang, "updateReadyTitle"),
          body: t(lang, "updateReadyBody"),
          action: t(lang, "updateReadyAction"),
          dismiss: t(lang, "hideThis"),
        };
      }
      if (appUpdate.state === "downloading") {
        const percent = appUpdate.progress === null ? null : Math.round(appUpdate.progress * 100);
        const line = t(lang, "updateDownloadingBody");
        return {
          icon: "sparkles",
          title: t(lang, "updateDownloadingTitle"),
          body: percent === null ? line : `${line} · ${percent}%`,
          action: null,
          dismiss: t(lang, "hideThis"),
        };
      }
      return {
        icon: "sparkles",
        title: t(lang, "updateAvailableTitle"),
        body: t(lang, "updateAvailableBody"),
        action: t(lang, "updateAvailableAction"),
        dismiss: t(lang, "feedbackNotNow"),
      };
    }
    if (id === "whats-new") {
      return {
        icon: "gift",
        title: whatsNewTitle,
        body: whatsNewBody,
        action: t(lang, "whatsNewSeeAll"),
        dismiss: t(lang, "whatsNewHideBanner"),
      };
    }
    if (id === "feedback") {
      return {
        icon: "mail",
        title: t(lang, "feedbackCardTitle"),
        body: null,
        action: t(lang, "sendFeedback"),
        dismiss: t(lang, "feedbackNotNow"),
      };
    }
    const invite = INVITES[id];
    return {
      icon: invite.icon,
      title: t(lang, invite.title),
      body: t(lang, invite.body),
      action: t(lang, invite.action),
      dismiss: t(lang, "hideThis"),
    };
  }

  function onTrackScroll(event: Event) {
    const el = event.currentTarget;
    if (!(el instanceof HTMLElement)) return;
    const style = getComputedStyle(el);
    // Every slide is the track's content width, so the track measures one without
    // picking a slide: the first lead slide may be hidden while the other still shows.
    const slideWidth =
      el.clientWidth -
      (Number.parseFloat(style.paddingLeft) || 0) -
      (Number.parseFloat(style.paddingRight) || 0);
    const gap = Number.parseFloat(style.columnGap) || 0;
    activeIndex = slideIndexAt(el.scrollLeft, slideWidth, gap, total);
  }
</script>

<!-- The section stays mounted, and only hides, while `lead` decides what to draw: the slip
     cards inside it fetch their own prompt, so unmounting them would keep the total at 0. -->
<section
  data-home-announcements
  class="mt-4"
  aria-label={t(lang, "announcements")}
  hidden={total === 0}
>
  <div
    data-announcement-track
    class="announcement-track flex items-stretch gap-6 overflow-x-auto snap-x snap-mandatory px-4 scroll-px-4"
    onscroll={onTrackScroll}
  >
    {@render lead?.()}
    {#each ids as id (id)}
      {@const card = view(id)}
      <!-- The action sits under the words, so a title and its line get the card's width. -->
      <div
        data-announcement={id}
        id={id === "whats-new" ? "whats-new-banner" : undefined}
        class="flex w-full shrink-0 snap-start snap-always items-start gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] py-2.5 pl-3 pr-1 shadow-xs"
      >
        <span
          class="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]"
        >
          <Icon name={card.icon} class="size-4" />
        </span>
        <div class="min-w-0 flex-1">
          <p class="line-clamp-2 text-xs font-bold leading-snug text-[var(--text-primary)]">{card.title}</p>
          {#if card.body}
            <p class="line-clamp-2 text-xs leading-snug text-[var(--text-muted)]">
              {card.body}
            </p>
          {/if}
          {#if card.action}
            <button
              type="button"
              data-announcement-action={id}
              onclick={() => onAction(id)}
              class="mt-2 rounded-full border border-[var(--brand)] px-3 py-1.5 text-xs font-extrabold text-[var(--brand-text)] active:bg-[var(--brand-soft)]"
            >
              {card.action}
            </button>
          {/if}
        </div>
        <button
          type="button"
          onclick={() => onDismiss(id)}
          aria-label={card.dismiss}
          class="flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] active:opacity-75"
        >
          <Icon name="x" class="size-4" />
        </button>
      </div>
    {/each}
  </div>
  {#if total > 1}
    <div class="mt-2 flex justify-center gap-1.5" aria-hidden="true">
      {#each Array.from({ length: total }, (_, index) => index) as index (index)}
        <span
          class="size-1.5 rounded-full {index === Math.min(activeIndex, total - 1)
            ? 'bg-[var(--brand)]'
            : 'bg-[var(--border-subtle)]'}"
        ></span>
      {/each}
    </div>
  {/if}
</section>

<style>
  .announcement-track {
    scrollbar-width: none;
  }
  .announcement-track::-webkit-scrollbar {
    display: none;
  }
</style>
