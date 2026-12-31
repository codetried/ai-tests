# It said Saved

![Both editors say SHIP MONDAY. After reload the serial queue still shows Monday and the buggy starter shows Friday.](../../docs/autosave.webp)

## The job

Fix a note editor that sometimes loses a change after showing **Saved**. Keep the editor API, retry temporary failures and protect edits when the user switches notes. Submit one JavaScript module named `autosave.js`.

## How it is scored

Each safe schedule earns one point. The same 30 schedules run for every submission, six in each group.

| Group | What changes |
| --- | --- |
| Ordinary | The user pauses between edits. |
| Rapid | Edits arrive in bursts and writes take progressively longer. |
| Reversed | Overlapping writes can commit in reverse order. |
| Recovery | One or two requests fail before storage recovers. |
| Switching | The user moves between two notes as writes finish. |

Storage commits on completion. The last write to finish wins. After every event the clock drains Promise jobs and the judge reads the badge. Every **Saved** observation triggers a simulated reload of the active note. A single mismatch loses the point even if a later request fixes storage.

At 5,000 simulated ms after the final input, both notes must contain their latest text, the badge must say **Saved**, and all timers and writes must have finished. Uncaught errors, unhandled rejections and execution budget overruns also lose the point. The [prompt](prompt.txt) gives the full contract and limits.

## Results

<!-- results -->
| Model | Result |
| --- | --- |
<!-- /results -->

## Watch it

From the repository root with Node 24, run `npm ci` and `node run.mjs view autosave`. Open the [local replay](http://127.0.0.1:8000/tests/autosave/). Press Ctrl+C to stop the server.

The viewer runs the [serial queue](references/serial.js) and [buggy starter](references/starter.js) in the scorer and sends their traces to the browser. These examples are separate from model results. Pick any schedule, pause, drag the timeline or jump to **End**.

Schedule 13 starts with `SHIP FRIDAY`. At 160 ms the user changes it to `SHIP MONDAY`. In the starter, Monday commits at 270 ms. Friday finishes at 600 ms and overwrites it while the badge still says **Saved**.

## Run it

```sh
node run.mjs prompt autosave
node run.mjs score autosave tests/autosave/references/starter.js
node run.mjs score autosave tests/autosave/references/serial.js
node run.mjs score autosave tests/autosave/references/per-note.js
node run.mjs ask autosave --model MODEL
```

Replace the score command's path with your repository-relative submission path. The starter scores 9/30. The serial queue and [independent note queues](references/per-note.js) each score 30/30. For the full event log, call `await simulate(source)` from the [scorer](scorer.mjs) with the module text.

## Limits

One attempt per model. The fixed schedules cover a single editor and two notes. A reload reads committed text without restarting the editor. This test does not simulate browser crashes, permanent outages or conflicts between devices.

Each schedule runs in fresh QuickJS with a 16 MiB heap and a 512 KiB stack. The [worker](worker.mjs) tracks Promise rejections and bounds execution. The [simulator](sim.mjs) owns the clock, writes and grading outside the VM. Read [SECURITY.md](../../SECURITY.md) before running unfamiliar code.
