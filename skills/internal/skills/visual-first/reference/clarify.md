# Clarify

Make the words that stay as few and as plain as they can be.

## Steps

1. **Read the whole path:** the screen, the one before it and the one after it, so each word is judged where a person meets it.
2. **For each state, order the words:** the one fact the person needs now, the next action, and only then any context that changes the decision.
3. **Apply the limits:**
   - a label and a sentence stay within the ladder's limits in `DESIGN_PRINCIPLES.md`, in the active voice;
   - each idea is said once per screen;
   - one concept has one word, taken from the package's `GLOSSARY.md`. For the Dashboard, the table of the person's words in #700 is decided (the issue is still open). Engine words move to Details or `--json`.
4. **Name actions by their outcome:** "Save plan" and "Delete plan", not "OK", "Submit" or "Yes". A destructive action names what is lost. When the action can be reversed, it runs at once and offers Undo afterwards.
5. **Write errors as what failed and how to fix it**, plus why only when the reason changes the fix. Keep the person's input. An internal code goes in Details. CLI text marked `data-cli` in the Dashboard stays as the CLI wrote it.
6. **Keep loading to one word**, "Loading…", as #700 decided. A progress figure appears only when it is measured.
7. **Write whole sentences**, never pieces joined in code, so a translation reads naturally. Numbers and dates go through the package's format helpers.
8. **Run the delete test on every string:** take it out, look again, and leave it out if nothing is lost.
9. **Encourage without lying:** lead with what is going well, and say a problem as the next step. Follow "Words that encourage" in `DESIGN_PRINCIPLES.md`; a cheering word appears only when the read that states it is reachable.

## Done when

Every string on the screen is listed as before → after, or as kept with its reason. The pull request shows the screen's word total before → after.
