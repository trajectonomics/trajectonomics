// The in-app feedback form that posts to the intake Worker (#1195). Pure: no Svelte or
// Tauri imports, so the Node unit tests can load it.

/**
 * The form is built but not shown yet. Flip this to true only once
 * intake.trajectonomics.com is deployed (#1195); while it is false every entry point
 * keeps today's email-app path, so nothing a person sees changes.
 */
export const INTAKE_LIVE = false;

/** The server's limit on the message, counted after trim. */
export const FEEDBACK_MAX_CHARS = 4000;

// The server's rule, character for character. ASCII and the length cap stand beside it.
const REPLY_EMAIL = /^[^\s<>(),;:"\\\[\]@]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/** Whether the server would accept this address as the optional reply email. */
export function isReplyEmail(text: string): boolean {
  if (text.length > 254) return false;
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) > 0x7f) return false;
  }
  return REPLY_EMAIL.test(text);
}

export type FeedbackProblem = "empty" | "too_long" | "bad_email";

/**
 * Why the form cannot be sent yet, or null when it can. The email is optional: null and
 * the empty string both mean "no reply email", as "No reply email" in the sheet says.
 */
export function feedbackProblem(
  message: string,
  replyEmail: string | null,
): FeedbackProblem | null {
  const trimmed = message.trim();
  if (trimmed.length === 0) return "empty";
  if (trimmed.length > FEEDBACK_MAX_CHARS) return "too_long";
  if (replyEmail !== null && replyEmail !== "" && !isReplyEmail(replyEmail)) return "bad_email";
  return null;
}
