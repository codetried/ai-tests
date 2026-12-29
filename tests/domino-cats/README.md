# Domino cats

![Three cat faces made from fallen dominoes](../../docs/cats-strip.webp)

## The job

Build one HTML page that arranges 300 dominoes into a cat's face and starts the chain with one push.

## How it is scored

The page reports the number fallen through `window.domino`. The reader accepts all 300 by 40 simulated seconds or a count at exactly 40 seconds. It cannot verify the collisions or judge the face.

## Results

<!-- results -->
| Model | Self-reported |
| --- | --- |
| [GPT-6.3 Astra](entries/astra/) | 300/300 |
| [Gemini 4 Neon](entries/neon/) | 300/300 |
| [Claude Opus 5.6](entries/opus/) | 300/300 |
<!-- /results -->

## Watch it

Inspect the [pages](entries/) first. On an isolated machine without credentials, open an entry's `index.html` in a throwaway Chrome profile. Watch the chain and judge the face by eye. See [browser precautions](../../SECURITY.md).

## Run it

Install Chrome and use Node 24 with `npm ci` at the repository root.

```sh
node run.mjs score domino-cats tests/domino-cats/entries/neon/index.html
```

For a file-capable model, give it the [prompt](prompt.txt) in an empty workspace and keep `index.html` unchanged. With `node run.mjs ask domino-cats --model MODEL`, a parsed page stays pending until you review and score it.

## Limits

The reader uses a temporary Chrome profile at 1080 × 1920 and needs access to `cdn.jsdelivr.net`. It waits up to two minutes for a qualifying report.

## Files

[Prompt](prompt.txt) · [Reader](scorer.mjs) · [Entries](entries/)
