<script lang="ts">
  // One Person's name, phone, note and photo (ADR 0015). Saving with an id replaces all
  // three, so the sheet always sends its current values; a removed Person is archived
  // only once neither direction has an open debt.
  import { untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import PersonAvatar from "./PersonAvatar.svelte";
  import ThumbSheet from "./ThumbSheet.svelte";
  import { api } from "$lib/api";
  import { canPickContact, pickContact } from "$lib/contacts";
  import { messageFor } from "$lib/debtErrors";
  import { t } from "$lib/i18n";
  import { canPickPhoto, pickPhoto } from "$lib/photos";
  import type { PersonItem } from "$lib/types";

  let {
    lang,
    person,
    openSatang,
    youOweSatang,
    close,
    onClose,
    onSaved,
    onRemoved,
  }: {
    lang: "en" | "th";
    person: PersonItem;
    /** What they still owe the person, over lent and reimbursement debts. */
    openSatang: number;
    /** What the person still owes them, over borrowed debts. */
    youOweSatang: number;
    close?: { current: (() => void) | null };
    onClose: () => void;
    onSaved: (person: PersonItem) => void | Promise<void>;
    onRemoved: () => void | Promise<void>;
  } = $props();

  let name = $state(untrack(() => person.name));
  let phone = $state(untrack(() => person.phone ?? ""));
  let note = $state(untrack(() => person.note ?? ""));
  let photoPath = $state<string | null>(untrack(() => person.photoPath));
  let contactKey = $state<string | null>(untrack(() => person.contactKey));
  let error = $state<string | null>(null);
  let busy = $state(false);
  let picking = $state(false);

  const archivedBlocked = $derived(openSatang > 0 || youOweSatang > 0);

  async function choosePhoto() {
    if (picking || busy) return;
    picking = true;
    try {
      const path = await pickPhoto("person");
      if (path !== null) photoPath = path;
    } finally {
      picking = false;
    }
  }

  async function fromContacts() {
    if (picking || busy) return;
    picking = true;
    error = null;
    try {
      const picked = await pickContact();
      if (picked === null) return;
      if (name.trim() === "") name = picked.name;
      if (phone.trim() === "" && picked.phone !== null) phone = picked.phone;
      // Like the phone, the contact's photo only fills an empty one: a chosen photo stays.
      if (picked.photoPath !== null && photoPath === null) photoPath = picked.photoPath;
      contactKey = picked.lookupKey;
    } finally {
      picking = false;
    }
  }

  async function save() {
    if (busy || picking) return;
    const trimmed = name.trim();
    if (trimmed === "") {
      error = t(lang, "invalidName");
      return;
    }
    busy = true;
    error = null;
    try {
      const saved = await api.savePerson({
        id: person.id,
        name: trimmed,
        contactKey,
        phone: phone.trim() === "" ? null : phone.trim(),
        note: note.trim() === "" ? null : note.trim(),
        photoPath,
      });
      await onSaved(saved);
      onClose();
    } catch (caught) {
      error = messageFor(caught, lang, trimmed);
    } finally {
      busy = false;
    }
  }

  async function remove() {
    if (busy || picking || archivedBlocked) return;
    busy = true;
    error = null;
    try {
      await api.archivePerson(person.id);
      await onRemoved();
      onClose();
    } catch (caught) {
      error = messageFor(caught, lang, person.name);
    } finally {
      busy = false;
    }
  }
</script>

<ThumbSheet
  title={t(lang, "editPerson")}
  labelId="person-edit-title"
  closeLabel={t(lang, "close")}
  {close}
  {onClose}
>
  <div class="space-y-3" data-person-edit-sheet>
    <div class="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-sub)] p-3">
      <PersonAvatar name={name || person.name} id={person.id} {photoPath} size={64} />
      <div class="flex min-w-0 flex-1 flex-wrap gap-1.5">
        {#if canPickPhoto()}
          <button
            type="button"
            data-person-edit-choose
            onclick={choosePhoto}
            disabled={busy || picking}
            class="flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--brand-border)] px-3 text-xs font-extrabold text-[var(--brand-text)] active:bg-[var(--brand-soft)] disabled:opacity-40"
          >
            <Icon name="image-plus" class="size-4" />
            {t(lang, "choosePhoto")}
          </button>
        {/if}
        {#if canPickContact()}
          <button
            type="button"
            data-person-edit-contacts
            onclick={fromContacts}
            disabled={busy || picking}
            class="flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--brand-border)] px-3 text-xs font-extrabold text-[var(--brand-text)] active:bg-[var(--brand-soft)] disabled:opacity-40"
          >
            <Icon name="users" class="size-4" />
            {t(lang, "fromContacts")}
          </button>
        {/if}
        {#if photoPath !== null}
          <button
            type="button"
            data-person-edit-remove-photo
            onclick={() => (photoPath = null)}
            disabled={busy || picking}
            class="flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-extrabold text-rose-500 active:bg-rose-500/10 disabled:opacity-40"
          >
            <Icon name="trash" class="size-4" />
            {t(lang, "removePhoto")}
          </button>
        {/if}
      </div>
    </div>

    <label class="block">
      <span class="text-[11px] font-bold text-[var(--text-muted)]">{t(lang, "personName")}</span>
      <input
        data-person-edit-name
        type="text"
        bind:value={name}
        maxlength="60"
        class="mt-1 min-h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-sm font-semibold text-[var(--text-primary)] outline-none"
      />
    </label>

    <label class="block">
      <span class="text-[11px] font-bold text-[var(--text-muted)]">{t(lang, "phone")}</span>
      <input
        data-person-edit-phone
        type="tel"
        inputmode="tel"
        bind:value={phone}
        maxlength="32"
        class="mt-1 min-h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-sm font-semibold text-[var(--text-primary)] outline-none"
      />
    </label>

    <label class="block">
      <span class="flex items-center justify-between gap-2 text-[11px] font-bold text-[var(--text-muted)]">
        <span>{t(lang, "note")}</span>
        <span data-person-edit-note-count>{note.length}/500</span>
      </span>
      <textarea
        data-person-edit-note
        bind:value={note}
        maxlength="500"
        rows="3"
        class="mt-1 w-full resize-none rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none"
      ></textarea>
    </label>

    {#if error !== null}
      <p class="px-1 text-xs font-semibold text-rose-500" role="alert" data-person-edit-error>{error}</p>
    {/if}

    <button
      type="button"
      data-person-edit-save
      onclick={save}
      disabled={busy || picking}
      class="min-h-11 w-full rounded-full bg-[var(--brand)] px-4 text-sm font-extrabold text-[var(--brand-contrast)] active:bg-[var(--brand-deep)] disabled:opacity-40"
    >
      {busy ? t(lang, "loading") : t(lang, "save")}
    </button>

    <div class="border-t border-[var(--border-subtle)] pt-2">
      <button
        type="button"
        data-person-edit-archive
        onclick={remove}
        disabled={busy || picking || archivedBlocked}
        class="min-h-11 w-full rounded-full px-4 text-sm font-extrabold text-rose-500 active:bg-rose-500/10 disabled:opacity-40"
      >
        {t(lang, "removePerson")}
      </button>
      {#if archivedBlocked}
        <p class="px-1 text-center text-[11px] text-[var(--text-muted)]">
          {t(lang, "settleFirst").replace("{name}", person.name)}
        </p>
      {/if}
    </div>
  </div>
</ThumbSheet>
