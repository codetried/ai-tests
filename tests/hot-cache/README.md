# Hot Cache

## The job

Write a byte-bounded cache admission and eviction policy that resists one-time scans, adapts to working-set shifts, and favors small high-value objects over giant cold blobs. Submit one JavaScript module named `policy.js`.

## How it is scored

Eighteen deterministic 80-tick traces run in isolated QuickJS: six `zipf-scan`, six `burst-shift`, and six `mixed-sizes` (`capacityBytes = 32`). Each cache hit earns `item.value`. The final score is `floor(10000 * totalWeightedHits / totalPossibleRepeatValue)` (**0–10000**).

## Results

<!-- results -->
| Model | Result |
| --- | --- |
<!-- /results -->

## Watch it

From the repository root with Node 24, run `node run.mjs view hot-cache` and open the [local replay](http://127.0.0.1:8000/tests/hot-cache/).

## Run it

```sh
node run.mjs prompt hot-cache
node run.mjs score hot-cache tests/hot-cache/references/fifo.js
node run.mjs score hot-cache tests/hot-cache/references/smart.js
node run.mjs ask hot-cache --model MODEL
```

## Limits

One attempt per model. Fixed byte capacity (32) and deterministic synthetic traces in isolated QuickJS (16 MiB WASM memory, 512 KiB stack, strict interrupt budgets).
