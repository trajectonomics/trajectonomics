const MAX = 4000;

const internals = window.__TAURI_INTERNALS__;
const form = document.getElementById("feedback-form");
const message = document.getElementById("message");
const replyEmail = document.getElementById("reply-email");
const count = document.getElementById("count");
const messagePreview = document.getElementById("message-preview");
const replyPreview = document.getElementById("reply-preview");
const clientPreview = document.getElementById("client-preview");
const button = document.getElementById("send");
const status = document.getElementById("status");

const LINES = {
  intake_offline:
    "The team's feedback service could not be reached. Check your connection, then try again.",
  intake_rate_limited:
    "Too many messages were sent from this machine. Wait a while, then try again.",
  intake_busy: "The feedback service is busy right now. Try again in a moment.",
  traj_too_old:
    "This openretire is too old to send feedback. Update it from https://trajectonomics.com/docs, then try again.",
};
const OTHER =
  "The message could not be sent. Try again; if it keeps failing, run `openretire feedback send` in a terminal.";

let busy = false;

function setStatus(kind, text) {
  status.className = `show ${kind}`;
  status.setAttribute("role", kind === "error" ? "alert" : "status");
  status.textContent = text;
  status.scrollIntoView({ block: "nearest" });
}

function clearStatus() {
  status.className = "";
  status.textContent = "";
}

function paint() {
  const length = message.value.length;
  count.textContent = `${length} / ${MAX}`;
  count.parentElement.classList.toggle("full", length >= MAX);
  const text = message.value.trim();
  messagePreview.textContent = text === "" ? "Nothing yet" : text;
  const email = replyEmail.value.trim();
  replyPreview.textContent = email === "" ? "No reply email" : email;
}

function lineFor(error) {
  const code = String(error).split("\n")[0];
  return LINES[code] ?? OTHER;
}

async function loadContext() {
  if (!internals) return;
  try {
    const context = await internals.invoke("feedback_context", {});
    clientPreview.textContent = `OpenRetire desktop ${context.version} · ${context.os} · en`;
  } catch {
    // Keep the fallback line; the send still names the desktop client.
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
    setStatus("error", "Type a message first.");
    message.focus({ preventScroll: true });
    return;
  }
  const email = replyEmail.value.trim();

  busy = true;
  document.body.classList.add("sending");
  button.disabled = true;
  button.textContent = "Sending…";
  clearStatus();

  try {
    const sent = await internals.invoke("send_feedback", {
      message: text,
      replyEmail: email === "" ? null : email,
    });
    document.body.classList.remove("sending");
    document.body.classList.add("sent");
    message.disabled = true;
    replyEmail.disabled = true;
    button.textContent = "Sent";
    setStatus("sent", `Sent. The team keeps your message until ${sent.expiresOn}.`);
  } catch (error) {
    busy = false;
    document.body.classList.remove("sending");
    button.disabled = false;
    button.textContent = "Send feedback";
    setStatus("error", lineFor(error));
  }
});

message.addEventListener("input", paint);
replyEmail.addEventListener("input", paint);

paint();
loadContext();
