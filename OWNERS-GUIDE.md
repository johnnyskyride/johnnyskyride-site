# johnnyskyride.com — Owner's Guide

Written Nov 1, 2026. Last verified against the live setup on Nov 1, 2026 (repo, Supabase, Stripe, domain records).
This guide is for Johnny, or for anyone he hires. It is plain English. It contains **no passwords, keys or customer details**, and it never should, because this repository is **public**.

---

## 1. Map of everything

| Piece | Where it lives | Account |
|---|---|---|
| Website code | GitHub repo `johnnyskyride/johnnyskyride-site`, branch `main` | GitHub user `johnnyskyride` |
| Hosting | GitHub Pages (publishes `main` automatically, free) | same GitHub account |
| Domain `johnnyskyride.com` | Registered at **GoDaddy**; DNS also at GoDaddy (nameservers `ns43/ns44.domaincontrol.com`). The `CNAME` file in the repo tells GitHub Pages to use this domain. | GoDaddy account (check which login) |
| Database, member logins, posts, comments | Supabase project `wsrzkxmwufwceqqbstrj` (org "johnnyskyride", **Free plan**) | johnnyskyride@outlook.com (check) |
| Download files | Supabase Storage bucket `store-private` (private) | same |
| Delivery robot | Supabase Edge Function `store-fulfill` | same |
| Payments | Stripe live account `acct_1U8ZimRyFwX44bse` (Payment Links) | johnnyskyride@outlook.com (check) |
| Delivery emails | Resend (sends from `notify@johnnyskyride.com`) | check which login owns the Resend account |
| SkyForge on itch.io | johnnyskyride.itch.io | itch.io account |

The site owner is **johnnyskyride@outlook.com**, and that must stay the **only** owner everywhere.

### Supabase at a glance
- **Tables:** `releases`, `store_products`, `orders`, `members`, `posts`, `post_likes`, `comments`, `comment_likes`, `articles`, `article_comments`, `gallery`, `notifications`, `site_settings`, `bot_emails`, `app_secrets`.
- **Storage buckets:** `media` (public: images/audio shown on the site), `releases` (private), `store-private` (private: paid downloads).
- **Edge Functions:** `store-fulfill` (Stripe calls it after a purchase; it emails the buyer download links), `store-admin` (owner-only store helper), `notify` (sends site notification emails). Functions named `tmp-...` are leftover one-time upload helpers; they are harmless and can be deleted in the dashboard (Edge Functions → function → Delete).
- **Scheduled job (cron):** `release-scheduled`, runs every minute (`select public.release_scheduled()`), handles timed releases.
- **Secret names (values never written down here):** function secrets `RESEND_API_KEY`, `NOTIFY_FROM` (optional), plus Supabase's built-in `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`; database table `app_secrets` holds `stripe_whsec_store` (the Stripe webhook signing secret).

### Stripe at a glance
- Webhook endpoint "johnnyskyride.com store delivery" → `https://wsrzkxmwufwceqqbstrj.supabase.co/functions/v1/store-fulfill`, events `checkout.session.completed` and `checkout.session.async_payment_succeeded`.
- A second webhook "Grok automations" points at grok.com. If you stop using Grok, you can disable it.
- Every product (each $2 single, SkyForge $26, SkyForge Mobile $9.99 and its sale link) is a **Payment Link**. The Buy buttons on the site are just links to them.

---

## 2. How the site is built

- `index.html` is the whole site (all sections, styles and code in one file).
- After editing it, run `python3 tools/build-pages.py`. It copies `index.html` into each section's page so link previews work: `music/`, `collections/`, `imagery/`, `articles/`, `members/`, `sessions/`, the store pages `store/`, `store/skyforge/`, `store/skyforge-mobile/`, `store/sessions/`, one `music/<slug>/` page per live song (plus `assets/og/<slug>.jpg`), and the Pay Me To Exist share page `exist/` (plus `assets/og/exist.jpg`). It also writes `robots.txt` (allow everything, points at the sitemap) and `sitemap.xml` (home, the section pages except `/members/`, every live `/music/<slug>/` song page and every `/store/<product>/` page; share stubs under `/p/`, `/c/`, `/ac/` are deliberately left out because they are `noindex`). Commit both files with the rest, so each new release lands in the sitemap as soon as you rebuild. It needs Python with Pillow (`pip install pillow`) and internet access to read live releases from Supabase. Commit `index.html` **together with** all those generated files. The keycaps theme (`assets/theme-keycaps.css`) is linked from `index.html` and is copied into those generated pages; see **Site theme** below.
- **Fast images (sized copies).** `build-pages.py` also makes smaller WebP copies of the site's pictures in `assets/s/` (widths 160/540/720/1080/1600, never larger than the original) and lists them in the `<script type="application/json" id="jsr-sized">` block in `index.html`. Phones then download a copy that fits the screen (sharp on 3x screens) instead of the full-size file. Originals in `assets/` are never changed, and buyers' downloads (the private store bucket) aren't touched. Rules:
  - A picture in `index.html` gets copies when its `<img>` has `data-sz="<display width>"` (for example `data-sz="180px"` on song covers). The script fills in `srcset`/`sizes` itself. Home tiles use `data-bg="/assets/<file>"`.
  - The **Featured** and **Music** Home tiles are written into the HTML at build time (same rule as the page's code, pins included), so the right song shows instantly. Home also preloads the Featured picture.
  - The **Board** tile on Home previews your newest post: it skips blank lines, divider lines (`---`) and bare link lines, then shows the first three lines.
  - **Live release covers** (private `releases` bucket) get public copies `assets/s/rel-<slug>-<hash>-<width>.webp` only once the song is live, because the script reads releases with the public key. A scheduled song never gets a copy early. Until you rebuild after a release, its cover still loads from storage the old way (just slower).
  - Board and Imagery photos uploaded through the site (Supabase `media` bucket) are resized on the fly by Supabase Image Transformations (`/storage/v1/render/image/...?width=...&resize=contain`). If that ever stops working, the page falls back to the original photo by itself.
  - Live timed releases are also written into the Music list and the right-hand Music card at build time (between `<!-- jsr:rel:... -->` markers), so the songs below don't jump down after load. The page swaps each one in place for its working Play button, and removes one that is no longer a live release.
  - Pictures in hidden sections load only when that section is opened (`loading="lazy"`). The Collections grid (video posters) is built the first time Collections opens.
- `tools/build-shares.py` makes the share-preview pages in `/p/` (posts), `/c/` (comments), `/ac/` (article comments) and images in `/share/`. You never run this yourself: the GitHub Action `.github/workflows/share-pages.yml` runs it every ~5 minutes and commits "share pages: update previews".
- `thanks.html`, `404.html`, icons and `assets/` (images) are plain files.
- **Games (name tile, Bunny Skyride, Donkey Dash).** Clicking (or pressing Enter on) your name tile at the bottom of the side menu opens the games pop-up. On phones the side menu is hidden, so it opens two other ways on the Home page: the round avatar button on the right of the "Pay Me To Exist ↗" pill row (same picture as the name tile, phones only), or tapping the "Johnny Skyride" heading. It opens on a game picker: swipe left and right through the game cards (or use the ‹ › arrows or the Left/Right keys) and tap a card (or press Enter) to play. The picker starts on the last game that browser played (`localStorage` key `jsr-games-last`). Inside a game, the ‹ button goes back to the picker; Esc or × closes. The code is one self-contained file, `assets/name-game.js`, that loads only the first time someone opens the games (so page load isn't affected); the opener is the "Name tile games" block in `index.html`. Each game keeps each visitor's own best in that browser (Bunny: `jsr-name-game-best`, Donkey Dash: `jsr-donkey-dash-best`). The BEST line under the score shows that game's #1 Top 10 score and the holder's name when it fits (for example `BEST 42 · Johnny`); if the board is empty or can't be reached it falls back to the local best. Mid-run, BEST ticks up to the current score once the player beats #1, and "New best!" on game over means they beat that #1 score (or their local best, when the board is empty or offline). To remove the games, delete that block, the `id="name-tile"` attributes, the `#m-game` button (and its `.exist-row` wrapper and CSS) and `assets/name-game.js`.
- **Bunny Skyride.** A small Flappy-style game: a drawn white rabbit with little dark sunglasses (no image file) flies through gaps in blue waveform bars (tap, click or Space to flap).
- **Bunny Skyride levels.** Every 10 points is a new level (a "Level N" banner flashes and a LEVEL readout sits under the score). Per level: scroll speed +8% (capped at x1.6), gap 8px narrower (never under 128px, starts at 168), bar spacing 5px tighter (never under 190px, starts at 215), and the gap may drift a little less from bar to bar (150px down to 100px). The caps are reached at level 8. The numbers live in `ramp()` inside `makeBunny()` in `assets/name-game.js`.
- **Donkey Dash.** You drive Donkey (your 2002 Mercury Grand Marquis, drawn top-down in champagne silver, with the sunflower and a flickering candle visible on the dash) down a two-lane Coastal Bend road: the seawall and the bay with boats and piers on the left, palms and beach cottages on the right (swapped on Dec 9, 2026 to match the drive south from Rockport; the road and gameplay didn't move). Steer by dragging anywhere on the game with one thumb (the car follows your finger sideways), or hold Left/Right or A/D on a keyboard. Tap, Space or an arrow key starts a run. Dodge potholes, traffic cones and seagulls that fly across the road; one hit ends the run ("Pothole!", "Cone!" or "Seagull!"). Sunflowers on the road are worth +25. Score = metres driven + sunflower bonus. Speed starts at 40 MPH and ramps up steadily to about 99 MPH after roughly 70 seconds, and obstacles come closer together as it speeds up. Every 500 m a banner names the next town (Aransas Pass, Ingleside, Portland, Corpus Christi, Port Aransas, Rockport, then round again). The numbers (`S0`, `SMAX`, `ACC`, `BONUS`, the row spacing in `step()`) are at the top of `makeDonkey()` in `assets/name-game.js`. Everything is drawn in code (no image files) and pre-drawn once into sprites so it stays smooth on phones.
- **Game Top 10s (Supabase).** Each game has its own Top 10. Anyone can play, but only signed-in members can get on a Top 10, and always under their own member profile name (your owner account shows as ×ＭΛＮ×ｂΞｉｎｇ×). Table `public.game_scores` (`id`, `name` 1-16 chars, `score` 1-99999, `created_at`, `user_id` = the member's account, empty for old unmatched rows, `game` = the game's id such as `bunny-skyride` or `donkey-dash`; rows from before Dec 9, 2026 are all `bunny-skyride`). Row level security is on and the public (anon key) can read only each game's current top 10 rows (policy "public reads top 10", using the helper `game_scores_top_ids()`), and only the `id`, `name`, `score`, `created_at` and `game` columns, not `user_id`; nobody can insert, update or delete through the API. Scores go in only through the `submit_game_score(p_score, p_game)` function (a call without `p_game` counts as Bunny Skyride), which signed-in members can call (signed-out visitors get "permission denied"; a call with no signed-in user raises `sign_in_required`). It only accepts games on its list (`invalid_game` otherwise) and each game's score cap (Bunny 500, Donkey Dash 99999). It looks up the member's profile name in `members` by their sign-in email (or their handle if the name is blank), cleans it and clips it to 16 characters (`profile_required` if there is no profile), applies a short profanity list, and rate-limits to 3 submissions per member per minute and 30 per minute overall (across all games). It sends no email and triggers no notifications. After a game over that would make that game's top 10 (or when its board has fewer than 10 entries), a signed-in member sees "Top 10 score! Saving as <profile name>" with Save and Skip, with no editable name box. A guest sees "Sign in or create a profile to get on the Top 10" with "Sign in / Join" (opens the site's Become a member pop-up) and Skip. The guest's run is kept in that browser tab, per game (`sessionStorage` keys `jsr-name-game-pending` for Bunny and `jsr-donkey-dash-pending` for Donkey Dash, 30 minutes), so if they reopen the games in the same tab after signing in, it goes straight to that game and offers to save the run. A client-side game can't be made cheat-proof; the caps and rate limits just keep it tame. If Supabase can't be reached, the board is simply hidden and BEST falls back to the local best. The SQL is saved in `tools/game_scores.sql` (last change: migration `game_scores_per_game`).
  - *Remove or clear a score:* Supabase dashboard, Table Editor, `game_scores`, select the row(s), Delete (the dashboard bypasses the row security). Or in the SQL editor: `delete from public.game_scores where id = 123;` to remove one, `delete from public.game_scores where game = 'donkey-dash';` to wipe one game's board. To change the profanity list, edit the `array[...]` in `submit_game_score`.
  - *Add a new game:* (1) In `assets/name-game.js`, write a `makeYourGame()` function next to `makeBunny()` / `makeDonkey()` that returns an object with: `id` (lowercase letters, digits and dashes, e.g. `bot-says`), `title`, `hint` (short text in the game bar), `tagline` (picker card), `aria`, `bestKey` and `pendingKey` (new unique storage keys), `ready` (two lines for the start screen), and the functions `reset`, `step(dt)`, `scene()` (draws the game, the shared code draws the score, BEST, Top 10 and messages on top), `thumb()` (draws the picker card picture) and `sub()` (the small line under BEST). Optional: `begin`, `press` (tap/Space action), `down/move/up` (drag), `key(key, isDown)`, `crash`, `overTitle`, `fmt` (score format), `boardY`. A game calls `die()` to end a run, sets `score`, and calls `banner(text)` for a flash message. (2) Add it to the `GAMES.push(...)` line; the picker card, dots and its own Top 10 appear automatically. (3) In Supabase, add a line for its id and score cap to the `case` list in `submit_game_score` (and to `tools/game_scores.sql`); until then its saves are refused with `invalid_game`.
- The old blue **Post** key in the side menu (owner only) was removed; post from the composer at the top of the Board page.

### Recipe 2a: edit on github.com with no tools
1. Sign in to github.com, open the repo, click `index.html`, click the pencil (Edit).
2. Use Ctrl+F to find the text, change it, click **Commit changes** (to `main`).
3. The site updates in 1–3 minutes.
4. **Catch:** the section pages (e.g. `/store/skyforge/`) won't get the change until `build-pages.py` runs. The homepage and in-site navigation show it right away; only direct links to section pages and preview cards lag. No GitHub Action runs `build-pages.py` today. A freelancer can either run it once (`python3 tools/build-pages.py`, then commit) or add a small Action that runs it on every push to `index.html`.

---

## 3. The Store

How a sale works:
1. Buyer clicks Buy → Stripe Payment Link → pays (tax included).
2. Stripe calls `store-fulfill`. It checks Stripe's signature, finds the `store_products` row whose `payment_link` matches, records the sale in `orders`, and emails the buyer through Resend with download links that **work once and expire in 7 days**. Files come from the `store-private` bucket. Each link looks like `https://johnnyskyride.com/dl/?t=…`; the page there (file `dl/index.html`) asks the `dl` edge function to use up the link and hand over a 5-minute file link. Opening the page doesn't use the link up; only tapping Download does. Links live in the `download_tokens` table (`used_at` shows when one was used).
3. Buyer is sent back to the site with a thank-you banner.

Store rows (`store_products`, column `item`): twelve $2 singles, `skyforge`, `skyforge-mobile`, `skyforge-mobile-sale`. The `skyforge` row delivers **two files**: `skyforge/SkyForge-VST3.zip` and `skyforge-mobile/SkyForge-Mobile.apk` (the Android app is included). Music singles also get a 320 kbps MP3 when the download is FLAC.

### Recipe 3a: swap the SkyForge Mobile APK
1. Supabase dashboard → Storage → `store-private` → folder `skyforge-mobile`.
2. Download the current `SkyForge-Mobile.apk` first as a backup.
3. Upload the new file with the **exact same name** `SkyForge-Mobile.apk`, choosing replace/overwrite (or delete the old one, then upload).
4. Edit `index.html` on GitHub: find `Installs as an APK (version` and change the version number.
5. Run the build (Recipe 2a, point 4). Both SkyForge Mobile and SkyForge buyers now get the new APK.
6. **Tell the in-app updater about it** (otherwise phones never see the new build): Supabase → SQL Editor, run the "Publish a new app release" snippet under *Update codes* below with the new version name and versionCode.
7. The public `skyforge-feed` `version.json` is separate. Until it is retired, update it there too if the app still reads it.

### Recipe 3b: swap the SkyForge VST3 zip
1. Same as 3a steps 1–3, folder `skyforge`, file name `SkyForge-VST3.zip` (download the old one first as a backup).
2. **EVERY VST3 zip swap must also update the `app_releases` row for `skyforge-vst3` (version + versionCode + sha256)**, or the plugin's updater will offer the wrong version or reject the file. Get the SHA-256 on Windows with `certutil -hashfile SkyForge-VST3.zip SHA256` (or `sha256sum` on Mac/Linux) and run the "Publish a new VST3 release" snippet under *Update codes*.

### Recipe 3c: change a price
1. Stripe → Payment Links → **Create** a new link for the product at the new price (keep "tax included" the same as the old one). Stripe prices can't be edited in place.
2. Supabase → Table Editor → `store_products` → the product's row → put the new link's ID (`plink_...`) in `payment_link`. *Without this, buyers pay but get no email.* (For a temporary sale, add a new row instead, like `skyforge-mobile-sale`.)
3. Edit `index.html`: replace the old `https://buy.stripe.com/...` URL and the price text (e.g. `Buy $26`).
4. Run the build. Then in Stripe, deactivate the old link (3e) after a day.

### Recipe 3d: add a new single / timed release
- Releases are rows in the `releases` table: `slug`, `release_at` (when it goes live), `section` (`solo` or `band`), and `data` (title, meta, cover, price, buy_url, links, spotify; the old `preview` key is no longer used). The site checks every 60 seconds and shows a release once its time passes; the "Solo singles" count updates itself.
- Easiest: in Table Editor, duplicate an existing row (e.g. `oceans-deep`) and change the values. The cover file goes in the private `releases` bucket under `<slug>/` (e.g. `yakoke/cover.jpg`); it stays unreadable until `release_at`. The Play button's 30-second preview clip goes in `assets/previews/` (see **Song previews** below).
- **Share page (after it goes live):** every live song has its own link, `johnnyskyride.com/music/<slug>/`, with its title ("Song — Artist") and cover on X/Facebook/iMessage previews. **After a release goes live, run `python3 tools/build-pages.py` and commit to create its share page** (it also writes the card image `assets/og/<slug>.jpg`, the fast sized cover copies in `assets/s/`, updates the Home Featured/Music tiles, and refreshes the /music/ description). The script reads releases with the site's public key, so it only ever sees songs that are already live; a scheduled song can't get a page early. Until you rebuild, `/music/<slug>/` still works for visitors (404.html forwards to the song) but has no song preview card.
- Each song card on the Music page has a ↗ Share button (share sheet on phones, copy link on desktop).
- The thank-you page (`thanks.html?track=<slug>`) looks the song up by slug, so new singles show their title and cover there automatically; set the Payment Link's after-payment redirect to `https://johnnyskyride.com/thanks.html?track=<slug>`.
- To sell it: make a $2 Payment Link in Stripe, upload the audio to the private bucket (check an existing single's `file_path` for the folder), and add a `store_products` row copying an existing single (kind, title, artist, payment_link, file_path, download_name, release_slug).
- **Board post:** when the single goes live, post an #outnow announcement on the Board. Going forward, do not include a black heart (🖤) in release Board posts. Leave existing Board posts unchanged.

### Album: White Devil Days (sold as one product, $9.99)
- **What it is:** a hard-coded album card in the **Albums** tab on the Music page (third tab, after Johnny Skyride and Johnny & The Bots; `<div id="sub-albums">` in `index.html`, switched by `setSub()` like the other two tabs). Future albums go in the same tab as another `<div class="song" ... data-album="N">` card. **Rule: the Johnny Skyride and Johnny & The Bots tabs are singles only; albums appear only in the Albums tab.** It is enforced three ways: `build-pages.py` stops with an error if a `data-album` card is outside `#sub-albums` (or a non-album card is inside it), CSS hides any `data-album` card inside the two artist tabs, and a timed release row whose `data` has `"kind": "album"` is placed in the Albums tab (not counted in the singles counts) by both the page and the build. Its card is (`<div class="song" id="song-white-devil-days-album" data-released=... data-featured="1" data-album="14" data-tilesub="album · 14 tracks">` in `index.html`). It is not a row in the `releases` table. Its share page is `johnnyskyride.com/music/white-devil-days-album/` (made by `python3 tools/build-pages.py`, which also adds it to `sitemap.xml`).
- **Pinned on Home:** `data-featured="1"` keeps it in the Home Featured tile even when a newer single goes live. Remove that attribute to let the newest release take the tile back (the Music tile then shows the newest single either way). Run the build and commit.
- **Tracklist (order = the "Skyride" YouTube Music playlist):** 1 Owl Knight, 2 A-Bunny, 3 For Shore, 4 Slow Bum, 5 Under Hoof, 6 Waste Bin, 7 Oceans Deep, 8 Den Of Pires, 9 Church Witch, 10 DadFunk (World 8-4), 11 Yakoke, 12 White Devil Days, 13 Cupid's Clips (The Archer), 14 Chill Launch. 55:52 total. Each row links to the song's own page and its ▶ button presses that song's Play button.
- **Live since:** Dec 8, 2026. The Home tiles only show an item whose release time has passed, and a plain date counts as noon Central; a full timestamp like the one on the album card is used exactly as written.
- **Selling it:** Stripe Payment Link "White Devil Days (Album)" at $9.99 (tax code txcd_10401100, automatic tax off, managed payments off), after-payment redirect `https://johnnyskyride.com/thanks.html?track=white-devil-days-album`. The Buy button in the album card (`id="wdd-album-buy"`) is that link (`https://buy.stripe.com/8x2aEZ2T0g80a0OfdG4ow0q`, `plink_1UkKGtRyFwX44bseOoIqfSTu`, product `prod_Vls0fxM2PZ8TBx`, price `price_1UkKGjRyFwX44bsebDxpdNqX`).
- **Email:** `store-fulfill` (version 13) lists a track-per-line link list when an order has more than 2 files (albums); other products' emails are unchanged.
- **Delivery:** `store_products` row `white-devil-days-album` (kind `music`, `files` = 14 entries). Files are 320 kbps MP3s (about 140 MB total, largest 15 MB, cover art embedded, ID3 tags) in `store-private` under `music/white-devil-days-album/NN-title.mp3`. The buyer gets one email with 14 single-use links that expire in 7 days (same `dl` flow as singles).
- **Why MP3 only:** Supabase Free allows 50 MB per file and 1 GB of storage; the 24-bit masters (887 MB) and any ZIP don't fit. If the plan is upgraded, add a lossless FLAC/ZIP by adding entries to `files` (see Recipe for a-bunny / under-hoof which already have two files).
- **The $2 singles still deliver the old (pre-master) files.** Only the album has the remasters.
- **Change the price:** make a new Payment Link (Recipe 3e-style: prices can't be edited), put its `plink_` id in `store_products.payment_link`, change the Buy URL and the two "$9.99" texts in the album card, run the build, deactivate the old link a day later.
- **Replace a track later:** upload the new MP3 over the same path in `store-private` (same file name) and nothing else changes.
- Source masters and the encoded MP3s are kept in `/workspace/white-devil-days-album/` on the bot's box (`source/`, `mp3/`); the Drive folder `1toVGaX-DuLl_pxBdIXulLdkjx6GWlZIz` has the WAV masters. The one-time upload helper function `tmp-wdd-album-upload` is disabled (returns 410) and can be deleted in the dashboard.

### Song previews (the Play buttons)
- **Every song on the site plays a 30-second preview clip in the site's mini player, never a full-length song.** There are 14 songs (all on the White Devil Days album), and each has a clip at `/assets/previews/<slug>.mp3`: a 128 kbps stereo MP3 (about 480 KB) cut from the remastered album masters, from 0:00, except Den Of Pires, which starts at 1:00, with a 0.6-second fade at the end.
- **Where Play is:** the Play button on each song card (Music page and each `/music/<slug>/` song page), the ▶ buttons in the album tracklist, and the right-hand Music list on desktop. All of them go through `playTrack()` in `index.html`. The pre-built Play buttons of the timed releases also work from the first paint, before the live release list loads.
- **How the song is found:** `playTrack()` looks up the song's slug from the card (`id="song-<slug>"` or `data-release`), then the title in `PREVIEW_CLIPS` (just above `playTrack()`), then the page URL `/music/<slug>/`. If the slug has a clip, the clip plays in the mini player's own audio tag. A song with no clip falls back to its Spotify embed if it has a Spotify id; a local audio file that is not one of the `/assets/previews/` clips is never played (it stops instead).
- **New single:** cut a 30-second clip (`ffmpeg -ss <start> -t 30 -i master -vn -map_metadata -1 -af afade=t=out:st=29.4:d=0.6 -ac 2 -ar 44100 -b:a 128k assets/previews/<slug>.mp3`), add `"Title":"<slug>"` to `PREVIEW_CLIPS`, run `python3 tools/build-pages.py`, commit. **Do not upload preview audio to the `releases` bucket**: the old `preview` field in release rows is no longer used and has been removed from every row.
- **Old previews deleted (Dec 8, 2026):** the 8 old `preview.mp3` files in the private `releases` bucket (chill-launch, cupids-clips, white-devil-days, dadfunk, yakoke, church-witch, oceans-deep, den-of-pires) were deleted, and the `preview` key was removed from those 8 `releases` rows. Two of them (Chill Launch 6:05, Cupid's Clips 3:57) were full-length songs. Copies are kept only on the bot's box in `/workspace/song-previews/old-bucket/`. The `releases` bucket now holds only the 8 cover images. The paid download files in `store-private` were not touched.
- The mini player's close button also stops the audio, and the player says "30-second preview" under the title when a clip plays.

### Recipe 3e: turn off a payment link
Stripe → Payment Links → open the link → **Deactivate**. Anyone clicking it sees "no longer available." Nothing on the site breaks, but remove the button.

### Recipe 3f: a buyer says no email arrived
1. Ask them to check spam.
2. Supabase → `orders` table: find the order by time. `status`, `buyer_emailed_at` and `error` tell you what happened.
3. Stripe → Developers → Webhooks → store delivery endpoint → recent deliveries: was it sent and did it get 200?
4. Resend dashboard → Emails/Logs: was it sent or bounced?
5. Resend: in Stripe's webhook view, click **Resend** on that event. If the order already shows emailed, the function may not send twice (check this). Fallback: issue a fresh link (see "Reissue a download link" below) and email it yourself from johnnyskyride@outlook.com.

---

### Reissue a download link

If a buyer's link was used up or expired, make a new one. Supabase → SQL Editor, paste, change the file path, name and label to the file they need, then Run:

```sql
insert into public.download_tokens (token, session_id, item, file_path, download_name, label)
values (
  replace(replace(rtrim(encode(gen_random_bytes(24), 'base64'), '='), '+', '-'), '/', '_'),
  'manual',                                   -- or the buyer's checkout session id from `orders`
  'skyforge-mobile',                          -- item
  'skyforge-mobile/SkyForge-Mobile.apk',      -- file path in store-private
  'SkyForge-Mobile.apk',                      -- file name the buyer gets
  'SkyForge Mobile (Android APK)'             -- button label
)
returning 'https://johnnyskyride.com/dl/?t=' || token as link;
```

Copy the `link` it returns and email it. It works once and expires in 7 days. To see the file paths a product uses: `select item, file_path, files from store_products;`

Limit: single-use stops a forwarded email from working, but a buyer who downloads once can still share the file itself. Nothing on a website can prevent that.

### Update codes (SkyForge Mobile and SkyForge VST3 updates)

The same code now serves two products through `app-update` (field `product`): `skyforge-mobile` (the Android app, the default) and `skyforge-vst3` (the Windows plugin, once the plugin's update feature is built; spec in vst3-update-spec.md). Only codes whose `item` is `skyforge` (SkyForge VST3 purchases, which include the app) work for the plugin; SkyForge Mobile-only codes (`item = 'skyforge-mobile'`) get "invalid code" for the plugin. The 5 per hour / 20 per day download caps count separately per product (table `app_license_downloads`, column `product`); the 1000 lifetime total is shared. Version codes for both: MAJOR×10000 + MINOR×100 + PATCH (2.12.20 → 21220).

Every SkyForge Mobile or SkyForge purchase email includes one personal update code like `SF-7K2M-9QXD` (table `app_licenses`, one per order). The app sends it to the `app-update` function. The app's background checks are free. Only tapping **Update** uses one update and gets a 5-minute download link to the private APK. Each code allows 1000 updates in its lifetime, with at most 5 downloads per hour and 20 per day, so real buyers never get locked out. A code can still be shared. If one downloads far more than normal (check `updates_used` and `last_used_at`), turn it off and make the buyer a new one with the snippets below. Emails for purchases that include the SkyForge VST3 also explain plugin updates: the same code goes in the plugin's Options (Update code → Save → Check), the plugin downloads a checked zip, and the buyer quits the DAW and replaces SkyForge.vst3 by hand (store-fulfill v12). Run these in Supabase → SQL Editor.

Look up a buyer's code (to re-send it if they lost it):
```sql
select code, active, updates_used, max_updates, last_used_at, created_at
from public.app_licenses where buyer_email ilike 'buyer@example.com';
```

Make a code for someone by hand (e.g. a gift or a manual sale):
```sql
select public.app_license_issue('manual-' || gen_random_uuid(), 'buyer@example.com', 'skyforge-mobile') as code;
```

Turn a code off (leaked or refunded), or back on:
```sql
update public.app_licenses set active = false, notes = 'leaked' where code = 'SF-XXXX-XXXX';
```

Give a code more updates:
```sql
update public.app_licenses set max_updates = max_updates + 1000 where code = 'SF-XXXX-XXXX';
```

Publish a new app release (after uploading the APK, Recipe 3a). Use the app's real version name and versionCode:
```sql
insert into public.app_releases (product, version, code, file_path, notes)
values ('skyforge-mobile', '2.12.25', 21225, 'skyforge-mobile/SkyForge-Mobile.apk', 'What changed, one line.');
```

Publish a new VST3 release (after uploading the zip, Recipe 3b). Paste the real SHA-256 (64 lowercase hex characters):
```sql
insert into public.app_releases (product, version, code, file_path, notes, sha256)
values ('skyforge-vst3', '2.12.26', 21226, 'skyforge/SkyForge-VST3.zip', 'What changed, one line.', 'paste-sha256-here');
```
Each product serves its own newest active row. The plugin checks the file against `sha256`, so a wrong hash means the update is refused.
Phones with a lower versionCode get the update next time they check. The app always serves the newest active row; to roll back, `update public.app_releases set active = false where product = 'skyforge-mobile' and code = 21225;` and put the old APK back. (Optional: upload to a versioned path such as `skyforge-mobile/SkyForge-2.12.25.apk` and use that as `file_path`, so older files stay available.)

## 4. Nov 4, 2026 sale cleanup (6:00 AM Central)

The page **switches prices by itself** at 6:00 AM Central on 11/4: the itch.io sale tag hides, SkyForge Mobile shows $9.99 and its Buy button points to the regular link. The cleanup below is tidying only.

- [ ] In `index.html`, delete the line `<a class="sf-sale" id="sf-sale" ...>🔥 Sale on itch.io through 11/4...</a>`.
- [ ] Change `$26 <s>$29 on itch.io</s>` to just `$26`.
- [ ] Delete `<span class="sf-sale" id="sm-sale">🔥 33% off through 11/4</span>`.
- [ ] Set the SkyForge Mobile price text (`id="sm-price"`) to `$9.99`, and the `id="sm-buy"` button to `https://buy.stripe.com/bJebJ3fFM5tm4Gu1mQ4ow0f` with text `Buy $9.99`.
- [ ] In the `skyforgeStore` code near the bottom, delete the `sf-sale` auto-hide line and the `if (Date.now() >= Date.UTC(2026, 10, 4, 11, 0, 0)) { ... }` block (comments there say exactly this).
- [ ] Swap the Halloween hero image `/assets/skyforge-halloween.jpg` for `/assets/skyforge-stone.jpg` (hero and first thumbnail).
- [ ] Rebuild the SkyForge share image `assets/og-skyforge.jpg` from the stone cover (a freelancer job; optional).
- [ ] Run `python3 tools/build-pages.py`, commit everything.
- [ ] Stripe: deactivate the sale link `plink_1UWVvLRyFwX44bseyR8wGnGZ`. **Leave** the regular link `plink_1UWVvJRyFwX44bse6fmokyHY` active.
- [ ] Keep the `skyforge-mobile-sale` row in `store_products` active for a day or two (late checkouts still get delivered), then set `active` to false.

---

## 5. Posts, members, comments

- Members sign in through Supabase Auth; profiles are in `members` (emails are hidden on the site).
- Posts, likes and comments live in `posts`, `post_likes`, `comments`, `comment_likes`; articles in `articles` / `article_comments`; images in `gallery`.
- **Pictures on the Board and Forum.** Confirmed members can attach up to 4 pictures (JPEG, PNG, WebP or GIF, 5 MB each) in a Board comment, a reply, an article comment, a new Forum thread, a Forum reply, or when editing their own Forum thread or reply. The picture button is next to the text box; they can also paste or drag a picture onto the box. Pictures are resized to about 1600px in the browser (GIFs are left as they are) and stored in the public Supabase bucket `board-media` under that member's user id. The site keeps the URLs in an `images` array on `comments`, `article_comments`, `forum_threads` and `forum_posts`. Older Board comments that stored a single picture or short video as a data URL in `media` still display as they did. Tapping a picture opens it larger. Anyone who can comment can attach pictures; posting is not opened to anyone new. The owner/Bot "What's happening" composer on the Board is unchanged: it still takes one photo or video and uploads it to the existing `media` bucket.
- **GIFs in a Board post (owner/Bot composer, no extra button).** In the "What is happening?!" box you can add a GIF straight from your phone keyboard. *Android (Gboard, Samsung keyboard):* open the keyboard's GIF/sticker picker while the box is focused and tap a GIF; it appears as a preview under the Post bar and posts as an animated GIF. Chrome and Samsung Internet only hand keyboard GIFs to an editable page element that is not a plain text box, so on Android phones the page swaps the text box for an identical-looking plain-text editable box (same text, same B/I buttons, same Ctrl+Enter); desktop and iPhone keep the normal text box. This needs a recent Chrome/Samsung Internet (Chrome 149+ has the Android "IME media insertion" support); on an older browser the keyboard says GIFs aren't supported here and you can still use the "＋ Photo / Video" button. *iPhone:* copy a GIF from the keyboard's #images / GIPHY / Tenor picker, long-press the box and Paste. Pasting (or dragging) a GIF/JPG/PNG/WebP file works on desktop too, and pasting a link to a .gif file or a giphy.com/gifs/... page attaches that GIF instead of leaving the link in the text (if the link's site doesn't allow it, the link just stays as text). Behind the scenes it is the same single attachment as the Photo / Video button: the original file goes untouched (never re-encoded, so it keeps animating) to the `media` bucket as `<post id>.gif`, the post's `media_type` is `image/gif`, and GIFs are shown as-is (the on-the-fly resizer only touches JPG/PNG/WebP). Keyboard/paste/drop pictures are capped at 8 MB (friendly message above that; the Photo / Video button keeps its 50 MB cap). A small ✕ on the preview removes the attachment before posting. The code is `attachPostMedia` / `initPostComposer` in `index.html`. Existing posts are unchanged. The same works in the **reply and comment boxes**: the "Post your reply" box under each Board post, the reply box under a comment, article comments, and the Forum new-thread, reply and edit boxes. On Android these boxes are swapped for the same kind of plain-text editable box (the swap happens as the box is created, before it can be focused, so the keyboard sees an editable box from the start); the text, Enter, the 280-character cap (5000 in the Forum) and the B/I buttons behave as before. A keyboard GIF, a pasted GIF or a pasted GIPHY/.gif link becomes one of that box's picture attachments, with the existing comment limits: up to 4 pictures, 5 MB each (the `board-media` bucket itself caps files at 5 MB, so GIFs there are limited to 5 MB, not 8 MB). On iPhone and desktop these boxes stay normal text boxes; pasting a copied GIF works there. The Android check looks for "Android" or "SamsungBrowser" in the browser's user agent, Android in `userAgentData.platform`, or a Linux user agent on a touch screen (Samsung Internet / Chrome "Desktop site" mode hides "Android"). The code is the "Keyboard / paste / drop GIFs" block (`kgSwap`, `kgUpgrade`, `kgIsAndroid`) in `index.html`.
  - **Brave / Chrome on Android:** the keyboard GIF row only works if the browser tells the keyboard the box accepts images. Chromium has that off by default (flag `enable-android-media-insertion`, "Enable IME media insertion"). If the keyboard says "Can't enter this content here", open `brave://flags` (or `chrome://flags`), search "media insertion", set Enabled, relaunch. That is a browser setting, not a site bug. Fallback with no flag: copy the GIF, long-press the box, Paste (handled for gif/png/webp/jpeg); or use Firefox.
- **Text boxes.** Every text box on the site grows with the text, up to about 400px on a desktop or half the screen on a phone, then scrolls inside the box (the page itself still scrolls). Forum threads and replies allow up to 5000 characters; Board and article comments stay at 280.
- To remove something: Supabase → Table Editor → table → find the row → delete. (Back up first by exporting the table as CSV.)
- Release Board posts (#outnow announcements): going forward, do not include a black heart (🖤). Leave existing Board posts unchanged.
- Owner rule: johnnyskyride@outlook.com is the owner and must be the **only** owner. Never give anyone else owner/admin rights on the site; give helpers access through each service's team invite instead.

---

## 6. Costs and renewals

| Service | Cost today | If it lapses |
|---|---|---|
| GitHub + Pages | Free | — |
| Supabase | Free plan | Free projects can be **paused after inactivity** (check Supabase's current rule). Paused = logins, posts, store delivery stop; un-pause in the dashboard. |
| Stripe | No monthly fee; a % per sale | — |
| Resend | Free tier likely (check plan) | Buyers stop getting download emails |
| Domain (GoDaddy) | Yearly fee; **expires Apr 7, 2027** | Site disappears at johnnyskyride.com. Turn on auto-renew. |
| itch.io | Free | — |
| Grok Bots | Optional | Site keeps running; only the Nov 4 tidy-up and new changes need a person |

---

## 7. If something breaks

- **Site down/blank:** GitHub repo → Actions and Settings → Pages: is the last deploy green? Undo the last commit (open it → "Revert").
- **Domain not loading:** GoDaddy: is it paid? Is the `CNAME` file still in the repo?
- **No download email:** Recipe 3f.
- **Logins/posts broken:** Supabase project paused or over free limits? Check the dashboard.
- **Wrong price:** Recipes 3c/3e.
- **Bad edit:** every change is saved in GitHub history; revert it.

### How to hire help
Point them to this file. Invite them, don't share passwords: GitHub (repo Settings → Collaborators), Supabase (Organization → Team → Invite, Developer role), Stripe (Settings → Team → Invite, a limited role), Resend/GoDaddy only if needed (both have delegate/team access). Never paste passwords or keys in chat or email. Remove their access when done.

---

## 8. Glossary

- **Repo:** the folder of website files on GitHub. **Commit:** a saved change. **Push:** sending it to GitHub.
- **GitHub Pages:** free hosting that publishes the repo. **GitHub Action:** a robot that runs a script on GitHub.
- **Supabase:** the database + login + file storage behind the site. **Bucket:** a storage folder.
- **Edge Function:** a small program in Supabase (e.g. the one that emails downloads).
- **Payment Link:** a Stripe checkout URL for one product. **Webhook:** Stripe telling the site "someone paid."
- **Resend:** the email-sending service. **DNS / registrar:** the address book for the domain, at GoDaddy.
- **APK:** an Android app file. **VST3:** the Windows plugin format.

## Home page and featured tile

The Home page (johnnyskyride.com/) is a tile grid. The old feed (posts, replies, media, composer) now lives on the **Board** page (/board/). Post and comment share links (/p/..., /c/...) open the post on the Board.

**How the big Featured tile picks what to show:** it shows the newest item, by release date, across:
- **Music:** timed releases in Supabase (`releases.release_at`), plus songs in index.html that have a `data-released="YYYY-MM-DD"` attribute (Owl Knight, A-Bunny).
- **Collections:** `releasedAt` on each kind in `COLLECTIONS` in index.html (NFTs: 2026-10-28).
- **Store:** `releasedAt` on each product in the `jsr-products` block at the top of index.html (SkyForge 2026-10-18, SkyForge Mobile 2026-10-31). `featureImage` and `featureSub` set the tile's picture and small line.

Anything dated in the future is skipped until that date, so timed releases take over the tile on their own. Items without a date are never featured.

**Pinning the Featured tile:** to keep a music release in the Featured box when a newer item goes up, set `"featured": true` in that row's `data` JSON (Table Editor → `releases` → the row). The Music tile shows the most recent visible music release that is not the Featured item, so it stays on the previous release when the pin is the newest song (and still shows the newest unpinned song if the pin is an older one). Only one pin is needed; if more than one row is pinned, the newest pinned item wins. To release the pin, remove `featured` from `data`. Chill Launch is pinned this way so later singles can go live without taking over the home Featured tile.

**Adding a new item:** give it a date. For a timed single, the `release_at` you already set is enough. For a store item, add `"releasedAt": "YYYY-MM-DD"` (plus `label`, `featureImage`, `featureSub`) to its `jsr-products` entry. For a new collection, add `releasedAt` to it. For a hand-added song, add `data-released="YYYY-MM-DD"` to its `<div class="song">`. Then run `python3 tools/build-pages.py` and commit.

The Music tile shows the most recent visible music release that is not the Featured item (the previous release when the Featured pin is the newest song). The Board tile shows the newest post.

## Forum

The Forum is the fourth tab on the Board page (Posts / Replies / Media / **Forum**). Anyone can read; signed-in, confirmed members can start threads and reply; hearts are members-only. Links: `/board/#forum`, `/board/#forum-topic-<id>`, `/board/#forum-thread-<id>` (the ↗ share button copies the thread link).

**Where it lives (Supabase, project wsrzkxmwufwceqqbstrj, schema public):**
- `forum_topics`: topics and sub-topics. `parent_id` empty = top-level topic, set = sub-topic of that topic. `sort` orders them, `owner_only = true` means only you can start threads there (Announcements; its sub-topics inherit it).
- `forum_threads`: title (max 120) + body (max 5000), optional `images` (up to 4 pictures), `pinned`, `locked`, `likes`, `reply_count`.
- `forum_posts`: replies (max 5000) and the same optional `images` array.
- `forum_hearts`: who hearted what (counts update automatically).
- `forum_settings`: one row of switches (see below).
- Migration: `forum_tables`. Rules (RLS): everyone can read; members can only post as themselves; only you can pin/lock/move; members can edit their own threads (title, text and pictures) and replies, and delete them; you can edit and delete anything. Rate limit: 5 new threads and 30 replies per member per hour (you're exempt).
- Migration `forum_reply_notify_and_self_edit`: self-edit rules. A guard (`forum_edit_guard`) stops members changing anything except title, text and pictures (not pin, lock, hearts, counts, topic or author); length limits still apply; any title, text or picture change stamps `edited_at`, shown as a small *edited* tag. Edit is an inline form on the thread (not a browser prompt), so long text can scroll and pictures can be added or removed.

**Moderate (log in as owner first):**
- Open a thread: under it you get **Pin / Lock / Edit / Delete** on every thread. Locked threads take no new replies except yours. Replies have **Edit / Delete**. Members see **Edit / Delete** only on their own.
- Add a sub-topic: open a topic, tap **＋ Add sub-topic**, type a name and a one-line description.
- Rename or delete a topic: open it and use **Edit topic / Delete topic**. Deleting removes its sub-topics, threads and replies for good.
- Add a new top-level topic (SQL Editor): `insert into forum_topics (name, description, sort, created_by) values ('New Topic', 'One-line description.', 15, 'johnnyskyride');`
- Reorder topics: `update forum_topics set sort = 3 where name = 'Hot Takes';`

**Let members create sub-topics:** in the SQL Editor run `update forum_settings set members_can_create_subtopics = true where id = 1;` (set back to `false` to turn off). Members then see **＋ Add sub-topic** on top-level topics (not Announcements). You can still rename or delete any sub-topic.

**Reply emails (on):** when someone replies to a thread, the thread's author gets one email (trigger `forum_posts_notify` → `queue_notification` → `notify` edge function → Resend, from `notify@johnnyskyride.com`). Subject: "@who replied to your forum thread"; plain text with the reply and a link to `/board/#forum-thread-<id>`. No email for replying to your own thread, none if the author has no email on file, one per reply, nobody else is emailed. Each one is logged in `notifications` (kind `forum_reply`). There is no per-member opt-out or unsubscribe yet (the site's other notification emails don't have one either). To switch reply emails off: `alter table forum_posts disable trigger forum_posts_notify;` (`enable` to turn back on).

## Notification emails: "Email me" switch and unsubscribe

Covers every notification email the `notify` function sends (forum replies, comment replies, comments on posts, @tags). Purchase/delivery emails, download links, update codes and sign-in links are NOT affected.

- **Members:** when signed in, the Board page shows an "Email me about replies and notifications" switch under the sign-in bar. It saves right away.
- **Unsubscribe link:** every notification email ends with a link like `https://johnnyskyride.com/unsubscribe/?t=<token>`. The page asks them to tap Unsubscribe (opening the link alone changes nothing), then shows "You're unsubscribed" with a "Turn emails back on" button. No login needed. The token is random and doesn't contain the email. Mail apps also get a one-click List-Unsubscribe header.
- **Where it's stored:** table `notification_prefs` (one row per lowercase email: `notify_email`, `token`). No row = emails on.
- **When someone is opted out:** the email isn't sent; the row in `notifications` gets `send_status = 'skipped: opted out'`.
- **See or flip a member's setting** (Supabase → SQL editor):
  `select * from notification_prefs where email = 'them@example.com';`
  `insert into notification_prefs(email, notify_email) values ('them@example.com', false) on conflict (email) do update set notify_email = excluded.notify_email;`
- **Turn ALL notification emails off at once:** there's no single switch yet. Running `update notification_prefs set notify_email = false;` silences everyone who has a row (every past recipient); brand-new recipients still default to on. Don't remove `RESEND_API_KEY`, because purchase emails use Resend too.
- Pieces: migration `notification_email_prefs`, edge functions `notify` (v7) and `unsubscribe`, page `unsubscribe/index.html` (hand-written, not generated).

## Traffic stats

Visitor stats are in Cloudflare Web Analytics: sign in at dash.cloudflare.com, then Analytics & Logs > Web Analytics > johnnyskyride.com. The tracking snippet (a cloudflareinsights script tag) sits just before </body> in index.html and the hand-written pages (dl, unsubscribe, 404, thanks). It uses no cookies. If you add a new hand-written page, copy that script tag into it.



## Site theme (keycaps)

The live look is in `assets/theme-keycaps.css`, linked from `index.html` and copied into the generated section pages by `tools/build-pages.py`. `index.html` keeps the original pink color defaults in `:root`; the theme file overrides them to a dark gunmetal background, blue accents, and IBM Model M-style keycaps on the desktop side menu. Phones keep the two-row nav, with gunmetal chrome and a blue active underline.

**To revert** to the previous black/pink look: remove the `<link rel="stylesheet" href="/assets/theme-keycaps.css">` from `index.html`, re-run `python3 tools/build-pages.py`, and commit the generated pages. Standalone pages (`thanks.html`, `dl/`, `unsubscribe/`, `404.html`, `exist/`) link the same file and fall back to the old colors if it is removed. Share stubs under `/p/` and `/c/` pick up the theme when the share-pages GitHub Action next rebuilds them (`tools/build-shares.py` already uses the same fallback).

Colors used by the theme:

| Token | Hex | Use |
|---|---|---|
| Background | `#2f3338` | Page gunmetal |
| Panel | `#26292e` | Chrome / side plate neighbor |
| Card | `#3a3f46` | Cards and raised surfaces |
| Border | `#4a5058` | Dividers |
| Text | `#eef0f2` | Body text |
| Muted | `#a8aeb5` | Secondary text |
| Accent | `#4ea3ff` | Links, buttons, active UI (was pink `#ff6bb5`) |
| Accent strong | `#3b96f5` | Hover/focus links |
| Accent soft | `#7cc4ff` | Link hover |
| Accent light | `#8ec8ff` | Kickers and focus rings |

Keycap face colors (legends are `#1a1714`): Home cyan `#6fd3d8`, Board mustard `#e0b84e`, Articles putty `#d7c4a3`, Music orange `#e08a4a`, Collections mint `#8fd4a8`, Imagery lilac `#c4a8e0`, Sessions grey `#c5c8ce`, Members ice `#8bb8e8`, Store peach `#e8b4a0`, logo and profile putty `#cfc3ad`. Stripe Buy buttons stay `#635bff`. Delete/danger red and gold badges are unchanged.

## Pay Me To Exist

Homepage-only banner lives inside `#home`; other navigation sections do not show it.
The corner X minimizes it for the current tab session (`sessionStorage`, key
`jsr-exist-minimized-v1`); a small reopen button restores it. On phones (under 700px wide)
it starts minimized so the Featured tile is on the first screen; tapping reopen keeps it
open for that session. Desktop starts open. Blocked storage falls
back to in-memory state. Keyboard focus follows minimize/reopen. Checkout anchors
also work without JavaScript.

The box has a small Share button (same as the song cards: the device share sheet when
available, otherwise it copies the link and shows "Link copied"). The share URL is
`https://johnnyskyride.com/exist/`. That page carries the title "Pay Me To Exist — Johnny Skyride",
a short description in the box's own wording, and a 1200×630 card at `assets/og/exist.jpg`
(gunmetal/blue box style matching the live theme, with the Johnny Skyride name). Real visitors are forwarded to
`/#exist` on the home page, which opens the box (even on phones, where it normally starts
minimized) and scrolls it into view. `404.html` does the same forward if the page has not
been rebuilt yet. Rebuild with `python3 tools/build-pages.py` after edits so `exist/` survives.

All options are **one-time personal support**, no goods/rewards/subscription or
charitable claim. Per owner's final **no tax** decision, `automatic_tax.enabled=false`
on these three links only. `managed_payments.enabled=false`. Global tax settings
and existing store links were not changed. No actual payment was made.

Live account `acct_1U8ZimRyFwX44bse`; product `prod_VaDt29Oc7ZPp7E`.

| Option | Price ID | Payment Link ID | URL |
|---|---|---|---|
| $333 USD | `price_1UZ3S5RyFwX44bsesIKS5r98` | `plink_1UZ3SCRyFwX44bseXI8kMrAT` | https://buy.stripe.com/dRm00l65c8Fy2ym9Tm4ow0i |
| $777 USD | `price_1UZ3SCRyFwX44bset671IbqO` | `plink_1UZ3SIRyFwX44bse7VKqXSv0` | https://buy.stripe.com/fZu4gB2T00923Cqd5y4ow0j |
| Name your price | `price_1UZ3SIRyFwX44bse3H7SrTsD` | `plink_1UZ3SORyFwX44bseoZ0BeWUs` | https://buy.stripe.com/dRm7sNeBIcVO6OC2qU4ow0k |

Custom amount minimum $0.50 USD, maximum $10,000 USD (Stripe's supported
customer-custom-amount ceiling); preset is null, so no $333 starting amount.
Stripe hosted confirmation thanks the supporter without promising downloads.
Read-back verified live/active links, tax and Managed Payments off, and no
subscription or future payment-method setup. Hosted checkout browser QA confirmed
$333/$777 with no added tax; custom starts at $0.00 without a preset, accepts an
edited $12 amount, and enforces the $10,000 maximum. No payment was submitted.

Live `store-fulfill` v12 was inspected: unknown payment links return "not a store
item" before orders, download tokens, or email sends. These links are not added to
`store_products`. Metadata uses `jsr_support`, never the `jsr_product` fallback.
Do not add support links to store fulfillment; it would send misleading downloads.

Tests: `node tests/exist-banner.test.cjs`; inline JS syntax with `node --check`;
`git diff --check`. Local preview was HTTP 200 but unavailable to the browser
(ERR_CONNECTION_REFUSED), so post-deploy desktop/mobile layout, X/reopen keyboard,
reload persistence, and navigation-away checks remain required. Automated state
and homepage-containment tests pass. No browser screenshot was captured locally.
