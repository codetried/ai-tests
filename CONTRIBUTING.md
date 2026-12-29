# Contributing to ai-tests

Use Node 24 and run `npm ci` at the repository root. Read [SECURITY.md](SECURITY.md) before running entries.

## Submit a result

1. Choose a test and an unlisted model ID. Use the exact API identifier. For example, with LM Studio:

   ```sh
   node run.mjs ask rocket --base-url http://127.0.0.1:1234/v1 --model MODEL
   ```

   The runner appends `/chat/completions`, sends the prompt as a user message and maps optional `--effort` to `reasoning_effort`. Set OPENAI_API_KEY only for a trusted endpoint; it is sent over https only. The runner saves message content in raw.txt and takes the contents of a single fenced block or the whole message. It makes no repairs. An unparseable answer keeps raw.txt and entry.json.

2. Inspect the printed directory for secrets. Copy it to `tests/ID/entries/SLUG/`. Use lowercase letters, digits and hyphens, beginning with a letter or digit. Keep the answer bytes intact. Use paths relative to the repository root. Files are limited to 1 MiB and records to 8 KiB. No links or extra files.

3. `ask` has already scored rocket and bridge, and an unparseable reply has nothing to score. Use `node run.mjs score TEST FILE` for a file made in a workspace and for domino-cats, where ask leaves a parsed entry pending so you can review it before launching Chrome. Record the reader’s integer count as score and set status to `self-reported`. Describe the picture separately in the pull request.

4. Run the checks and open a pull request with the entry folder only. The result tables are rebuilt after the merge.

   ```sh
   npm test
   node run.mjs check
   ```

The fast check validates structure, hashes and extraction. The pull request check also scores changed entries again, and every entry of a test whose scorer changed. Self-reported pages are not run there. A maintainer opens them by hand.

### Record fields

For a file produced directly in a workspace, use the same entry.json format as the examples. Compute SHA-256 over file bytes, using lowercase hex. This command works with Node 24:

```sh
node -e "console.log(require('node:crypto').hash('sha256',require('node:fs').readFileSync(process.argv[1])))" FILE
```

| Field | Value |
| --- | --- |
| model | Exact model name or ID, up to 128 characters |
| date | UTC timestamp like 2026-12-28T13:07:57Z, or null if unknown |
| settings | Object with effort if supplied, otherwise {} |
| promptSha256 | Hash of prompt.txt from the manifest |
| sha256 | Hash of the extracted file, null for unparseable replies |
| rawSha256 | Hash of raw.txt, null if no raw reply is available |
| status | scored, self-reported or unparseable |
| score | Integer in the test’s units, null for unparseable replies |

## Propose a test

Open a new test issue with one prompt, a visible result and a program that scores it. Explain how each condition gets harder. Use fixed or hidden inputs and a deterministic simulation. The same answer should produce the same result each time and finish in minutes. Describe how hostile answers are contained.

For a pull request, add `tests/your-id/` with prompt.txt, README.md, manifest.json, scorer.mjs and an entries folder with a reproducible example. Follow [bridge](tests/bridge/) for the manifest and table markers. The manifest contains title, file and promptSha256. Discovery is automatic.

Export `parse(source)` to reject malformed answers by throwing, `score(source)` to return a nonnegative integer (possibly asynchronously), `valid(n)` to check its range and `format(n)` to display units. Add `export const reported = true` when the number comes from the entry itself; such entries are not run in the pull request check. Add unit tests for invalid input and a known score. Document dependencies, limits and a way to see the result. Run `node run.mjs table` once to fill the tables, then the same checks as for an entry. For a readable model name in the tables, add it to labels.json.
