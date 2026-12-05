# Velvora Scanner

Point a phone camera at a bra, panty or other undergarment and the scanner shows what type it is
(for example "Push-Up Bra · 87% sure"), with the features it noticed and other possible types.

- **Live site:** https://scan.velvoraintimates.com
- **Embedded on:** brabustcalculator.com/bra-type-scanner (add `?embed=1` to the URL for the compact embed view)
- **Android app:** download the latest APK from this repo's Releases page

## What is in this repo

| Folder | What it is |
| --- | --- |
| `public/` | The scanner page (`index.html`), app icons and install manifest |
| `src/worker.js` | Cloudflare Worker: serves the page and handles `POST /api/scan` |
| `android/` | Small Android app that opens the scanner full screen with camera access |
| `.github/workflows/apk.yml` | Builds the APK and publishes it as a Release on every push to `android/` |

## How identification works

The page sends a resized photo and the category list to `/api/scan`. The Worker asks a vision AI
to pick one category and reply with JSON (category, confidence, features, alternatives, colour, tip).

- Default: Cloudflare Workers AI (`@cf/meta/llama-4-scout-17b-16e-instruct`), no API key needed.
- Optional: add a secret named `ANTHROPIC_API_KEY` to the Worker and it uses Claude instead
  (model can be changed with a `CLAUDE_MODEL` variable).
- Limit: 30 scans per minute per visitor. Live camera mode scans every 4 seconds and pauses after 2 minutes.

Categories can be edited on the page (full view). Add a hint after `|` to explain how to recognise a type,
for example `Open T-Shirt Bra | ...`.

## Deploy

```
npx wrangler deploy
```

Or connect this repo to the `velvora-scanner` Worker in the Cloudflare dashboard (Workers Builds) so every push deploys.
