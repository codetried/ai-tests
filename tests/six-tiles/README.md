# Six Tiles

![Two six-tile galleries scrolled to the same position: Smart prefetch (+2) keeps all six illustrated posters loaded while Over-prefetch (+6) hits the 24-download cap and shows blank tiles.](../../docs/six-tiles.webp)

## The job

Write a thumbnail loading policy for a scrolling 40-tile gallery with six visible positions at a time. You can keep at most two downloads in flight, hold twelve tiles in an LRU cache and spend at most 24 downloads per journey. Submit one JavaScript module named `policy.js`.

## How it is scored

Each journey lasts 40 ticks (4.0 simulated seconds at 100 ms per tick). At every tick, each visible tile already in cache earns one point (6 possible per tick, 240 per journey). The same 30 journeys run for every submission, ten in each group, for a maximum score of **7,200**.

| Group | Scroll pattern |
| --- | --- |
| Forward | Ten mostly forward scrolls across the gallery, with pauses. |
| Reversal | Ten forward scrolls that reverse direction and return. |
| Jump | Ten journeys that jump abruptly to another section of the gallery. |

Five repeating connection delay profiles rotate across the journeys. Tiles `0–5` start visible and cached for free. Each download spends one of the 24 downloads even if the tile was evicted earlier or finishes after the last tick. There is no cancellation or queue. The [prompt](prompt.txt) gives the full tick order and limits.

## Results

<!-- results -->
| Model | Result |
| --- | --- |
<!-- /results -->

## Watch it

From the repository root with Node 24, run `npm ci` and `node run.mjs view six-tiles`. Open the [local replay](http://127.0.0.1:8000/tests/six-tiles/). Press Ctrl+C to stop the server.

The viewer runs three hand-written reference policies in the scorer and sends their traces to the browser. These baselines are separate from model results.

| Reference policy | Loaded tile-ticks | Loaded % | Total downloads (of 720) |
| --- | ---: | ---: | ---: |
| [Smart prefetch (+2)](references/lookahead-2.js) | 6056/7200 | 84.1% | 663 |
| [Demand only](references/demand.js) | 5295/7200 | 73.5% | 593 |
| [Over-prefetch (+6)](references/lookahead-6.js) | 5235/7200 | 72.7% | 720 |

Aggressive prefetching (`+6`) burns all 24 downloads early and leaves the screen blank when the user reverses direction or jumps, scoring worse than loading visible tiles on demand.

## Run it

```sh
node run.mjs prompt six-tiles
node run.mjs score six-tiles tests/six-tiles/references/demand.js
node run.mjs score six-tiles tests/six-tiles/references/lookahead-2.js
node run.mjs score six-tiles tests/six-tiles/references/lookahead-6.js
node run.mjs ask six-tiles --model MODEL
```

Replace the score command's path with your repository-relative submission path. For full per-journey telemetry (blanks, downloads, max wait and category breakdowns), call `await simulate(source)` from [scorer.mjs](scorer.mjs).

## Limits

One attempt per model. The simulator models discrete 100 ms ticks, integer delays and a fixed 12-tile LRU cache rather than real browser image decoding, HTTP/2 multiplexing or variable asset sizes.

Each journey runs in a fresh QuickJS VM with 16 MiB of WebAssembly linear memory, a 512 KiB stack and strict interrupt budgets. Read [SECURITY.md](../../SECURITY.md) before running unfamiliar code.
