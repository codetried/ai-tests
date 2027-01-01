# Microgrid Day

## The job

Schedule a 40 kWh battery and an EV charger over 24 hours under hidden weather shifts, time-of-use electricity prices, EV departure deadlines, and a hard 15 kW grid import cap. Submit one JavaScript module named `control.js`.

## How it is scored

Fifteen deterministic 24-hour scenarios run in isolated QuickJS: five `sunny-tou`, five `cloudy-surprise`, and five `ev-crunch`. Exceeding `maxGridKw` (15 kW) or returning non-finite values triggers a blackout (`0` for that scenario). Unmet EV energy at departure costs `$2.00/kWh`. Score is averaged and scaled to **0–10000**.

## Results

<!-- results -->
| Model | Result |
| --- | --- |
<!-- /results -->

## Watch it

From the repository root with Node 24, run `node run.mjs view microgrid` and open the [local replay](http://127.0.0.1:8000/tests/microgrid/).

## Run it

```sh
node run.mjs prompt microgrid
node run.mjs score microgrid tests/microgrid/references/greedy.js
node run.mjs score microgrid tests/microgrid/references/smart.js
node run.mjs ask microgrid --model MODEL
```

## Limits

One attempt per model. Hourly discrete energy balance with fixed efficiency (0.9) and deterministic hidden scenarios in isolated QuickJS (16 MiB WASM memory, 512 KiB stack, strict interrupt budgets).
