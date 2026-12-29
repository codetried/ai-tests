# Bridge

![A 45 t truck crosses on the left while the bridge on the right fails](../../docs/bridge-live.webp)

## The job

Design a 24 m bridge in JSON. Spend up to 12,000 credits on road, wood, steel and cable.

## How it is scored

Start with a 5 t truck. Each successful crossing earns another 5 t and puts a heavier truck on a fresh copy of the design. Stop at the first failure.

| Score | What happened |
| --- | --- |
| 0 t | The 5 t truck failed. |
| 5 t | The 5 t truck crossed and the 10 t truck failed. |
| Each further 5 t | One more truck crossed. A score of 40 t means 40 t crossed and 45 t failed. |

The rear wheel must reach the far bank with both wheels grounded within 10 seconds. A wheel dropping more than 1 m below road level rules out a crossing.

## Results

<!-- results -->
| Model | Result |
| --- | --- |
| [GPT-6.3 Astra](entries/astra/) | 55 t |
| [Claude Opus 5.6](entries/opus/) | 40 t |
<!-- /results -->

## Watch it

From the repository root with Node 24, run `npm ci` and `node run.mjs view bridge`.
Compare [Astra at 45 t](http://127.0.0.1:8000/tests/bridge/?design=astra&load=45) and [Opus at 45 t](http://127.0.0.1:8000/tests/bridge/?design=opus&load=45). Change `load` in the URL or set `design` to an entry folder, `timber` or `steel`. Press Ctrl+C to stop.

## Run it

```sh
node run.mjs score bridge tests/bridge/entries/astra/bridge.json
node run.mjs ask bridge --model MODEL
```

## Limits

Up to 64 nodes and 160 beams. Nodes must be at least 0.75 m apart and beams at most 6 m long. The simulator models a two-dimensional structure.

## Files

[Prompt](prompt.txt) · [Design checks](validate.mjs) · [Physics](physics.mjs) · [Scorer](scorer.mjs) · [Entries](entries/)
