import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { hash, json, names, read, requireThat, safe, slug } from './io.mjs';

export const ids = () => names('tests').map(slug);
export async function load(id) {
  requireThat(ids().includes(id), 'Unknown test');
  return loadDirectory('tests/' + id, id);
}

export async function loadDirectory(dir, id) {
  const { title, file, promptSha256, job, scoring } = json(dir + '/manifest.json');
  requireThat(typeof title === 'string' && /^[A-Za-z0-9 ]+$/.test(title) &&
    typeof file === 'string' && /^[a-z]+\.[a-z]+$/.test(file) &&
    [job, scoring].every(s => typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9 ,.()/-]{0,79}$/.test(s)),
  'Bad manifest in ' + dir);
  const prompt = read(dir + '/prompt.txt');
  requireThat(hash(prompt) === promptSha256, id + ' prompt hash mismatch');
  const scorer = await import(pathToFileURL(safe(dir + '/scorer.mjs')));
  return { id, dir, title, file, promptSha256, prompt, scorer, job, scoring };
}

// One pass over the lines, so that a megabyte of open fences costs no more than plain text.
function fenced(raw) {
  const blocks = [];
  let open = null;
  for (const line of raw.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    if (open === null) {
      if (line.startsWith('```') && line.endsWith('\n')) open = [];
    } else if (/^```[ \t]*\r?\n?$/.test(line)) {
      blocks.push(open.join(''));
      open = null;
    } else open.push(line);
  }
  return blocks;
}

export function extract(test, raw) {
  const blocks = fenced(raw);
  if (blocks.length > 1) return null;
  const source = blocks[0] ?? raw;
  try { test.scorer.parse(source); } catch { return null; }
  return source;
}

export function modelName(value) {
  requireThat(typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9 ._:/+@-]{0,127}$/.test(value)
    && value.trim() === value, 'Invalid model name');
  return value;
}

function fields(record, keys) {
  const expected = keys ? keys.split(' ') : [];
  return record && typeof record === 'object' && !Array.isArray(record) &&
    Object.keys(record).length === expected.length &&
    expected.every(key => Object.hasOwn(record, key));
}

export function entry(test, name) {
  const dir = test.dir + '/entries/' + slug(name);
  const r = json(dir + '/entry.json');
  const ensure = (ok, what) => requireThat(ok, dir + ': invalid ' + what);
  ensure(fields(r, 'model date settings promptSha256 sha256 rawSha256 status score'), 'set of fields in entry.json');
  modelName(r.model);
  ensure(r.date === null || (/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/.test(r.date) && !Number.isNaN(Date.parse(r.date))), 'date');
  ensure(fields(r.settings, '') || (fields(r.settings, 'effort') &&
    typeof r.settings.effort === 'string' && /^[a-z0-9_-]{1,32}$/.test(r.settings.effort)), 'settings');
  ensure(r.promptSha256 === test.promptSha256, 'promptSha256');
  const expected = ['entry.json'];
  let source = null;
  if (r.status === 'unparseable') {
    ensure(r.score === null && r.sha256 === null && r.rawSha256 !== null, 'record of an unparseable reply');
  } else {
    ensure(r.status === (test.scorer.reported ? 'self-reported' : 'scored'), 'status');
    ensure(Number.isSafeInteger(r.score) && r.score >= 0 && test.scorer.valid(r.score), 'score');
    expected.push(test.file);
    source = read(dir + '/' + test.file);
    ensure(hash(source) === r.sha256, 'sha256');
    test.scorer.parse(source);
  }
  if (r.rawSha256 !== null) {
    expected.push('raw.txt');
    const raw = read(dir + '/raw.txt');
    ensure(hash(raw) === r.rawSha256 && extract(test, raw) === source, 'raw.txt');
  }
  ensure(JSON.stringify(names(dir)) === JSON.stringify(expected.sort()), 'set of files');
  return { dir, name, source, ...r };
}

export async function verify(test, record) {
  if (record.source === null) return;
  const actual = await test.scorer.score(record.source);
  requireThat(actual === record.score, record.dir + ' score mismatch, got ' + actual);
  console.log(record.dir, test.scorer.format(actual));
}

export function table(text, rows) {
  const start = '<!-- results -->', end = '<!-- /results -->';
  const [before, rest, extra] = text.split(start);
  requireThat(extra === undefined && rest?.split(end).length === 2, 'Invalid table markers');
  return before + start + '\n' + rows.join('\n') + '\n' + end + rest.split(end)[1];
}

export function update(file, rows, write) {
  const old = read(file);
  const next = table(old, rows);
  if (old === next) return false;
  if (write) writeFileSync(safe(file), next);
  else console.log(file + ': table will change after the merge');
  return true;
}

const labels = json('labels.json');
Object.values(labels).forEach(modelName);
export const displayName = model => {
  const id = model.toLowerCase();
  return Object.hasOwn(labels, id) ? labels[id] : '`' + model + '`';
};

// An entry is scored again when it changed, or when anything its score depends on did.
export function affected(test, record, changed) {
  const shared = p => /^(lib\/|run\.mjs$|package(-lock)?\.json$)/.test(p) ||
    (p.startsWith(test.dir + '/') && !p.startsWith(test.dir + '/entries/') && !p.endsWith('.md'));
  return changed.some(p => p.startsWith(record.dir + '/') || shared(p));
}

export function records(test) {
  // Git omits the empty directory until the first submission arrives.
  if (!names(test.dir).includes('entries')) return [];
  return names(test.dir + '/entries').map(name => entry(test, name));
}

export async function check(write, changed) {
  const summary = ['| Test | Job | Scoring | Results by model |', '| --- | --- | --- | --- |'];
  for (const id of ids()) {
    const test = await load(id);
    const rows = ['| Model | ' + (test.scorer.reported ? 'Self-reported' : 'Result') + ' |', '| --- | --- |'];
    const results = [];
    const models = new Set();
    for (const r of records(test)) {
      const { name } = r;
      const label = displayName(r.model);
      const identity = label.replaceAll('`', '').toLowerCase();
      requireThat(!models.has(identity), 'Duplicate model in ' + id);
      models.add(identity);
      if (changed && affected(test, r, changed)) {
        if (test.scorer.reported) console.log(r.dir, 'self-reported, open it by hand');
        else await verify(test, r);
      }
      const result = r.source === null ? 'unparseable' : test.scorer.format(r.score);
      rows.push('| [' + label + '](entries/' + name + '/) | ' + result + ' |');
      results.push('[' + label + '](' + r.dir + '/) ' + result);
    }
    update(test.dir + '/README.md', rows, write);
    summary.push('| [' + test.title + '](' + test.dir + '/) | ' +
      test.job + ' | ' + test.scoring + ' | ' + results.join('<br>') + ' |');
    console.log(id, models.size, 'records');
  }
  update('README.md', summary, write);
}
