# GLOSSARY

The vocabulary of the `intake` Worker.

## Submission

One thing a person sent to `intake`: a Donation or a Feedback. One row in `submission`.

## Donation

A slip OpenJot filed in the wrong wallet, shared after the person saw its Preview: the Masked Text,
the QR bank code, the album name, the bank OpenJot guessed, the bank the person chose and, only if
they turned it on for that slip, a blurred image.

## Masked Text

A slip's OCR text after the phone's masker: amounts, dates and times kept, words outside the
vocabulary replaced by `•••`, and every run of five digits or more cut to its last four. The Worker
refuses text that still holds such a run.

## Feedback

A message from OpenJot, `traj` or the desktop app, with an optional reply email.

## Preview

What the person sees before every send: the exact payload, image included, that the next tap sends.

## Receipt

The id and secret a send returns. The client keeps it; the secret proves ownership, so the person can
see whether a Submission is still held and delete it without an account. The server keeps only the
secret's SHA-256.

## Attach

Linking Receipts to an account after sign-in. The client sends them to the `auth` Worker, which
calls `intake` with the account's user id; `intake` never checks a sign-in token itself.

## Sweep

The hourly cron that deletes Submissions past `expires_on` (179 days), their images first.

## Inbox

`bun run inbox`: the owner's private list of Submissions, read from D1 with the owner's own wrangler
login. There is no admin route on the Worker.
