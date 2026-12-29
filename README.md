# AI tests

One prompt, one attempt. The model writes a rocket autopilot, a bridge or a page of dominoes, and a program finds out how far it holds. Run any test on your own model, local ones included.

<table>
  <tr>
    <td width="50%"><a href="tests/rocket/"><img src="docs/rocket.webp" alt="Two boosters at the launch tower: one caught by the arms, one tilting past them"></a></td>
    <td width="50%"><a href="tests/bridge/"><img src="docs/bridge.webp" alt="A 45 t truck on two bridges: one holds, the other collapses into the river"></a></td>
  </tr>
</table>

<a href="tests/domino-cats/"><img src="docs/domino-cats.webp" alt="Three cat faces made of 300 fallen dominoes each"></a>

## Results

<!-- results -->
| Test | Result |
| --- | --- |
| [Bridge](tests/bridge/) | GPT-6.3 Astra 55 t<br>Claude Opus 5.6 40 t |
| [Domino cats](tests/domino-cats/) | GPT-6.3 Astra 300/300<br>Gemini 4 Neon 300/300<br>Claude Opus 5.6 300/300<br>(self-reported) |
| [Rocket](tests/rocket/) | GPT-6.3 Astra 30/30<br>Claude Opus 5.6 24/30 |
<!-- /results -->

- **Rocket:** catches out of 30 fixed missions, in wind from 8 to 18 m/s. [Watch all the flights](https://codetried.com/tests/rocket/)
- **Bridge:** the heaviest truck that crossed. Each one is 5 t heavier than the last.
- **Domino cats:** 300 dominoes, one push. The page counts its own fallen dominoes, so judge the cat by eye.

One attempt per model, so another run can score differently.

## Quick start

You need Node 24. This runs the bridge test on a local Ollama model; replace MODEL with one you have installed.

```sh
git clone https://github.com/codetried/ai-tests
cd ai-tests
npm ci
node run.mjs ask bridge --base-url http://127.0.0.1:11434/v1 --model MODEL
```

The command prints the result and saves the reply, design and record under `runs/`. For LM Studio use `http://127.0.0.1:1234/v1`. For a hosted chat endpoint use its https base URL and set `OPENAI_API_KEY` in the environment. Add `--effort high` if supported.

## Add your model

Run `node run.mjs list` to see test IDs or `node run.mjs prompt rocket` to inspect a prompt. [Check your entry and open a pull request](CONTRIBUTING.md#submit-a-result).

## Propose a test

[Describe the job, the scorer and the visible result](CONTRIBUTING.md#propose-a-test).

Made by [Code Tried](https://codetried.com). MIT license.
