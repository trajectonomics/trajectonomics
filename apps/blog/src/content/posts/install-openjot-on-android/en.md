---
title: How to install OpenJot on Android
description: Join the Google Play closed test to install OpenJot (formerly MooJot), the free Android app that logs expenses from your Thai bank slips, with a video.
type: guide
products: [openjot]
publishedOn: 2026-11-23
updatedOn: 2026-12-11
cover:
  src: /blog/posts/install-openjot-on-android/cover.webp
  alt: 'OpenJot on Android, with the pig mascot beside a phone showing a month''s spending by category. The cover reads: "MooJot", "โอนปุ๊บ มูจดให้ปั๊บ", "Free Android app · reads Thai bank slips".'
  width: 1200
  height: 630
---

[OpenJot](https://trajectonomics.com/openjot/) (formerly MooJot) is a free, [open-source](https://github.com/trajectonomics/trajectonomics/tree/main/apps/openjot) money tracker for Thai bank slips. You pay with your banking app and the app saves a slip to your phone. OpenJot reads those slips and logs each expense with a category for you. It needs no account, and [your records stay on your phone](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.md).

It isn't open to everyone on Google Play yet, so you join its closed test first. The [two-minute video tutorial](https://youtu.be/OIfqAEZv6_M) is in Thai and was published while the app was still called MooJot, so a screen may look a little different; the steps below follow the current tester sign-up.

<figure>
  <img src="/blog/posts/install-openjot-on-android/steps.webp" alt="Three phone screens: Chrome asking whether to download moojot-android-arm64.apk anyway (the file has since been renamed to openjot-android-arm64.apk), Android asking whether to install moojot, and MooJot's home screen with the pig and the month's total, with the list of transactions blurred." width="1440" height="1070" loading="lazy" />
  <figcaption>Screens from when the app was called MooJot: downloading the file and installing it; the third screen is what Moo shows today. The real transactions are blurred.</figcaption>
</figure>

## What you need

An Android phone on [Android 7.0 or newer, 64-bit](https://trajectonomics.com/openjot/). There is no iPhone version yet. You [join the closed test on the OpenJot page](https://trajectonomics.com/openjot/#testers) to install it: testers install OpenJot from Google Play once they join the test group.

## 1. Join the closed test

On the [OpenJot page](https://trajectonomics.com/openjot/#testers), sign up with the Google account email you use on your phone. You will then see two steps to finish:

1. Join the tester group.
2. Become a tester on Google Play.

Use the same Google account for both steps.

## 2. Install from Google Play

Once you are a tester, install OpenJot from Google Play using the same Google account.

## 3. Open it and let Moo read

The welcome tour asks for your language, shows what stays on your phone, and asks whether to share anonymous usage statistics. That switch is [off until you turn it on](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.md#anonymous-usage-statistics). Pick a theme, then allow OpenJot to see your photos.

Tap **เริ่มจดเลย** (Start) on the last screen. Moo reads the slips from your banking apps' albums for the last three months, and the month's total fills in by itself.

## Updating

Testers get new versions through Google Play, using the same Google account you joined with. Your records stay. The one exception is OpenJot 1.7.0: it has a new package name, so it installs as a separate app and starts empty. Your old app keeps its records until you uninstall it, and you can export them first (My Moo → Backup & Local OCR → Export & Backup → Export JSON).

## What leaves your phone

Your records, amounts and slips don't. To read slips, OpenJot uses Google ML Kit on the phone, and ML Kit sends Google metrics about its own use, such as your device model. OpenJot can't switch that off. The [privacy policy](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.md#google-ml-kit-metrics) lists exactly what is sent.

Found a step that doesn't match your phone? [Open an issue](https://github.com/trajectonomics/trajectonomics/issues/new/choose) and we'll fix the guide.

Using MeowJot? Read [OpenJot vs MeowJot, side by side](/blog/compare/openjot-vs-meowjot/), then see the [OpenJot page](/openjot/).
