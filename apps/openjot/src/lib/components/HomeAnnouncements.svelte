<script lang="ts">
  // The Home carousel under the quick actions. It draws the ids it is given and
  // reports taps. Storage stays in the page.
  import type { IconName } from "@trajectonomics/brand/current/icons.mjs";
  import Icon from "$lib/components/Icon.svelte";
  import type { AnnouncementId, InviteId } from "$lib/announcements";
  import { t, type I18nKey } from "$lib/i18n";

  let {
    ids,
    lang,
    whatsNewTitle = "",
    whatsNewBody = "",
    onAction,
    onDismiss,
  }: {
    ids: readonly AnnouncementId[];
    lang: "en" | "th";
    whatsNewTitle?: string;
    whatsNewBody?: string;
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

  function view(id: AnnouncementId): {
    icon: IconName;
    title: string;
    body: string | null;
    clamp: "one" | "two";
    action: string;
    dismiss: string;
  } {
    if (id === "whats-new") {
      return {
        icon: "gift",
        title: whatsNewTitle,
        body: whatsNewBody,
        clamp: "two",
        action: t(lang, "whatsNewSeeAll"),
        dismiss: t(lang, "whatsNewHideBanner"),
      };
    }
    if (id === "feedback") {
      return {
        icon: "mail",
        title: t(lang, "feedbackCardTitle"),
        body: null,
        clamp: "one",
        action: t(lang, "sendFeedback"),
        dismiss: t(lang, "feedbackNotNow"),
      };
    }
    const invite = INVITES[id];
    return {
      icon: invite.icon,
      title: t(lang, invite.title),
      body: t(lang, invite.body),
      clamp: "one",
      action: t(lang, invite.action),
      dismiss: t(lang, "hideThis"),
    };
  }

  function onTrackScroll(event: Event) {
    const el = event.currentTarget;
    if (!(el instanceof HTMLElement)) return;
    const card = el.querySelector("[data-announcement]");
    if (!(card instanceof HTMLElement) || card.offsetWidth <= 0) return;
    const gap = Number.parseFloat(getComputedStyle(el).columnGap) || 0;
    const index = Math.round(el.scrollLeft / (card.offsetWidth + gap));
    const last = Math.max(ids.length - 1, 0);
    activeIndex = Math.min(Math.max(index, 0), last);
  }
</script>

{#if ids.length > 0}
  <section data-home-announcements class="mt-4" aria-label={t(lang, "announcements")}>
    <div
      data-announcement-track
      class="announcement-track flex items-stretch gap-2 overflow-x-auto snap-x snap-mandatory px-4 scroll-px-4 touch-pan-x"
      onscroll={onTrackScroll}
    >
      {#each ids as id (id)}
        {@const card = view(id)}
        <div
          data-announcement={id}
          id={id === "whats-new" ? "whats-new-banner" : undefined}
          class="flex snap-start shrink-0 items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] py-2 pl-3 pr-1 shadow-xs {ids.length > 1
            ? 'w-[88%]'
            : 'w-full'}"
        >
          <span
            class="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]"
          >
            <Icon name={card.icon} class="size-4" />
          </span>
          <div class="min-w-0 flex-1">
            <p class="truncate text-xs font-bold leading-snug text-[var(--text-primary)]">{card.title}</p>
            {#if card.body}
              <p
                class="{card.clamp === 'two'
                  ? 'line-clamp-2'
                  : 'truncate'} text-xs leading-snug text-[var(--text-muted)]"
              >
                {card.body}
              </p>
            {/if}
          </div>
          <button
            type="button"
            data-announcement-action={id}
            onclick={() => onAction(id)}
            class="shrink-0 rounded-full border border-[var(--brand)] px-3 py-1.5 text-xs font-extrabold text-[var(--brand-text)] active:bg-[var(--brand-soft)]"
          >
            {card.action}
          </button>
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
    {#if ids.length > 1}
      <div class="mt-2 flex justify-center gap-1.5" aria-hidden="true">
        {#each ids as id, index (id)}
          <span
            class="size-1.5 rounded-full {index === activeIndex
              ? 'bg-[var(--brand)]'
              : 'bg-[var(--border-subtle)]'}"
          ></span>
        {/each}
      </div>
    {/if}
  </section>
{/if}

<style>
  .announcement-track {
    scrollbar-width: none;
  }
  .announcement-track::-webkit-scrollbar {
    display: none;
  }
</style>
