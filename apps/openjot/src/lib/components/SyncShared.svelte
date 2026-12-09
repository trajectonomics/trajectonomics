<script lang="ts">
  // The summary spaces other people share with this account: read-only, newest month first. The plan
  // and the months are the figures the owner's phone sent, so they are shown as text, never recomputed.
  import type { SyncSharedSpace } from "$lib/api";
  import { countLabel } from "$lib/countLabel";
  import { t, type Lang } from "$lib/i18n";
  import { memberLabel, roleKey } from "$lib/syncSharing.ts";

  let { lang, views }: { lang: Lang; views: readonly SyncSharedSpace[] } = $props();
</script>

<div class="flex flex-col gap-3">
  <h4 class="text-sm font-extrabold text-[var(--text-primary)]">{t(lang, "shareSharedTitle")}</h4>
  {#each views as view (view.spaceId)}
    <article class="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
      <header class="space-y-0.5">
        <p class="text-sm font-bold text-[var(--text-primary)]">{view.name}</p>
        <p class="text-xs text-[var(--text-muted)]">
          {t(lang, "shareFrom").replace("{name}", memberLabel(view.owner.name, view.owner.accountId))}
          · {t(lang, roleKey(view.role))}
        </p>
      </header>
      {#if view.plan !== null}
        <div class="space-y-0.5 text-xs text-[var(--text-secondary)]">
          <p class="tabular-nums">
            {t(lang, "sharePlanLine")
              .replace("{amount}", view.plan.netWorth)
              .replace("{currency}", view.plan.currency)
              .replace("{date}", view.plan.asOf)}
          </p>
          {#if view.plan.stopWork !== null}
            <p>{t(lang, "shareStopWork").replace("{when}", view.plan.stopWork)}</p>
          {/if}
          {#if view.plan.safetyNetMonths !== null}
            <p>{t(lang, "shareSafetyNet").replace("{months}", view.plan.safetyNetMonths)}</p>
          {/if}
        </div>
      {/if}
      {#each view.months as month (month.month)}
        <div class="space-y-1">
          <p class="text-xs font-bold text-[var(--text-primary)]">{month.month}</p>
          <p class="text-xs tabular-nums text-[var(--text-secondary)]">
            {t(lang, "shareMonthTotals")
              .replace("{income}", month.income)
              .replace("{spending}", month.spending)
              .replace("{currency}", month.currency)}
          </p>
          <ul class="space-y-0.5">
            {#each month.categories as category}
              <li class="flex items-baseline justify-between gap-3 text-xs text-[var(--text-secondary)]">
                <span>{category.name}</span>
                <span class="tabular-nums">{category.amount}</span>
              </li>
            {/each}
          </ul>
        </div>
      {/each}
      {#if view.invalid > 0}
        <p class="text-xs text-amber-700 dark:text-amber-300">
          {countLabel(view.invalid, lang, "shareInvalidOne", "shareInvalid")}
        </p>
      {/if}
    </article>
  {/each}
</div>
