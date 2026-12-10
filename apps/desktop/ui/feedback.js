const MAX = 4000;

const internals = window.__TAURI_INTERNALS__;
const form = document.getElementById("feedback-form");
const message = document.getElementById("message");
const replyEmail = document.getElementById("reply-email");
const count = document.getElementById("count");
const clientPreview = document.getElementById("client-preview");
const button = document.getElementById("send");
const status = document.getElementById("status");

// "Nothing was sent" is the point of this line: OpenRetire refused to post when it could not
// save a note about the message, so sending again would only repeat the same refusal.
const NOTE_SAVE_FAILED =
  "Nothing was sent: OpenRetire could not save a note about your message on this computer. Update or reinstall OpenRetire, then try again.";

// The language names shown in the "What we send" line; a code with no name here is left out.
const LANGUAGE_NAMES = {
  en: "English",
};

const LINES = {
  feedback_empty: "Type a message first.",
  feedback_too_long: "Your message is too long to send. Shorten it, then send it again.",
  feedback_bad_email: "Check the email address (like name@example.com), or leave it empty.",
  feedback_control_chars:
    "Your message has characters that can't be sent. Remove them, then send it again.",
  intake_offline:
    "The feedback service could not be reached. Your message may still have arrived, so check your connection before you send it again.",
  traj_timeout:
    "Sending took too long. Your message may still have arrived. Wait a moment before you try again in this window.",
  receipt_unsaved:
    "Your message was sent, but a note about it could not be saved on this computer. Don't send it again.",
  receipts_corrupt: NOTE_SAVE_FAILED,
  permission_denied: NOTE_SAVE_FAILED,
  disk_full: NOTE_SAVE_FAILED,
  not_a_directory: NOTE_SAVE_FAILED,
  traj_not_found:
    "Nothing was sent: OpenRetire could not find its bundled engine. Reinstall OpenRetire.",
  intake_rate_limited:
    "Too many messages were sent from this machine. Wait a while, then try again.",
  intake_busy: "The feedback service is busy right now. Try again in a moment.",
  traj_too_old:
    "This version of OpenRetire is too old to send feedback. Update OpenRetire, then try again.",
};
const OTHER =
  "The message could not be sent. Update or reinstall OpenRetire, then try again.";

// The field a code blames, so the person is taken to the thing to fix.
const FIELDS = {
  feedback_empty: message,
  feedback_too_long: message,
  feedback_control_chars: message,
  feedback_bad_email: replyEmail,
};

let busy = false;

// The code is the error string up to the first colon or newline.
function codeOf(error) {
  return String(error).split(/[:\n]/, 1)[0].trim();
}

// #status keeps its role and aria-live from the markup; only its text and style change here.
function setStatus(kind, text) {
  status.className = kind;
  status.textContent = text;
}

function clearStatus() {
  status.className = "";
  status.textContent = "";
}

function markFieldError(field) {
  field.setAttribute("aria-invalid", "true");
  field.setAttribute("aria-describedby", "status");
  field.focus();
}

function clearFieldError(field) {
  field.removeAttribute("aria-invalid");
  field.removeAttribute("aria-describedby");
}

function showError(code) {
  setStatus("error", LINES[code] ?? OTHER);
  const field = FIELDS[code];
  if (field) {
    markFieldError(field);
  } else {
    status.scrollIntoView({ block: "nearest" });
  }
}

function finishSent() {
  busy = true;
  document.body.classList.remove("sending");
  document.body.classList.add("sent");
  message.disabled = true;
  replyEmail.disabled = true;
  button.setAttribute("aria-disabled", "true");
  button.textContent = "Sent";
}

function paint() {
  const length = message.value.length;
  count.textContent = `${length} / ${MAX}`;
  count.parentElement.classList.toggle("full", length >= MAX);
}

async function loadContext() {
  if (!internals) return;
  try {
    const context = await internals.invoke("feedback_context", {});
    const parts = [`Sent as ${context.app} ${context.appVersion}`];
    if (context.platform) parts.push(context.platform);
    const language = LANGUAGE_NAMES[context.lang];
    if (language) parts.push(language);
    clientPreview.textContent = parts.join(" · ");
  } catch {
    // Keep the neutral fallback line; the send itself is unaffected.
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  if (!internals) {
    setStatus("error", "This page sends feedback only from inside OpenRetire.");
    return;
  }
  const text = message.value.trim();
  if (text === "") {
    showError("feedback_empty");
    return;
  }
  const email = replyEmail.value.trim();

  busy = true;
  document.body.classList.add("sending");
  // aria-disabled, not disabled: the button keeps keyboard focus while the send runs.
  button.setAttribute("aria-disabled", "true");
  button.textContent = "Sending…";
  clearStatus();
  clearFieldError(message);
  clearFieldError(replyEmail);

  try {
    const sent = await internals.invoke("send_feedback", {
      message: text,
      replyEmail: email === "" ? null : email,
    });
    finishSent();
    setStatus("sent", `Sent. The team keeps your message until ${sent.expiresOn}.`);
    status.scrollIntoView({ block: "nearest" });
  } catch (error) {
    const code = codeOf(error);
    if (code === "receipt_unsaved") {
      // The message did arrive; only its note is missing. Treat it as sent.
      finishSent();
      setStatus("sent", LINES.receipt_unsaved);
      status.scrollIntoView({ block: "nearest" });
      return;
    }
    busy = false;
    document.body.classList.remove("sending");
    button.removeAttribute("aria-disabled");
    button.textContent = "Send feedback";
    showError(code);
  }
});

for (const field of [message, replyEmail]) {
  field.addEventListener("input", () => {
    clearFieldError(field);
    paint();
  });
}

paint();
loadContext();
