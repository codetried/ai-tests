# Rocket

![Two boosters at the launch tower: one caught by the arms, one tilting past them](../../docs/rocket.webp)

Write a JavaScript module that steers a falling booster into the launch tower’s arms. The 30 fixed missions use steady winds from 8 to 18 m/s, gusts and a brief loss of thrust. Each starts in a fresh QuickJS VM. The table counts catches.

<!-- results -->
| Model | Result |
| --- | --- |
| [GPT-6.3 Astra](entries/astra/) | 30/30 |
| [Claude Opus 5.6](entries/opus/) | 24/30 |
<!-- /results -->

[Prompt and limits](prompt.txt) · [Missions](sim/flights.json) · [Replay](https://codetried.com/tests/rocket/)

From the repository root after `npm ci`:

```sh
node run.mjs score rocket tests/rocket/entries/astra/pilot.mjs
```

Read [SECURITY.md](../../SECURITY.md) before scoring unfamiliar code.
