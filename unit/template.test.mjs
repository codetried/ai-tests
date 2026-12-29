import test from 'node:test';
import assert from 'node:assert/strict';
import { extract, loadDirectory, table } from '../lib/core.mjs';
import { read } from '../lib/io.mjs';

test('the starter test loads, extracts and scores a packing list', async () => {
  const example = await loadDirectory('template', 'packing');
  assert.equal(example.file, 'weights.json');
  assert.match(table(read('template/README.md'), ['row']), /\nrow\n/);
  const { scorer } = example;
  const n = await scorer.score(extract(example, '[2,4,7]'));
  assert.ok(scorer.valid(n));
  assert.equal(scorer.format(n), '13 kg');
  assert.equal(await scorer.score('[9,7]'), 0);
  for (const bad of ['[2,2]', '[3]', '{}', 'text']) assert.equal(extract(example, bad), null);
});
