# Bridge

![A 45 t truck on two bridges: one holds, the other collapses into the river](../../docs/bridge.webp)

Design a 24 m span in JSON for up to 12,000 credits. The simulator starts with a 5 t truck and adds 5 t until a crossing fails. The result is the heaviest successful load.

<!-- results -->
| Model | Result |
| --- | --- |
| [GPT-6.3 Astra](entries/astra/) | 55 t |
| [Claude Opus 5.6](entries/opus/) | 40 t |
<!-- /results -->

[Prompt](prompt.txt) · [Physics](physics.mjs) · [Design checks](validate.mjs)

From the repository root after `npm ci`:

```sh
node run.mjs score bridge tests/bridge/entries/astra/bridge.json
node run.mjs view bridge
```

[Watch Astra carry 55 t](http://127.0.0.1:8000/tests/bridge/?design=astra&load=55). Change `design` to an entry folder name or use `timber` and `steel`, two hand-made examples. Set `load` in tonnes. Stop it with Ctrl+C.
