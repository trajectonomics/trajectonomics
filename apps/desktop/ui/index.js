// The bundled loading page. The Shell reports a failed start by calling
// __openRetireStartError with { message, detail, linkUrl, linkLabel }: the message is the
// one-sentence next step, the detail (the raw failure, stderr tail included) stays behind
// Details, and the link appears only when installing or updating is the step. "Try again"
// asks the Shell to run its start worker once more; only this bundled page, in the main
// window's local origin, may call that command (see capabilities/loading.json).

const STARTING = "Starting on this machine.";

const internals = window.__TAURI_INTERNALS__;
const status = document.getElementById("status");
const errorBox = document.getElementById("error");
const errorNext = document.getElementById("error-next");
const linkRow = document.getElementById("error-link-row");
const link = document.getElementById("error-link");
const detail = document.getElementById("error-detail");
const detailText = document.getElementById("error-detail-text");
const retryButton = document.getElementById("retry");

let retrying = false;

window.__openRetireStartError = (payload) => {
  retrying = false;
  errorNext.textContent = payload.message;
  if (payload.linkUrl) {
    link.href = payload.linkUrl;
    link.textContent = payload.linkLabel || payload.linkUrl;
    linkRow.hidden = false;
  } else {
    linkRow.hidden = true;
  }
  if (payload.detail) {
    detailText.textContent = payload.detail;
    detail.hidden = false;
  } else {
    detailText.textContent = "";
    detail.hidden = true;
  }
  retryButton.disabled = false;
  errorBox.hidden = false;
  document.body.classList.add("failed");
  retryButton.focus({ preventScroll: true });
};

retryButton.addEventListener("click", async () => {
  if (retrying) return;
  if (!internals) {
    status.textContent = "This page starts OpenRetire only from inside the app.";
    return;
  }
  retrying = true;
  retryButton.disabled = true;
  try {
    await internals.invoke("retry_start", {});
    errorBox.hidden = true;
    document.body.classList.remove("failed");
    status.textContent = STARTING;
  } catch {
    // The start worker is already running, or the app is shutting down: keep the
    // failure on screen so the person can try again.
    retrying = false;
    retryButton.disabled = false;
  }
});
