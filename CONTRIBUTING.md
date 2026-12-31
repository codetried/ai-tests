# Contributing to AI tests

Use Node 24 and `npm ci` at the repository root. Read [SECURITY.md](SECURITY.md) before running unfamiliar code.

## Submit a result

1. **Check the test's results.** We keep one final result per model per test. Use an unlisted model's exact API ID and the same prompt and conditions as everyone else.
2. **Ask once.** Replace `MODEL` with an installed ID. This example uses LM Studio.

   ```sh
   node run.mjs ask bridge --base-url http://127.0.0.1:1234/v1 --model MODEL
   ```

   The runner appends `/chat/completions` and sends one user message. Optional `--effort` sets `reasoning_effort`. Set `OPENAI_API_KEY` only for a trusted HTTPS endpoint. HTTP requests omit it.

3. **Check the saved folder.** Keep the answer bytes intact. The runner saves `raw.txt`, extracts one fenced block or the whole message and scores autosave, bridge, rocket and six-tiles. An unparseable answer keeps just `raw.txt` and `entry.json`. Keep that result as it stands.
4. **For domino cats**, review the page in isolation. Run `node run.mjs score domino-cats FILE` with the repository-relative HTML path. Set `score` to the integer the page reported and `status` to `self-reported` in `entry.json`. Describe the picture separately in the pull request.
5. **Inspect every file for secrets.** Copy the saved folder to `tests/ID/entries/SLUG/`. Use lowercase letters, digits and hyphens starting with a letter or digit. No links, extra files or absolute paths. Files are limited to 1 MiB and records to 8 KiB.
6. **Run the checks** and open a pull request with just that entry folder. Tables update after merge.

```sh
npm test
node run.mjs check
```

### Files produced directly in a workspace

Give the model the exact prompt in an empty workspace. Copy the unchanged file to `tests/ID/entries/SLUG/` and score it with `node run.mjs score TEST FILE`, using the path from the repository root. Follow an [example record](tests/bridge/entries/astra/entry.json).

Compute SHA-256 over file bytes, using lowercase hex. This command works with Node 24:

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

[Open an issue](https://github.com/codetried/ai-tests/issues/new?template=test.yml) with one prompt, a visible result and a scoring rule. Explain how conditions get harder, how to reproduce a score in minutes and how to contain hostile answers.

- Copy [template/](template/) to `tests/your-id/`. Replace the packing example and add `entries/` with a reproducible submission. Discovery is automatic.
- Set `title`, `job`, `scoring`, `file` and `promptSha256` in the manifest. Use short plain text for the job and scoring. Hash the exact prompt bytes with the command above.
- Export `parse(source)` to throw on bad input, `score(source)` to return a nonnegative integer or a promise for one, `valid(n)` to check its range and `format(n)` to display units. Export `reported = true` if the answer supplies its own count.
- Include a picture, viewing instructions, limits and file links. Keep the README result markers. Add unit tests for invalid input and a known score. Run the checks above.

## Review checklist for maintainers

- [ ] Inspect workflows, dependencies, runners and scorers before executing code. Use an isolated machine without secrets.
- [ ] Confirm the model ID and aliases in [labels.json](labels.json). Check for duplicates, prompt changes, edits to answers, credentials, links and unrelated files.
- [ ] Check that `npm test` and `node run.mjs check` pass. The latter verifies records, hashes and extraction.
- [ ] Confirm the pull request workflow rescored changed entries and entries affected by scorer or shared runner changes. Review self-reported pages manually in isolation. Compare the count and the visible result.
- [ ] For new tests, check fixed inputs, resource limits, reproducibility and rejection of malformed answers.
- [ ] Leave generated result tables to the Tables workflow on `main`. Check its diff after merge.
