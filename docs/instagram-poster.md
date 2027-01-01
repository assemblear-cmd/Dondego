# Instagram poster

Mirrors the Telegram channel onto Instagram: every event `@dondego_santiago`
publishes goes out as one feed post and one story, through the official
Instagram API.

- Code: `src/lib/instagram/`
- Runner: `prisma/instagram-post.ts` (`npm run instagram:post`)
- Trigger: `.github/workflows/instagram-poster.yml` — after every Telegram
  poster run, plus a 22:40 UTC catch-up
- Log table: `InstagramPost`; stories waiting for the phone: `StoryDraft`
- What a story shows: [The story](#the-story)
- The way from Instagram to the event: `/ig`, see [From Instagram to the event](#from-instagram-to-the-event)

---

## Setup

### 1. The access token

The account has to be a professional one (Business or Creator), and a Meta app
has to have the Instagram product with *API setup with Instagram login*.

1. Open the app at <https://developers.facebook.com/apps>.
2. *Instagram → API setup with Instagram login → Generate access tokens*.
3. Press *Generate token* next to `dondego_santiago`, sign in, and copy it.

The app can stay in development mode: it only ever posts to its owner's account,
which needs no App Review.

**The token is the account's posting rights.** It lives in a repository secret,
is sent only in a request header, and is never logged. Do not paste it into a
chat, an issue or a commit.

### 2. Repository secrets

*Settings → Secrets and variables → Actions → New repository secret*:

| Secret | Value |
|---|---|
| `DATABASE_URL` | the production connection string — shared with the Telegram poster |
| `INSTAGRAM_USERNAME` | the handle, without the `@` — `dondego_santiago`. The run refuses to post if the token belongs to any other account |
| `INSTAGRAM_ACCESS_TOKEN` | the token from step 1 |

`INSTAGRAM_SESSION_STATE`, from the browser poster this replaced, is no longer
read and can be deleted.

### 3. A story link that can be tapped

Instagram's API publishes no link stickers, so without this step a story carries
the event's address in the picture and nothing in it can be tapped. Only the
Instagram app can add the sticker, and there are two ways to have it done. With
both set up, Storrito does it.

#### With the owner's phone

Free, and the password stays on the phone. Nothing outside the app can leave a
draft in it, so the draft is kept on the site instead:

1. The run publishes the feed post and leaves the story, picture and link, in the
   table `StoryDraft`.
2. The app [DondeGO Stories](../apps/story-phone/README.md) on the phone takes it,
   puts it into Instagram's story editor, adds the link sticker and shares it.
3. The next run looks for the story on the account, through the API, and records
   it.

The phone has eight hours, so a story made at night waits until its owner unlocks
it in the morning. One it does not take, or fails at twice, goes out at the next
run as it does without a phone: with the address in the picture. If the phone got
stuck, that run also fails, so that GitHub mails the owner. One whose event has
begun by then is dropped.

To set it up, install the app as its README says and connect it at
`/admin/stories`. To try it, run the workflow with the mode `rehearse` and the
surface `story`: the phone does everything but the last tap and leaves the story
in the editor.

`/admin/stories` shows what became of each story. When the phone gets stuck it
also shows what was on its screen. If Instagram has renamed a button, add the new
name to `src/lib/instagram/story-phone-ui.ts`.

#### With Storrito

[Storrito](https://storrito.com) runs the Instagram app itself, signed in to the
account.

1. Create an account at <https://storrito.com> and connect `dondego_santiago`
   with the *Storrito Connection*. The *Basic Connection* draws stickers that
   cannot be tapped.
2. Under *API Credentials* create a credential. The token is shown once; the base
   URL is on the same screen.
3. Add two repository secrets:

| Secret | Value |
|---|---|
| `STORRITO_API_URL` | the base URL, `https://….storrito.com` |
| `STORRITO_API_TOKEN` | the token |

4. Run the workflow with the mode `rehearse`. It leaves a draft in the folder
   *DondeGO* of Storrito's gallery, with the sticker on it, and posts nothing.

What it costs and risks, as of December 2026:

- about $0.60 a day: $0.50 for the connection and $0.10 for storage;
- Storrito holds the account's password. Use one that opens nothing else, with
  two-factor authentication on. Changing it cuts Storrito off;
- automating the app is not something Instagram's terms allow. Storrito reports
  no permanent bans, but does report security challenges;
- the connection lapses every 3 to 6 months. The story then goes out with the
  printed address, and the run fails so that GitHub mails the owner.

Removing the two secrets turns it off. The feed post never goes through Storrito.

### 4. Renewing the token

**A token lasts 60 days.** When it runs out the workflow fails with
`Instagram refused the access token`, and GitHub mails the owner. Generate a new
one as in step 1 and update `INSTAGRAM_ACCESS_TOKEN`. Nothing else changes, and
channel posts from the last 30 hours are still picked up.

### 5. Trying it without posting

From the Actions tab, *Run workflow* with a mode:

| Mode | What it does |
|---|---|
| `publish` | the real thing |
| `rehearse` | everything except the call that makes the post public: the token, the hosting and Instagram's reading of the pictures are all exercised |
| `dry-run` | picks the event, writes the caption and the pictures, contacts neither Instagram nor GitHub |

A rehearsal with nothing new to carry over uses the newest channel post, even if
it is on Instagram already.

Locally the same modes are `npm run instagram:post -- --rehearse` and
`-- --dry-run`, with `--out=DIR` to look at the pictures.

---

## What a run does

1. Checks that the token works and belongs to `INSTAGRAM_USERNAME`, and reads
   the account's last 25 posts.
2. Closes the stories earlier runs left for the phone: see
   [With the owner's phone](#with-the-owners-phone).
3. Reads the `TelegramPost` rows from the last 30 hours and the `InstagramPost`
   rows from the last 30 days.
4. Records in `InstagramPost` any of those events the account already carries
   without the log knowing: a caption with the event's short address or its
   ticket link says so. A post put up by hand is therefore not repeated, and is
   listed on `/ig` like the rest.
5. Picks the newest channel post that has not been mirrored and has not already
   started. Nothing to carry over is a normal outcome and exits cleanly.
6. Downloads the event's own poster and fits it, whole and with nothing drawn on
   it, into the shapes Instagram accepts. The story also gets the event's
   address and, when the poster does not say it, its name: see
   [The story](#the-story).
7. Commits the JPEGs to the `instagram-media` branch, because the API takes
   a public URL rather than an upload.
8. Publishes the feed post, then the story: through Storrito or the phone with a
   link sticker when one of them is set up, through the Instagram API otherwise.
9. Writes one `InstagramPost` row naming the surfaces that landed.

**Selection lives in the Telegram poster, not here.** That pipeline already
encodes what "the next poster" means — this weekend first, then by how soon,
nothing repeated inside a week. A second independent selection would put two
different events on the two channels on the same day.

**The poster is never cropped.** A poster is mostly type, and cropping it cuts
the name off the event. One that is taller than 4:5 or wider than 1.91:1 — the
limits of a feed picture — sits on a blurred copy of itself, and so does every
poster in a 1080×1920 story.

**`instagram-media` holds one commit.** Every run replaces it, so pictures never
pile up in the history. Its `vercel.json` turns deployments off for the branch.
The repository has to be public for this to work.

**The Instagram API takes no caption and no link sticker for a story.** Meta's
reference is explicit: "Publishing stickers (i.e., link, poll, location) is not
supported". What a reader needs is therefore written in the picture, unless the
phone or Storrito [publishes it](#3-a-story-link-that-can-be-tapped).

**A story is never sent twice.** When Storrito says it did not post, the plain
story goes out instead. When it does not answer, nobody knows, and nothing more
is sent until someone has looked at the account. The phone tells the site before it
taps *Your story*, and from then on only the account itself says whether the story
is up.

---

## The story

Every story follows the same three rules, whoever or whatever makes it:

1. **The poster is shown whole and untouched.** Words go on the blurred backdrop
   below it, never on it.
2. **The event's link is always there, and leads straight to its own page at the
   seller**, not to its page on DondeGO. With the phone or Storrito, or by hand, it
   is Instagram's link sticker. Otherwise it is the address `dondego.cl/ig/<code>`,
   written under "Entradas e info: link en la bio".
3. **A poster that does not name its event gets the name and the kind of event
   below it**: "El Cascanueces / Ballet".

Whether a poster names its event is decided by reading it
(`src/lib/instagram/poster-text.ts`). Having some text is not enough: Teatro a
Mil prints "Enero 2027" and its own name on the photograph of every play. A
poster passes when most of the title's own words are on it, or when it carries so
much text that it was plainly designed to be read. On 123 posters from the site
this missed none of the 42 that needed a name and wrote 3 names that were
already there or nearly so. A poster that cannot be read gets the name: twice is
better than never.

The kind is the source's own genre when it is a stage form ("Ópera", "Ballet",
"Danza", "Musical", "Circo"…) and the site's category otherwise
(`src/lib/instagram/story-label.ts`). An event filed wrongly on the site is
therefore called wrongly in its story too.

The reader is PaddleOCR on the ONNX runtime. It lives in `tools/poster-ocr` with
its own lockfile, because it weighs 300 MB and only this workflow uses it. To
have it locally:

```bash
npm ci --ignore-scripts --prefix tools/poster-ocr
```

The words are set in PT Serif Bold from `src/lib/instagram/fonts`, so they look
the same on any machine.

---

## From Instagram to the event

**Every link opens the event's own page at the seller**, never its page on
DondeGO. Only an event that is sold on DondeGO itself opens here.

Instagram makes no link in a caption clickable, so the way to an event is the one
link in the profile:

- **`/ig`** lists what the account posted in the last 30 days, in the account's
  own order, with events that are over below the rest. Each poster opens the
  event at its seller.
- **`/ig/<code>`** is the short address a caption prints, for whoever types it,
  and goes to the same place. The code is the last six characters of the event's
  id. One that names nothing leads to `/ig`.

The profile's link is set once, by hand, in the app: *Edit profile → Links → Add
external link*:

```
https://dondego.cl/ig?utm_source=instagram&utm_medium=social&utm_campaign=bio
```

The tags are how Google Analytics tells these visits apart. A short address goes
past the site without loading a page, so Analytics does not see those visits.

## When it breaks

The run log names the event, the surface and Instagram's own explanation. The
`instagram-poster-run` artifact holds the pictures it tried to publish.

| Symptom | Cause | Fix |
|---|---|---|
| `Instagram refused the access token` | 60 days are up, or the password changed | generate a new token, update the secret |
| `The access token belongs to @…` | the token was generated for another account | generate it for `INSTAGRAM_USERNAME` |
| `GitHub refused …: HTTP 403` | the workflow lost `contents: write`, or a branch rule covers `instagram-media` | restore the permission, exempt the branch |
| `The hosted picture is not publicly readable` | the repository was made private | host the pictures somewhere public (`src/lib/instagram/hosting.ts`) |
| `feed failed: …` | Instagram refused the post; nothing was recorded | the next run tries the same event again |
| `story failed: …` | the feed post is up, the story is not | run the workflow by hand with surface `story` |
| `story has no link sticker: …` | Storrito could not post it, usually because Instagram signed it out; the plain story went out | connect the account again in Storrito |
| `The phone could not post …` | the message says what it was waiting for; the plain story went out | look at `/admin/stories`; for a renamed button, `src/lib/instagram/story-phone-ui.ts` |
| `The phone shared …, but it is not on the account` | Instagram did not finish the upload; the plain story went out | open Instagram on the phone and delete the unfinished story, if it shows one |
| `The phone has not called for a day` | it is off, or Android has switched off the app's access | open the app on the phone; it says what is missing |
| `story may be up all the same` | Storrito did not answer | look at the account; if the story is missing, run the workflow with surface `story` |
| `The poster could not be read` | `tools/poster-ocr` is not installed or crashed | the story went out with the name on it; see the *Install the poster reader* step |
| `… was passed over` | the event's poster could not be downloaded | nothing, unless it happens to every event |
