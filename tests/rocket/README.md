# Rocket

![Two boosters approach the tower arms in wind](../../docs/rocket-live.webp)

## The job

Write a JavaScript autopilot that steers a falling booster into the launch tower's arms. It controls throttle, gimbal and ignition.

## How it is scored

Each catch earns one point. The pilot starts in a fresh QuickJS VM for each of 30 fixed flights with steady wind, gusts and a brief loss of thrust.

## Results

<!-- results -->
| Model | Result |
| --- | --- |
| [GPT-6.3 Astra](entries/astra/) | 30/30 |
| [Claude Opus 5.6](entries/opus/) | 24/30 |
<!-- /results -->

Catches out of five flights at each wind speed

| Wind (m/s) | GPT-6.3 Astra | Claude Opus 5.6 |
| ---: | ---: | ---: |
| 8 | 5 | 5 |
| 10 | 5 | 5 |
| 12 | 5 | 5 |
| 14 | 5 | 4 |
| 16 | 5 | 3 |
| 18 | 5 | 2 |

## Watch it

[Replay the flights](https://codetried.com/tests/rocket/) and watch where the two pins meet the tower arms.

## Run it

Use Node 24 and `npm ci` at the repository root. Read the [security notes](../../SECURITY.md) before scoring a pilot. Scoring can take several minutes.

```sh
node run.mjs score rocket tests/rocket/entries/astra/pilot.mjs
node run.mjs ask rocket --model MODEL
```

## Limits

Submit one UTF-8 module up to 64 KiB. Each VM has 32 MiB of memory and a 512 KiB stack. Exceeding an execution budget costs the flight.

## Files

[Prompt and budgets](prompt.txt) · [Missions](sim/flights.json) · [Sandbox](sim/sandbox.mjs) · [Scorer](scorer.mjs) · [Entries](entries/)
