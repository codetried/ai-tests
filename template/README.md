# Packing

`[2, 4, 7]` fills 13 kg of a 14 kg bag.

## The job

Pick a subset of the four weights in the [prompt](prompt.txt).

## How it is scored

Add the weights. Going over 14 kg scores zero.

## Results

<!-- results -->
<!-- /results -->

## Watch it

Read the array in the answer and add up the weights.

## Run it

After copying this folder to `tests/packing` and creating `entries/`, run
`node run.mjs ask packing --model MODEL` from the repository root.

## Limits

Use each weight at most once. The scorer only reads JSON.

## Files

[Prompt](prompt.txt) · [Manifest](manifest.json) · [Scorer](scorer.mjs)
