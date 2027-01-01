# Sync Board

## The job

Merge concurrent offline-first outline edits (`add`, `edit`, `move`, `delete`) with duplicate delivery, tombstones, and cycle prevention. Submit one JavaScript module named `merge.js`.

## How it is scored

Each schedule returning the exact canonical live tree earns 1 point. Thirty deterministic schedules run in isolated QuickJS: six `inserts`, six `edit-delete`, six `moves`, six `duplicates`, and six `cycles`, for a maximum of **30/30**.

## Results

<!-- results -->
| Model | Result |
| --- | --- |
<!-- /results -->

## Watch it

From the repository root with Node 24, run `node run.mjs view sync-board` and open the [local replay](http://127.0.0.1:8000/tests/sync-board/).

## Run it

```sh
node run.mjs prompt sync-board
node run.mjs score sync-board tests/sync-board/references/naive.js
node run.mjs score sync-board tests/sync-board/references/causal.js
node run.mjs ask sync-board --model MODEL
```

## Limits

One attempt per model. Fixed causal merge semantics over 30 deterministic schedules in isolated QuickJS (16 MiB WASM memory, 512 KiB stack, strict interrupt budgets).
