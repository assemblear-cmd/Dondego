# Instagram poster

Mirrors the Telegram channel onto Instagram: whatever `@dondego_santiago` last
published goes out as one square feed post and one story.

- Code: `src/lib/instagram/`
- Runners: `prisma/instagram-post.ts`, `prisma/instagram-login.ts`
- Trigger: `.github/workflows/instagram-poster.yml` — after every Telegram
  poster run, plus a 22:40 UTC nightly catch-up. One post a day gets through
- Log table: `InstagramPost`

---

## What this is

Assisted publishing, not a bot: it puts out the account's own content — the same
events the channel already publishes — on the owner's behalf, by reproducing the
steps the owner would otherwise take by hand. Their browser, their session,
their pace. Nothing is posted that the owner has not already published on the
channel, and nothing is farmed, followed, liked or scraped.

Two things the owner should know:

1. **Instagram offers no posting API for a personal or creator account**, and
   its terms do not provide for driving the web UI either. In practice the
   account can be rate-limited or challenged if its activity looks mechanical —
   which is what the pacing below exists to avoid, and why one post a day is
   deliberately conservative. The supported alternative is the Graph API, which
   requires converting the account to a Business account linked to a Facebook
   Page; this job exists because that conversion was not wanted.
2. **The saved session is the account.** `INSTAGRAM_SESSION_STATE` holds the
   login cookies. Anyone holding them is signed in as the account, with no
   password and no 2FA prompt. It lives in a repository secret and in
   git-ignored local files, is never logged, and never appears in an error
   message.

---

## Setup

### 1. Capture a login

On a normal machine, on the network the account normally uses:

```bash
npm run instagram:login
```

A browser window opens. Sign in by hand — password, 2FA, "this was me",
whatever Instagram asks. The script waits for the login to land on the feed and
then writes two files:

| File | For |
|---|---|
| `.instagram-session.json` | local runs — point `INSTAGRAM_SESSION_FILE` at it |
| `.instagram-session.b64` | the CI secret — paste its contents into `INSTAGRAM_SESSION_STATE` |

Both are git-ignored. Do not commit them, do not paste them anywhere else.

### 2. Put the values where they are read from

Two places, depending on which one runs the poster.

**GitHub Actions** — repository secrets, at
*Settings → Secrets and variables → Actions → New repository secret*:

| Secret | Value |
|---|---|
| `DATABASE_URL` | the production connection string — already set for the Telegram poster, nothing to do |
| `INSTAGRAM_USERNAME` | the handle, without the `@` — `dondego_santiago`. It is also what the cards and the caption sign themselves with, so a wrong value ships artwork pointing at another account |
| `INSTAGRAM_SESSION_STATE` | the whole contents of `.instagram-session.b64`, one line |

**Your own machine** — `.env` in the project root (git-ignored, and the runners
load it themselves):

```dotenv
INSTAGRAM_USERNAME="dondego_santiago"
INSTAGRAM_SESSION_FILE=".instagram-session.json"
```

Use `INSTAGRAM_SESSION_FILE` locally and `INSTAGRAM_SESSION_STATE` in CI — the
file is easier to replace after a re-login, the base64 is what a secret can
hold. Either is accepted in either place; if both are set, the inline state wins.

The run refuses to post if the session turns out to belong to a different
account than `INSTAGRAM_USERNAME`.

### 3. Push the schema

The mirror's memory is a new table, `InstagramPost`
(`prisma/migrations/20260820011500_instagram_post/`). It has to exist in the
target database before the first run, or every run fails on the read.

### 4. Try it without posting

```bash
npm run instagram:post -- --dry-run      # picks the event, prints the caption, opens nothing
npm run instagram:post -- --render-only  # also renders the two images (no login needed)
npm run instagram:post -- --check        # confirms the saved session still signs in
```

---

## What a run does

1. Stops right there if Instagram has already had a post today — Santiago's
   day, not UTC's. The channel triggers this four times a day and only the
   first of them publishes; the rest never open a browser.
2. Reads the `TelegramPost` rows from the last 30 hours and the `InstagramPost`
   rows from the last 30 days.
3. Picks the newest channel post that has not been mirrored, has not already
   started, and is inside the window. Nothing to carry over is the normal
   outcome and exits cleanly.
4. Loads the event back out of `Show`/`Event` and builds the caption and the
   story wording from the same facts the channel post used.
5. Downloads the poster and renders two JPEGs — 1080×1080 for the feed,
   1080×1920 for the story — as HTML screenshotted by the same browser.
6. Opens Instagram with the saved session, confirms it is signed in as the right
   account, and publishes: feed post first, then a pause, then the story.
7. Writes one `InstagramPost` row naming the surfaces that actually landed.

**Selection lives in the Telegram poster, not here.** That pipeline already
encodes what "the next poster" means — this weekend first, then by how soon,
nothing repeated inside a week. A second independent selection would put two
different events on the two channels on the same day.

**The cards are composed, not cropped.** A scraped poster is whatever shape the
venue uploaded. Rendering a finished frame at the exact size Instagram accepts
means the run never has to drive Instagram's cropper, which is the most fragile
control in the flow. The poster is shown whole (`object-fit: contain`) over a
blurred copy of itself, because a poster is mostly type and cropping it cuts the
name off the event.

**Only what landed is recorded, and landing is checked against the profile.**
After a feed post the run reloads the account's grid and looks for a post that
was not there before; the toast is a fallback, not the proof. A surface that
cannot be confirmed is deliberately *not* recorded, so the next run is free to
try it again — repeating a post that did go out is a nuisance, silently never
posting is the failure that hides. This is not hypothetical: on 2026-08-25 a
run reported `posted: feed` and wrote its row while the account gained nothing,
because a closed dialog was being read as confirmation.

## Pacing

`src/lib/instagram/human.ts` is the part that makes the automation move like a
person, because the alternative — filling a caption in one paste, clicking
dead-centre on every button, finishing in under a second — is the easiest thing
in the world to spot.

- Keystrokes are typed one at a time, with per-character delays drawn from a
  bell curve, extra beats at spaces and punctuation, and occasional pauses to
  think.
- The cursor travels along a Bézier arc with per-step noise, settles, and clicks
  off-centre, with a realistic button-press duration.
- Screens are read before they are acted on, proportionally to how much text
  they carry.
- The feed post and the story are separated by 25–70 seconds.
- A chained run waits 2–12 minutes after the channel posts, and the nightly
  catch-up starts at a random point inside the half hour after it fires, so
  neither lands on the same second twice.
- The browser runs **headed under Xvfb**, not headless: headless is the single
  easiest signal to read. `navigator.webdriver`, the plugin list, the language
  list and the automation launch flag are all corrected too.

All of the timing is a pure function over a seeded RNG, so `--seed=N` replays a
run's exact rhythm and the distributions are unit-tested without a browser.

## When it breaks

Instagram's DOM changes without notice. Every control is looked up through a
*list* of candidate selectors in `src/lib/instagram/publish.ts` — Spanish labels
first, since the account is Chilean — and a step that matches none of them fails
with the name of the control and every selector it tried.

The workflow uploads an `instagram-poster-run` artifact on every run: the
rendered cards, plus a screenshot and a text dump of the page at the moment a
step gave up. Start there.

| Symptom | Cause | Fix |
|---|---|---|
| `redirected to the login page` | the session expired, or the password changed | `npm run instagram:login`, update the secret |
| `raised a login challenge` | Instagram wants the account holder | clear it in a normal browser, then re-capture |
| `not as @handle` | the secret holds another account's session | re-capture from the right account |
| `Could not find the "…" control` | the UI changed | add the new selector to the list in `publish.ts` |
| `nothing new appeared on the account` | the flow finished but the grid did not change | look at the profile; if it really did post, the next run will repeat it once |
