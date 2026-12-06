# Play Console — Data safety and photo access

Use this when filling the Google Play Data safety form and the Photo and Video Permissions declaration. It matches the app as shipped.

## Data safety

| Question | Answer |
|---|---|
| Does the app collect or share user data? | **Collects**, from four sources: anonymous usage analytics, only after the user opts in; the usage and performance metrics the bundled Google ML Kit SDK sends Google whenever it reads a slip (see both sections below); the optional Trajectonomics account, only when the user chooses to sign in; and the feedback and shared-slip details the person chooses to send (with a blurred picture only when switched on for that slip). Play counts data an SDK sends as collected by the app. The ledger is not sent to an OpenJot server. PostHog receives the analytics events as our service provider, which Play does not count as sharing. |
| Is data encrypted in transit? | Yes. Usage events go over HTTPS to `trajectonomics.com/openjot/ingest` from versions later than 1.6.0; versions up to 1.6.0 used the old OpenJot and MooJot hosts. All relay them to PostHog EU Cloud. ML Kit sends its metrics over HTTPS. The optional AksonOCR request, the feedback form and a shared slip (including its picture) also use HTTPS; feedback and shared slips go to `https://intake.trajectonomics.com`. The optional account signs in and refreshes over HTTPS to `platform.trajectonomics.com`. |
| Is collection optional? | Analytics: yes. It is off by default. Users opt in with "Share anonymous usage stats" in the welcome tour or My Moo, and can turn it off there. The Trajectonomics account: yes, it is offered in Info → Account and the app works without it; the ledger never leaves the phone either way. Feedback and shared slips: yes. Nothing is sent until the person taps Send, and a shared slip's picture is off by default and set per slip. ML Kit metrics: no. The app cannot turn them off. |
| Can users ask for deletion? | They delete records in the app, or uninstall. The ledger is not held off-device. Turning analytics off deletes the anonymous ID on the phone; deletion of past events can be requested at privacy@trajectonomics.com. A signed-in person deletes the account in the app (Info → Account → Delete account) or on the web at <https://platform.trajectonomics.com/account/>. Feedback and shared slips are deleted in the app at Info → Backup & export → Shared with Trajectonomics → Delete, which asks the service to delete the record; the intake record for either kind is also deleted after at most 180 days. The email notice of a feedback can be deleted on request at privacy@trajectonomics.com. ML Kit metrics are held by Google, and OpenJot cannot delete them. |
| Financial info | Entered or imported by the user and stored mainly on the device. **Financial info → Other financial info** is collected only when the person shares a slip: its text with names and account numbers masked on the phone, which still includes amounts, plus the album name, the QR's three-digit bank code and the banks guessed and chosen. Optional, not shared, purpose **App functionality**. |
| Photos | Read to import Thai bank slips when the app opens or the user returns (unless a scan succeeded in the last 10 minutes), and on tap or pull. Stored as private copies inside the app. **Photos → Photos** is collected only when the person switches on a picture for one shared slip: a blurred copy, shrunk to 48 px on its long edge and drawn back up to at most 720 px, so no word or number is readable. Optional per slip, not shared, purpose **App functionality**. |

Declare **Photos and videos** as collected for app functionality, not shared, and not processed ephemerally: the blurred picture from an opt-in shared slip leaves the phone and is kept in the intake service for at most 180 days.

### Opt-in usage analytics (PostHog)

Declare these as **collected**, **not shared**, **optional** (off until the user opts in), purpose **Analytics**, processed ephemerally: no; linked to the user's identity: no.

- **App activity → App interactions**: screen views, welcome-tour steps, slip scan started/finished/failed, record saved/deleted (kind only), statement imported (counts only), export format, settings changed.
- **Device or other IDs**: a random ID generated on the phone for analytics (not the advertising ID).
- PostHog sends no app performance data: exception capture and session replay are off. ML Kit does send performance data; see the next section.

The exact event list is `src/lib/analyticsEvents.ts`. Re-check this form whenever that file changes.

### Optional Trajectonomics account

The account is optional and off until the person signs in from Info → Account. It never carries the ledger: no record, amount, slip or statement is sent to it, and nothing in the app changes when signed in. What the platform receives at sign-in, and keeps, is:

- **Personal info — name**: the name the account platform holds, from the Google, LINE or GitHub account the person signs in with (a passkey signs in to the same account). Purpose: **Account management**. Collected: optional, not shared.
- **Personal info — email address**: the email address the sign-in provider shares, held by the account platform (`user.email` in the `traj-auth` database). Purpose: **Account management**. Collected: optional, not shared. (The feedback form's optional reply email is a separate **Personal info — email address** collection, described below.)
- **User IDs — the account id**: the id (`sub`) the platform issues for the account. Purpose: **Account management**. Collected: optional, not shared.

Declare all three as collected, not shared, optional, purpose **Account management**. In the form: account creation method **OAuth**; **not** processed ephemerally; users can choose (the app works without signing in); account deletion at <https://platform.trajectonomics.com/account/>. Deletion is also in the app (Info → Account → Delete account, which opens the same platform page). Signing out removes the token and the profile from the phone; analytics stays **not linked to identity**, because the account id, name and email are never sent to PostHog.

### Optional feedback and shared slips

Both are chosen send by send. The feedback form is Info → Send feedback. When a slip is filed in the wrong wallet, Home may offer to share it; the app shows the exact payload before anything is sent, and the picture is a separate switch, off by default and set per slip. Nothing goes to the service until the person taps Send. Sends go over HTTPS to `https://intake.trajectonomics.com`, which stores them on Cloudflare in D1 `traj-intake` and, for a picture, R2 `traj-intake`. Only the send's date is stored, never its time, and the IP address is used only for rate limiting and not stored. The only readers are the owner and Claude, the project's AI assistant; the data is never sold or shared for advertising, and a shared slip is never emailed (feedback also emails the owner a notice with the message). In the app, receipts are listed at Info → Backup & export → Shared with Trajectonomics, where Delete asks the service to delete the record and then removes the receipt; the intake record for feedback and shared slips is also deleted after at most 180 days, and a picture is deleted with its slip. The email notice of a feedback stays in the project's inbox until it is deleted, which can be requested at privacy@trajectonomics.com.

Declare each of these as **collected**, **not shared**, optional, purpose **App functionality**, **not** processed ephemerally, and kept in the intake service for at most 180 days:

- **Messages → Other in-app messages**: the feedback message (up to 4,000 characters).
- **Personal info → Email address**: the reply email, only if the person types one in the feedback form. The app does not require an email to be used.
- **Financial info → Other financial info**: a shared slip's text with names, account numbers, phone numbers and references masked on the phone (amounts stay, because they are what the parser must read), the album name masked the same way, the QR's three-digit bank code, the banks guessed and chosen, and the mask version.
- **Photos → Photos**: the blurred picture from a shared slip. It is shrunk to 48 px on its long edge and drawn back up to at most 720 px, so no word or number can be read. It is off unless the person turns it on for that slip.

Also sent, and not a Play data type on its own: the app version, the Android version and the app language. Feedback also emails the owner a notice with the message through Cloudflare. No account is needed to send, list or delete either kind.

### Google ML Kit metrics

ML Kit (English slip text) sends Google metrics whenever it reads a slip. Google's disclosure is <https://developers.google.com/ml-kit/android-data-disclosure>, and it leaves the form answers to the developer. Per that page:

- What is sent: device information (manufacturer, model, OS version and build), app information (package name and version), a per-installation identifier, performance metrics, the API configuration (such as image format and resolution), input and output size, feature version, event type, and error codes. Not the photo or the recognized text.
- Purpose, in Google's words: diagnostics and usage analytics.
- Encrypted in transit (HTTPS). Google says it does not transfer this data to third parties.
- Users cannot turn it off in the app, so mark it as required collection.

In the form this most closely matches **App info and performance** (diagnostics, other performance data) and **Device or other IDs**, collected for **Analytics**. Because ML Kit's collection is required, **Device or other IDs** is required overall, even though the PostHog ID is optional. Check the current Play data-type definitions when you fill it in.

If the optional AksonOCR key stays in the product, also declare that photos may be sent to the OCR provider **only when the user supplies a key**. The default build path does not.

## Photo and video permissions

- Permission: `READ_MEDIA_IMAGES` (and `READ_MEDIA_VISUAL_USER_SELECTED` on Android 14+).
- Core use: scan the user's own Thai bank-slip albums on open or return (unless a scan succeeded in the last 10 minutes), on tap and on pull.
- Alternative: the in-app picker uses `ACTION_GET_CONTENT`, so a user can import one slip or one PDF without granting album access.
- `Camera` and `Screenshots` folders are not scanned. Shared albums are off unless the user opts in, and a slip QR is required before OCR.

Paste this into the Play Console declaration ("Read media images: describe why the Android photo picker does not fully support your app's core functionality"):

```text
OpenJot is an expense tracker whose core feature is reading the payment slips that Thai banking apps (K PLUS, SCB EASY, Krungthai NEXT and others) save to the phone after every transfer. When the app opens or the user returns to it (unless a scan succeeded in the last 10 minutes), and whenever the user taps Scan or pulls to refresh, OpenJot finds the new slips in those banks' albums and records each payment. People make several transfers a day, so picking every slip by hand would defeat the feature. OpenJot reads only bank-slip albums, never Camera or Screenshots, and reads the images on the device. Without this permission, users can still import a single slip with the system picker.
```

## Listing assets

- App icon: `src-tauri/gen/android/app/src/main/res/mipmap-*/`
- Feature graphic source: [play-feature-graphic.svg](play-feature-graphic.svg) (1024×500)
- Screenshots: capture 4–6 phone screens in Pink & White and Black & Orange (Home, empty month, Summary, My Moo) on a device. Do not invent them.

## Not in this pipeline

Biometric app lock and a Jetpack Glance home-screen widget were listed as optional. They are not included here.
