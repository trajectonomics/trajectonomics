# OpenJot Privacy Policy

**Last updated: 9 December 2026**

Trajectonomics publishes OpenJot (formerly MooJot), a personal income and expense tracker. This policy says what the Android app and the OpenJot pages at <https://trajectonomics.com/openjot/> do with information. The same text is shown in Info → About → Privacy.

The short version: the ledger stays on your phone. If you turn on Sync, your records also go, encrypted, to a sync server that you run. Trajectonomics does not receive your records. The optional Trajectonomics account only signs you in, and the app works without it. OpenJot sends us nothing about how you use it unless you choose to send it: anonymous usage statistics (which screens and features get used, never your records, amounts, or slips), feedback, or a slip you share with its details masked. Each of those is off until you choose it. Separately, to read English text on slips, the app uses Google ML Kit. ML Kit reads the photo on the phone, but it sends Google metrics about its own performance and use, such as your device model and a per-installation identifier. OpenJot cannot switch that off. The section "Google ML Kit metrics" below lists what is sent. The website uses cookies only if you allow them. A slip image can leave the phone only in two optional cases. The readable one happens only if an AksonOCR API key is already stored in the local database, and the settings screen does not ask for that key. The other is a blurred picture you switch on for one shared slip.

This policy is written so a person can read it. It is the project's description of its own behavior. It is not a certificate of compliance, and it is not legal advice.

## Who we are

OpenJot is published by Supakone Kongprapan under the name Trajectonomics, at <https://github.com/trajectonomics/trajectonomics/tree/main/apps/openjot>. In this policy, "we" and "Trajectonomics" mean Supakone Kongprapan, who is the data controller for the personal data this policy describes. You can reach us about privacy at [privacy@trajectonomics.com](mailto:privacy@trajectonomics.com).

What each Trajectonomics app sends, side by side, is at <https://trajectonomics.com/platform/>.

Because the ledger never reaches us, we cannot see it, correct it, or delete it from our side. You hold it on your phone.

## Information that stays on the phone

OpenJot stores the following in the app's private files. None of it is sent to an OpenJot server, except the random usage-statistics ID and events described in "Anonymous usage statistics", if you turn that switch on, and the feedback or masked slip details you choose to send, described in "Feedback and shared slips".

| Data | Where | Why |
| --- | --- | --- |
| Income and expense records: amount in satang, currency, date, time, account, category, payee, note, tags, source | SQLite on the phone | Your ledger |
| Budgets, recurring rules, categories, tags, and the bank list you enable | SQLite on the phone | Categories, limits, and which albums to scan |
| Slip photo, QR contents, recognized text, and a hash of the image | App private storage and SQLite | Attach the slip you imported |
| Text taken from a credit-card statement PDF | SQLite, as records | Import a statement you chose |
| PDF password | Phone memory for that import only | Open the file. It is not written to the database. |
| Owner names you type, language, month-start day, week start, shared-album switch | SQLite on the phone | Tell your own transfers apart, and set the calendar |
| AksonOCR API key and model name, if a key is present | SQLite on the phone, as plain text | Optional cloud OCR. The key is not encrypted by a separate OpenJot secret. |
| Ids of photos already scanned, and months already scanned | SQLite on the phone | Do not repeat work |
| Daily counts of slips synced and records categorized | SQLite on the phone | A local activity count, not a remote log |
| Theme (pink or dark) and hand (left or right) | localStorage on the phone | Remember appearance. These two keys are not tracking cookies. |
| The name you give in the welcome tour or in Info, if you give one | localStorage on the phone | Greet you by name. It is optional, never leaves the phone, and clearing it in Info removes it. |
| People you add for debts, and the photos you attach: the name, and optionally a phone number, a note and a photo; the contact's lookup key when you pick them from your contacts; a debt's photo | SQLite on the phone, and the app's private storage for photos | Show who owes you money and who you owe, and recognise the person or the bill |
| The usage-statistics switch and, while it is on, a random anonymous ID and the queue of events not yet sent | localStorage on the phone | Remember your choice, and send the statistics described below |

Slip photos and statement lines can contain names, account details, amounts, and other personal data protected by Thailand's Personal Data Protection Act (PDPA). That is why it stays in the app's private storage unless you export it, turn on the optional OCR key described below, or choose to share a slip with its details masked.

## How information gets there

You type a record, you scan a bank album, you pick one photo, or you pick a statement PDF. When photo access is allowed, OpenJot reads the enabled bank slip albums when you open the app or return to it, unless a scan finished successfully in the last 10 minutes, as well as when you tap Scan or pull down to scan by hand. It reads those albums using Android photo access (`READ_MEDIA_IMAGES`, and `READ_MEDIA_VISUAL_USER_SELECTED` on Android 14 and newer). On older Android versions the manifest also declares `READ_EXTERNAL_STORAGE`, limited to those old versions.

You can import one slip or one PDF with the system picker instead of granting album access. Shared albums stay off until you turn them on. The scanner looks for a slip QR before it treats a photo as a slip. Camera and Screenshots folders are not the scan target.

Picking a contact uses Android's contact picker, which hands OpenJot only the one number you choose, with its photo when Android allows it; OpenJot does not ask for access to your contacts. Your own contacts are never read or listed. A debt can also keep a photo you attach. All of this stays on the phone, in the database and the app's private files. A phone number and a note are in a backup file you export; the photos are not. None of it is sent to analytics, feedback or any server.

On-device tools read the slip locally: a QR decoder, ML Kit Latin for English text, and AksonOCR-Lite (an ONNX model) for Thai text. Those steps do not send the photo anywhere. A blurred copy can leave the phone only if you switch it on for a shared slip, described in "Feedback and shared slips". ML Kit does send Google metrics about how it runs, described in the next section.

The manifest declares `INTERNET` so ML Kit can send those metrics, and so the optional OCR request below, the in-app feedback form, shared slips and the optional anonymous usage statistics can use HTTPS to their own hosts. The manifest also declares `POST_NOTIFICATIONS`. The current app does not send notification content anywhere and does not use notifications to collect data.

## Google ML Kit metrics

OpenJot uses Google ML Kit text recognition to read English text on a slip. ML Kit is a library made by Google. It is not open source, and Google's ML Kit Terms of Service apply to it: <https://developers.google.com/ml-kit/terms>

ML Kit reads the photo on the phone. Google states that ML Kit does not send the image, or the text it reads, to Google servers. It does send Google metrics about the performance and use of ML Kit in the app. Google's ML Kit data disclosure (<https://developers.google.com/ml-kit/android-data-disclosure>) lists these kinds of data:

- device information, such as the manufacturer, model, Android version and build
- app information: the package name and app version
- a per-installation identifier, which Google says is not intended to identify a user or a physical device
- performance metrics, such as how long recognition took
- the API configuration, such as the image format and resolution, and the size of the input and output
- the ML Kit feature version, the type of event (such as start-up, a recognition run, or a release), and error codes

Google says ML Kit sends this over HTTPS, uses it for diagnostics and usage analytics, and does not transfer it to third parties. Google's Privacy Policy (<https://policies.google.com/privacy>) applies to it. Trajectonomics does not receive these metrics and cannot delete them.

OpenJot has no setting that switches these metrics off, and Google's documentation does not describe one. The "Share anonymous usage stats" switch controls only OpenJot's own statistics, not ML Kit. ML Kit's text reader runs when OpenJot scans bank albums, including the automatic scan when you open or return to the app, when you pick a slip photo, share a slip to OpenJot, or re-parse slips. Typing a record by hand does not use it.

## Optional AksonOCR upload

For cloud OCR, if and only if the local settings contain a non-empty AksonOCR API key, and a slip still needs Thai text, the app can send that slip image over HTTPS to AksonOCR at `https://backend.aksonocr.com/api/v2/ocr`. The image can contain the personal and financial details printed on the slip. The API key is sent with that request. This is the only path that sends a readable slip image; the blurred picture of a shared slip is described in "Feedback and shared slips".

We do not operate AksonOCR. We do not get a copy of that image on a server of ours. What AksonOCR stores, and for how long, is governed by AksonOCR, not by this policy. Leave the key empty and this request is not made. A new install has an empty key.

The About screen that describes on-device OCR is about the on-device model. It does not switch this optional path off if a key is already in the database.

## Investment prices

To value investments, the app downloads a public price list from `https://trajectonomics.com/openjot/prices/v1`. It asks only for the asset classes you already hold, as a plain file name: `crypto.json`, `fund.json`, `stock.json` or `gold.json`. The request carries no holder, holding, amount, account number or identifier from the app, and no cookies; the server sees the file name and the IP address of the connection, as it does for any download. The list holds market prices and instrument names only, and OpenJot keeps it on the phone.

The app checks each asset class at most once every six hours, and only while the "Update investment prices" switch in Info is on. A failed download changes nothing and is tried again after an hour at the earliest. Turn the switch off and the app makes no more requests; a list already downloaded stays on the phone until you clear the app's storage or uninstall it.

## Anonymous usage statistics

This is optional and off by default. The welcome tour asks on its own usage-stats step, and the switch "Share anonymous usage stats" in Info changes it at any time. Until you turn it on, the code that sends statistics is not loaded at all, and nothing is collected to send later. If you turn it on, the app sends a small set of usage events so we can see which features people use and where they get stuck.

What an event can contain:

- its name, for example that you turned the statistics on, that the app was opened, a screen was viewed, a welcome-tour step was viewed, photo access was allowed or refused, a slip scan started, finished or failed, a record was saved or deleted, a statement was imported, data was exported, a debt was marked or paid back, a person was added, or a setting changed
- for some events, a short label or count: the screen name, the kind of record (spending, income or transfer), whether it was new or recurring, how many slips or statement lines were imported or skipped as duplicates, the export format, whether a payback was partial, how many people share a debt, whether a person came from contacts, or the new value of the theme, hand, language or month-start setting
- the app version, the app's language and theme, and technical details the analytics library adds, such as the Android and WebView version, device type, screen size, and time zone
- a random ID created on the phone, so events from the same install can be counted together, and a session ID

The list of allowed events and labels is in the app's source code (`src/lib/analyticsEvents.ts`), and the app drops anything not on it before sending. Events never contain amounts, payees, notes, category, tag or account names, slip images, OCR text, file names, or anything you type. We do not link the random ID to your name, email, phone number, or advertising ID. There is no session recording and no automatic capture of what is on the screen.

Events go over HTTPS to `trajectonomics.com/openjot/ingest` from versions later than 1.6.0, to `openjot.trajectonomics.com` from versions 1.5.0 through 1.6.0, and to `moojot.trajectonomics.com` from versions before 1.5.0. All three pass them to PostHog, our analytics provider, on its EU Cloud. PostHog receives the IP address of the connection and uses it to estimate your country and city. Turning the switch off stops sending at once and resets the random ID, so if you turn it on again, the app starts with a new ID. Because the ID is not linked to you, we usually cannot find past events for one person. Ask through the contact links below if you want us to try.

## Optional Trajectonomics account

OpenJot has an optional account on the Trajectonomics platform. It stays off until you sign in from Info → Account. Signing in opens the platform in your browser and asks Google, GitHub or LINE to confirm who you are; the platform then knows the name and email address that provider shares, and gives OpenJot a name and a photo to show. OpenJot never sends your records, amounts, slip images or statement lines to it, and signing in or out changes nothing else in the app. The receipts for feedback and shared slips also stay on the phone; signing in does not send them to the account. The ledger stays on the phone either way.

On the phone, OpenJot stores the account's name, picture address and account id, and keeps the refresh token encrypted with a key in Android's Keystore; the access token stays in memory. Sign out in Info → Account to remove them and ask the platform to revoke the refresh token. Delete the account in the app (Info → Account → Delete account) or at <https://platform.trajectonomics.com/account/>. The platform's own privacy terms apply to it. The anonymous usage statistics never include the account id, name or photo, and they stay unlinked from the account.

## Optional Sync

Sync is off until you turn it on in Info → Sync. It keeps your phones' records the same through a sync server that you run. Records are encrypted on your phone before they are sent, and only your sync password or recovery key opens them, so the server cannot read them. The server can see an id for your Sync and one for each phone, which phone sent each item, how many items there are, their sizes, and when they change. Trajectonomics receives nothing. Your settings, your gallery and your slip and person photos stay on each phone.

## Feedback and shared slips

Two things in the app send us data, and only when you choose to send them: feedback, and a slip OpenJot filed in the wrong wallet. This section describes both.

### Feedback

The feedback form is in Info → Send feedback. It sends your message (up to 4,000 characters), a reply email only if you type one, the app version, your Android version, and the app's language. The app adds none of your records, amounts, slip text, name, or account. A notice with your message is also emailed to the owner through Cloudflare. The intake service keeps the feedback for at most 180 days, and its receipt lets you delete it in the app sooner. The emailed notice stays in the project's inbox.

### A shared slip

After a slip is filed in the wrong wallet, Home may ask whether you would share it. The app builds the payload on the phone and shows it before anything is sent. The preview has:

- the slip's text with names, account numbers, phone numbers and references masked on the phone. Every name is masked, and a number keeps at most its last four digits. Amounts, times and dates stay as they are, because they are what the parser learns from.
- the album name, masked the same way.
- the QR's three-digit bank code, never the rest of the QR.
- the bank OpenJot guessed and the bank you chose.
- the mask version, the app version, your Android version, and the app's language.

A blurred picture is a separate switch, off by default and set per slip. The app scales the picture down to 48 pixels on its long edge and draws it back up to at most 720 pixels, so no word or number can be read. The preview shows the exact picture that would be sent. Nothing leaves the phone until you tap Send this slip.

### What happens to it

Feedback and shared slips are stored on Cloudflare, in the D1 database `traj-intake` and, for a picture, the R2 bucket `traj-intake`. Only the date of a send is stored, never the time. Your IP address is not stored: the service sees it to count requests against a rate limit, and then drops it. A shared slip is never emailed. Neither kind of send is public, and neither is linked to your Trajectonomics account.

The only readers at Trajectonomics are the owner and Claude, the AI assistant that helps run the project; nobody else there reads them.

### Receipts and deletion

A send leaves a receipt on your phone. In Info → Backup & export, the "Shared with Trajectonomics" list shows the receipts this phone kept, the day you sent each one, the day it is deleted, and whether a picture went with it. Delete asks us to delete it and removes the receipt once we confirm. You do not need an account to list or delete what you shared.

The intake service keeps feedback and shared slips for at most 180 days from the day you send them. The receipt shows the day it will be deleted, and deleting in the app removes it sooner. A picture is deleted with its slip. The email notice of a feedback stays in the project's inbox.

## Website

The OpenJot pages live on the Trajectonomics Site at <https://trajectonomics.com/openjot/>. The Site asks before it sets an analytics cookie, and its own notice and privacy terms apply to the landing page. This section describes what the tester sign-up form, the OpenJot short links and the comparison page under <https://trajectonomics.com/openjot/> do.

If you type your email into the tester sign-up form on that page, we store the email, the page language and the time in a Cloudflare D1 database named `openjot-testers`. We use it only to contact you about the OpenJot Google Play test. We do not add it to a tester list: the page's two links let you join the tester Google Group and become a tester on Google Play yourself. When you join, Google receives your Google account under Google's own terms, and the group's owner can see your address as a member. We do not store an IP address or browser details with the email. We delete the email when testing ends, or sooner if you ask at [privacy@trajectonomics.com](mailto:privacy@trajectonomics.com). To leave the test, leave the Google Group and the Play test.

The OpenJot website counts clicks on its short links and downloads of the app without cookies. For each one, the site's server records only where the click came from (for example, which social post or campaign link), the country our hosting provider (Cloudflare) resolved, a coarse platform (Android, iPhone, desktop, or other), and which in-app browser was used, if any. It sends that to PostHog with a new random ID every time, so clicks cannot be tied together. It does not send your IP address or browser details for these counts.

Its comparison page still asks with its own cookie banner. If you tap "Allow" there, the page also loads PostHog's web analytics from its own domain. PostHog then sets a cookie and uses local storage to count your visits and see which pages and buttons you use, and it receives your IP address to estimate your location. If you tap "No thanks", or ignore the banner, none of that loads. You can change your choice at any time with "Cookie settings" at the bottom of that page. Saying no again deletes the PostHog cookie and storage.

That page remembers your language choice in a `traj_lang` cookie shared with the main Trajectonomics Site and in local storage, and your cookie choice in local storage. The language cookie is functional, not analytics: the page writes it only when you click a language button.

## What we do not collect

We do not collect:

- an OpenJot password. The app does not ask for an email to use it. The optional Trajectonomics account, the feedback form's optional reply email, and the website's tester sign-up form are described above and under "Website".
- a payment card for Trajectonomics (the app is free and we take no payment)
- advertising identifiers or crash reports
- any analytics event that contains your records, amounts, payees, notes, or slips
- your contacts, location, or microphone
- the ledger, by any automatic upload
- your IP address when you send feedback or share a slip. The service sees it only to count requests, and does not store it.
- a readable slip image from a shared slip. The picture is blurred on the phone, and only if you switch it on.
- the unmasked text of a shared slip. Names, account numbers, phone numbers and references are masked on the phone before the preview.

Google receives the ML Kit metrics described above. We do not.

We do not sell personal information. We do not share it for cross-context advertising. We do not train a model on your records.

## When information leaves the phone

Information leaves the phone only in these cases:

- You export CSV or JSON, or you use the Android share sheet. The file goes to the app you pick. We do not upload it.
- ML Kit reads a slip, and sends Google the metrics described in "Google ML Kit metrics". This does not include the photo or the text read from it.
- You stored an AksonOCR API key, and the app sends one slip image to AksonOCR as described above.
- The app downloads a public price list for the asset classes you hold, as described in "Investment prices". The request names only the asset class, never a holding, amount or account.
- You turned on usage statistics, and the app sends the anonymous events described above.
- You signed in to the optional Trajectonomics account, and the app exchanges a sign-in code and refreshes it at `platform.trajectonomics.com`, as described above.
- If you turn on Sync, your records also go, encrypted, to a sync server that you run.
- You send feedback in the app. The app posts your message, the reply email you type if any, the app version, your Android version and the app language over HTTPS to `https://intake.trajectonomics.com`, and emails the owner a notice with the message. The intake record is kept for at most 180 days, and you can delete it in the app; the email notice stays in the project's inbox.
- You share a slip that OpenJot filed in the wrong wallet. After a preview of the exact masked text, the album name, the QR's three-digit bank code, the banks guessed and chosen, and the mask version, the app posts those, the app version, your Android version and the app language over HTTPS to `https://intake.trajectonomics.com`. The blurred picture, scaled down and back up, goes only if you turned it on for that slip. The intake record is kept for at most 180 days, and you can delete it in the app.
- You copy text into a GitHub issue or a security report yourself. Do not put real account numbers, slip photos, or a full ledger in a public issue.

Banks, Google (including Google Play and ML Kit), Android, AksonOCR, PostHog, and Cloudflare are third parties. Their own terms apply when you use them. We are not responsible for their outages or their privacy practices.

## How long it stays

Records stay on the phone until you delete them, clear the app's storage, or uninstall OpenJot. Android normally deletes the app's private storage on uninstall. A backup you made, or a file you exported, is outside the app and stays until you delete that copy.

We have no server copy of the ledger, so the ledger has no server retention period. We also have no server backup we could restore for you.

Feedback and shared slips are kept in the intake service for at most 180 days from the day you send them. Only the date of the send is stored, never the time. The receipt in the app shows the day it will be deleted, and deleting in the app removes it sooner. A picture is deleted with its slip. The email notice of a feedback stays in the project's inbox.

Usage statistics and website counts are kept in PostHog for as long as our PostHog plan retains data, and we may delete them sooner.

Tester sign-up emails are kept in Cloudflare D1 until the closed test ends, or until you ask us to delete them at [privacy@trajectonomics.com](mailto:privacy@trajectonomics.com).

## Security

The database sits in the app's private storage, which other apps are not supposed to read. That is not the same as a promise of encryption at rest.

OpenJot has an optional app lock (Info → App lock), off until you turn it on. When it is on, the app asks for your fingerprint, face, or phone PIN when it opens and after more than a minute away. Android shows that prompt and checks it. OpenJot only learns whether the unlock worked. Your fingerprint, face, and PIN never reach OpenJot. The lock covers the screen. It does not encrypt the database.

No method of storage is perfectly safe. Someone who unlocks your phone, or who has a backup of it, may be able to read the database. If you save an AksonOCR key, it is stored in that database as plain text.

The optional OCR call, the feedback form, shared slips and the usage statistics use HTTPS. A PDF password is used in memory to decrypt the file and is not saved.

## Your choices

On the phone you can:

- edit or delete a record
- turn banks and shared albums on or off
- refuse photo access and use the picker instead
- turn anonymous usage statistics on or off in Info
- turn investment price updates on or off in Info
- send feedback, or share a masked slip, or neither. The preview shows exactly what a slip sends, and a picture is off unless you turn it on
- list and delete what you shared in Info → Backup & export
- export a copy
- uninstall the app and remove its private storage

Those are the practical ways to access, correct, and delete the ledger, and to remove a feedback or a slip you sent. We cannot do those steps for the ledger for you, because we never receive it. For a feedback or a shared slip, the receipt is what lets the app delete it; without the receipt, the intake record is deleted after at most 180 days.

### Thailand (PDPA)

If the PDPA applies to you, the personal data in OpenJot's ledger is processed on your device for your own household ledger. Trajectonomics does not collect that ledger onto its own system. For the optional AksonOCR send, you cause the transfer by having a key stored, and AksonOCR is the recipient. For feedback and a shared slip, you choose each send and see what it contains; Cloudflare stores it for us.

This is the data we do handle, why, and on what legal basis:

- **Anonymous usage statistics from the app** (the random ID, the events listed above, and the IP address PostHog sees): to learn which screens and features get used and where people get stuck, so we can improve the app. Basis: your consent (PDPA section 19). The switch is off until you turn it on.
- **Website analytics cookies** (PostHog's cookie, the pages and buttons you use, and your IP address): to learn how people find the website and whether it works. Basis: your consent, given with "Allow" on the comparison page's cookie banner or the Site's cookie notice.
- **Cookieless website counts** (link source, country, coarse platform, in-app browser): to count which links bring people in. They carry no IP address, browser details, or lasting ID, so they are not linked to a person. Basis: our legitimate interest in knowing which links work (section 24(5)).
- **Tester sign-up email** (the email you type into the form, the page language, and the time): to contact you about the Google Play test. Basis: your consent (PDPA section 19), given when you send the form. Joining the tester Google Group and the Play test is a separate step you take yourself, and Google then receives your Google account under its own terms.
- **Feedback you send** (the message, the optional reply email, the app version, your Android version and the app language): to fix problems and to reply if you asked for one. Basis: your consent (PDPA section 19), given when you tap Send. The intake record is kept for at most 180 days, and you can delete it in the app; the email notice stays in the project's inbox.
- **A slip you share** (the masked slip text, the album name, the QR's three-digit bank code, the banks OpenJot guessed and you chose, the mask version, the app version, your Android version and the app language, and the blurred picture if you turn it on): to improve how OpenJot reads slips. Names, account numbers, phone numbers and references are masked on your phone, and you see the exact payload before you send. Basis: your consent (PDPA section 19), given per slip. The intake record is kept for at most 180 days, and you can delete it in the app.
- **ML Kit metrics** go to Google when ML Kit reads a slip, as described in "Google ML Kit metrics". With photo access allowed, the app reads the enabled slip albums when you open or return to it (unless a scan finished successfully in the last 10 minutes), as well as when you start a scan yourself. These metrics come from that slip reading under the photo access you allowed (section 24(3)), and Google uses them for diagnostics and usage analytics under its own Privacy Policy. To avoid them, refuse photo access and type your records by hand instead of scanning.

For the data we handle, you have these rights under the PDPA:

- withdraw your consent at any time: the switch in Info for the app, "Cookie settings" on the comparison page, Delete in Info → Backup & export for feedback and shared slips, or ask us to delete your tester email at [privacy@trajectonomics.com](mailto:privacy@trajectonomics.com). Withdrawing doesn't undo processing that happened before.
- ask for access to and a copy of your data, and ask how we got it
- ask for your data in a readable, commonly used format, or for us to send it to someone else
- object to our use of it
- ask us to delete it, destroy it, or make it anonymous
- ask us to restrict its use
- ask us to correct it
- complain to the Office of the Personal Data Protection Committee (PDPC): <https://www.pdpc.or.th>

Usage statistics are linked only to a random ID that we can't tie to you, so we may not be able to find your events. We will still try if you ask through the contact links below. For the ledger, which we do not hold, a deletion request can only be answered by pointing you back to the app, the uninstall step, and, if you used it, AksonOCR. For feedback and shared slips, the app's delete removes the intake record; if you no longer have the receipt, it is deleted after at most 180 days.

**Sending data outside Thailand.** PostHog stores usage statistics and website analytics on its EU Cloud, in the European Union, where the GDPR protects personal data. Turning on usage statistics, or tapping "Allow" on the cookie banner, includes agreeing to that transfer. Cloudflare, which runs the website and the service that takes feedback and shared slips, stores tester sign-up emails in D1, stores feedback and shared slips in D1 and R2, passes events on to PostHog, and handles requests in data centres around the world. Sending feedback or a shared slip includes agreeing to that transfer. When you join the tester Google Group and the Play test, Google receives your Google account and may process it in the United States and other countries, under its own safeguards. Sending the sign-up form includes agreeing to the D1 transfer; joining the group and the Play test includes agreeing to Google's.

### European Economic Area and the United Kingdom

If you use the app from the EEA or the UK, the same facts apply. We do not operate a server that holds your ledger, so we are not in a position to act as a remote controller of that ledger. The legal basis for any optional image you send to AksonOCR is the step you take by storing a key and scanning. You can stop that path by clearing the key or leaving it empty. Feedback and a shared slip are sent only when you choose each one, on the basis of your consent, and you can delete them in the app. Rights of access, correction, deletion, and portability for the ledger are exercised on the device, including by export and uninstall. Anonymous usage statistics and website analytics both run only with your consent, and you can withdraw it at any time: the switch in Info for the app, "Cookie settings" on the website, and Delete in Info → Backup & export for feedback and shared slips. PostHog processes those events on its EU Cloud.

We do not transfer your ledger outside your phone. ML Kit metrics go to Google, an optional AksonOCR request goes to that provider, and feedback and shared slips go to Cloudflare, including a shared picture. Each may process the data in whatever country it uses, under its own safeguards.

### California

We do not sell personal information and we do not share it for cross-context behavioral advertising. We do not offer a financial incentive for personal information. Categories that can exist on the device are identifiers inside a slip (such as a name or account reference), financial information you enter, photos you import, and the local settings listed above. We do not collect those categories onto an OpenJot server, except when you choose to send feedback or share a slip. A shared slip's text is masked on your phone first; feedback can contain anything you type, so do not include account numbers or slip photos. We keep either intake record for at most 180 days, and we do not sell it or share it for cross-context advertising. If you type a reply email with feedback, we collect that address to reply to you. We do collect the tester sign-up email from the website: we use it only to contact you about the Google Play test, and do not sell it or share it for cross-context advertising. The anonymous usage statistics and website counts described above are internet activity information, sent to PostHog as our service provider. Google receives ML Kit metrics, including a per-installation identifier, as described above.

## Children

OpenJot is not directed at children under 13, and we do not knowingly collect personal information from children on a server. Anonymous usage statistics are not linked to a person. If you are under 20, ask a parent or guardian before you turn on usage statistics, allow cookies on the website, sign up as a tester, send feedback or share a slip. The optional Trajectonomics account is not made for children; do not create one for a child. If a child uses a phone where the app is installed, the records remain on that phone.

## Changes to this policy

We will change the "last updated" date when this policy changes, and we will put the new text in the app's About screen and in `docs/privacy-policy.md` on GitHub. Please read it when the date changes. Continuing to use the app after the new date means you accept the update.

## Contact

Questions about this policy, and privacy requests we are actually able to answer, including the PDPA requests above, go to:

- Email: [privacy@trajectonomics.com](mailto:privacy@trajectonomics.com). Use this for anything about you, because it is private.
- Public questions about the app: <https://github.com/trajectonomics/trajectonomics/issues>
- Security: <https://github.com/trajectonomics/trajectonomics/security/advisories/new>

There is no postal address published for this project. Please do not include real bank details, slip images, or an API key in a public issue.
