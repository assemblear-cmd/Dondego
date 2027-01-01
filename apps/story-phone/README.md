# DondeGO Stories

An Android app for one phone: the owner's. It publishes the Instagram stories of
`@dondego_santiago` with a link sticker that can be tapped, which Instagram's API
cannot do and the Instagram app can.

How it fits with the rest: [`docs/instagram-poster.md`](../../docs/instagram-poster.md#3-a-story-link-that-can-be-tapped).

## What it does

1. Every hour, whenever the phone is unlocked, and on the *Проверить сейчас*
   button, it asks the site whether a story is waiting.
2. It counts down ten seconds at the top of the screen. *Позже* puts it off for an
   hour.
3. It opens the account's profile, to be sure Instagram has the right account
   open, and then the story editor with the picture.
4. It adds the link sticker, moves it below the poster, tells the site it is about
   to share, and taps *Your story*. This takes about a minute, and *Стоп* ends it.

If something is not where it should be, it stops before anything is public and
sends the site the words that were on Instagram's screen. They are on the site's
admin page, *Stories*.

A phone locked with a code is left alone until it is unlocked.

## Building and installing

Needs JDK 17 or later and the Android SDK. The phone needs Android 13 or later.

```bash
./gradlew :app:testDebugUnitTest :app:assembleRelease
```

Install it over USB:

```bash
adb install -r app/build/outputs/apk/release/app-release.apk
```

Use `adb`. Play Protect blocks an app with access to the screen when it comes from
a browser or a messenger, and Android then also greys out the switch that gives it
that access.

The app is signed with the debug key of the machine that built it. A build from
another machine installs only after the old one is removed.

Then, on the phone:

1. Open the app. *Открыть настройки* leads to the accessibility settings, where
   *DondeGO Сторис* has to be switched on.
2. Open `dondego.cl/admin/stories`, press *Connect a phone*, follow *open it in
   the app* and press *Подключить*.
3. In Instagram, have `dondego_santiago` open.
4. In the phone's battery settings, set the app to *Unrestricted*.

## What it may do

- The service reads and taps only Instagram's windows, and only while it is
  publishing.
- It holds one key, which opens the site's queue of stories and nothing else. It
  does not know Instagram's password. *Disconnect* on the admin page voids the key.
- Tapping in Instagram by machine is not something Instagram's terms allow.

## When Instagram changes a button

The names it looks for are not in the app. They come from the site with every
story, from [`story-phone-ui.ts`](../../src/lib/instagram/story-phone-ui.ts): add
the new name there and deploy.

The order of the steps is in `script/StoryScript.kt`. It knows nothing of Android,
and its tests run against a stand-in for Instagram.
