# Retry Storm

## The job

Write a retry, token-bucket, and circuit-breaker dispatch policy for a flaky API client facing 429 rate limits and 503 outage bursts. Submit one JavaScript module named `policy.js`.

## How it is scored

Eighteen deterministic 60-tick scenarios run in isolated QuickJS: six `burst-429`, six `flaky-503`, and six `recovery-wave`. Completing higher-priority requests before their deadlines earns points; dispatching during an open breaker, firing duplicate half-open probes, ignoring `Retry-After`, or spending missing tokens deducts points. Score is averaged and scaled to **0–10000**.

## Results

<!-- results -->
| Model | Result |
| --- | --- |
<!-- /results -->

## Watch it

From the repository root with Node 24, run `node run.mjs view retry-storm` and open the [local replay](http://127.0.0.1:8000/tests/retry-storm/).

## Run it

```sh
node run.mjs prompt retry-storm
node run.mjs score retry-storm tests/retry-storm/references/naive.js
node run.mjs score retry-storm tests/retry-storm/references/smart.js
node run.mjs ask retry-storm --model MODEL
```

## Limits

One attempt per model. Discrete 60-tick simulated server windows, deterministic capacities, and isolated QuickJS (16 MiB WASM memory, 512 KiB stack, strict interrupt budgets).
