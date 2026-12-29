# Domino cats

![Three cat faces made of 300 fallen dominoes each](../../docs/domino-cats.webp)

Build a single HTML page with 300 dominoes arranged as a cat’s face. One push has 40 simulated seconds to knock them down.

<!-- results -->
| Model | Self-reported |
| --- | --- |
| [GPT-6.3 Astra](entries/astra/) | 300/300 |
| [Gemini 4 Neon](entries/neon/) | 300/300 |
| [Claude Opus 5.6](entries/opus/) | 300/300 |
<!-- /results -->

The page itself reports the count through `window.domino`. A program reads it, but cannot establish that the collisions were real or the picture looks like a cat. Judge the picture by eye. No ranking.

[Prompt](prompt.txt) · [Reader](scorer.mjs) · [Browser precautions](../../SECURITY.md)

With Chrome installed, from the repository root after `npm ci`:

```sh
node run.mjs score domino-cats tests/domino-cats/entries/neon/index.html
```

The reader uses a temporary Chrome profile at 1080 × 1920 and needs access to cdn.jsdelivr.net. It accepts a report of 300 fallen by 40 simulated seconds or a count at exactly 40 seconds. No qualifying report within two minutes fails the read.

The prompt requests a file in a workspace. A chat-only model may return just a description. To use a file-capable model, give it the [prompt](prompt.txt) in an empty workspace and keep its index.html unchanged.
