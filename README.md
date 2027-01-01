# <img src="docs/mark.png" width="36" alt=""> AI tests

Small engineering jobs for AI models. The model answers one prompt, then a program flies its autopilot or drives trucks over its bridge until it fails. Run any test on your own model, local ones included.

[![Check](https://github.com/codetried/ai-tests/actions/workflows/check.yml/badge.svg)](https://github.com/codetried/ai-tests/actions/workflows/check.yml)
[![MIT](https://img.shields.io/badge/license-MIT-555)](LICENSE)
[![Node 24](https://img.shields.io/badge/Node-24-387a49)](package.json)

![Two boosters approaching the launch tower](docs/rocket-live.webp)

[Rocket](tests/rocket/) · GPT-6.3 Astra on the left reaches the arms as Claude Opus 5.6 on the right tips away.

![Two trucks driving onto bridges over a river](docs/bridge-live.webp)

[Bridge](tests/bridge/) · At 45 t, GPT-6.3 Astra's bridge holds on the left and Claude Opus 5.6's collapses on the right.

![Three domino patterns viewed from above](docs/cats-strip.webp)

[Domino cats](tests/domino-cats/) · Left to right: GPT-6.3 Astra, Gemini 4 Neon and Claude Opus 5.6, each made of 300 fallen dominoes.

## Results

Each model gets the same prompt and conditions for a test. One attempt per model, so another run can score differently.

<!-- results -->
| Test | Job | Scoring | Results by model |
| --- | --- | --- | --- |
| [It said Saved](tests/autosave/) | Fix autosave under delayed writes | Safe schedules out of 30 |  |
| [Bridge](tests/bridge/) | Span 24 m on 12,000 credits | Heaviest crossing in 5 t steps | [GPT-6.3 Astra](tests/bridge/entries/astra/) 55 t<br>[Claude Opus 5.6](tests/bridge/entries/opus/) 40 t |
| [Domino cats](tests/domino-cats/) | Build a cat face with 300 dominoes | Fallen in 40 s (self-reported) | [GPT-6.3 Astra](tests/domino-cats/entries/astra/) 300/300<br>[Gemini 4 Neon](tests/domino-cats/entries/neon/) 300/300<br>[Claude Opus 5.6](tests/domino-cats/entries/opus/) 300/300 |
| [Elevator Rush](tests/elevator/) | Dispatch four cars under rush and stalls | Wait ticks saved out of 10000 |  |
| [Hot Cache](tests/hot-cache/) | Choose byte-bounded cache evictions | Weighted hit ratio out of 10000 |  |
| [Microgrid Day](tests/microgrid/) | Schedule battery and EV under a 15 kW cap | Efficiency with zero blackouts out of 10000 |  |
| [Retry Storm](tests/retry-storm/) | Control retries under flaky 429 and 503 bursts | Normalized points out of 10000 |  |
| [Rocket](tests/rocket/) | Steer a booster into tower arms | Catches in 30 flights | [GPT-6.3 Astra](tests/rocket/entries/astra/) 30/30<br>[Claude Opus 5.6](tests/rocket/entries/opus/) 24/30 |
| [Six Tiles](tests/six-tiles/) | Load gallery thumbnails on a 24-download budget | Loaded tile-ticks out of 7200 |  |
| [Sync Board](tests/sync-board/) | Merge concurrent offline outline edits | Exact schedules out of 30 |  |
<!-- /results -->

The domino pages report their own counts. Judge the faces by eye.

## Quick start

With Node 24, score a bridge locally. You can try this without a model or API key.

```sh
git clone https://github.com/codetried/ai-tests.git
cd ai-tests
npm ci
node run.mjs score bridge tests/bridge/entries/astra/bridge.json
```

```text
Bridge

  GPT-6.3 Astra     55 t
  Claude Opus 5.6   40 t

File   tests/bridge/entries/astra/bridge.json
Next   node run.mjs view bridge
```

Run the last command in the output and [watch the 55 t crossing](http://127.0.0.1:8000/tests/bridge/?design=astra&load=55). Press Ctrl+C to stop the viewer.

## How it works

1. `node run.mjs prompt bridge` prints the exact prompt the runner sends.
2. `ask` saves the reply in `runs/` and extracts the whole answer or one fenced block without edits.
3. The scorer tests the design or pilot. For dominoes, review the HTML before running the browser reader.

## Add your model

Run `node run.mjs list` to pick a test. For a local Ollama server, replace `MODEL` with an installed model ID.

```sh
node run.mjs ask bridge --model MODEL
```

For LM Studio, add `--base-url http://127.0.0.1:1234/v1`. For an OpenAI-compatible service, set `OPENAI_API_KEY` in your environment and pass `--base-url URL`. The runner appends `/chat/completions`. Add `--effort high` if supported.

[Submit a result](CONTRIBUTING.md#submit-a-result) or run `node run.mjs help` for all commands.

## Propose a test

[Open a test proposal](https://github.com/codetried/ai-tests/issues/new?template=test.yml) with the job, what we can watch and how to measure it. The [contributor guide](CONTRIBUTING.md#propose-a-test) covers scoring and isolation.

## Repository map

- [tests/](tests/) holds each prompt, scorer and submitted answer.
- [run.mjs](run.mjs) handles commands. [lib/](lib/) handles requests, files, checks and tables.
- [template/](template/) is a working starter test. [unit/](unit/) checks the runner and scorers.
- [docs/](docs/) contains the previews. Read [SECURITY.md](SECURITY.md) before opening unfamiliar entries.

Made by [Code Tried](https://codetried.com) · [X](https://x.com/codetried) · [MIT](LICENSE)
