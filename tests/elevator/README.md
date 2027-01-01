# Elevator Rush

## The job

Dispatch four elevator cars across 10 floors under morning rush crowds, a stalled car door, and VIP bursts (2× wait cost). Submit one JavaScript module named `dispatch.js`.

## How it is scored

Twelve deterministic 120-tick scenarios run in isolated QuickJS: four `morning-rush`, four `stalled-door`, and four `vip-burst`. Each waiting or riding passenger accrues wait ticks (VIPs count 2×), with an 80-tick penalty for anyone unserved at tick 120. Score is averaged and scaled to **0–10000**.

## Results

<!-- results -->
| Model | Result |
| --- | --- |
<!-- /results -->

## Watch it

From the repository root with Node 24, run `node run.mjs view elevator` and open the [local replay](http://127.0.0.1:8000/tests/elevator/).

## Run it

```sh
node run.mjs prompt elevator
node run.mjs score elevator tests/elevator/references/idle.js
node run.mjs score elevator tests/elevator/references/smart.js
node run.mjs ask elevator --model MODEL
```

## Limits

One attempt per model. Discrete 1-floor/tick movement, automatic boarding/alighting, and 16 MiB WASM memory QuickJS sandbox.
