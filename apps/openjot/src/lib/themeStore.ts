// The mascot the app shows, so a component that only draws a mascot can follow it without
// every caller passing a prop. +page.svelte keeps it in step with its saved value.
import { writable } from "svelte/store";
import { loadSavedMascot, type Mascot } from "./mascot";

export const activeMascot = writable<Mascot>(loadSavedMascot());
