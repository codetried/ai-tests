// All inputs are queued first. Delays and failures follow submission order across both notes.
const edit = (at, text) => ({ at, type: 'edit', text });
const open = (at, note) => ({ at, type: 'switch', note });
const typing = (gap, ...texts) => texts.map((text, i) => edit(i * gap, text));
const words = [
  ['SHIP FRIDAY', 'SHIP MONDAY'],
  ['red', 'green', 'blue'],
  ['one', 'one more', ''],
  ['v1', 'v2', 'v1', 'v3'],
  ['07:00', '08:00', '08:30', '09:00'],
  ['A', 'AB', 'ABC', 'ABCD', 'ABCD!'],
];

export const schedules = [];
function add(category, inputs, delays, failures = []) {
  schedules.push({ category, inputs, delays, failures, deadline: inputs.at(-1).at + 5000 });
}
for (const [i, texts] of words.entries())
  add('ordinary', typing(250 + i * 50, ...texts), [40 + 15 * i, 100, 75]);
for (const [i, texts] of words.entries())
  add('rapid', typing(5 + i * 4, ...texts), texts.map((_, j) => 70 + 90 * j + i * 15));
for (const [i, texts] of words.entries())
  add('reversed', typing(i ? 30 : 160, ...texts), texts.map((_, j) => 600 - j * (i ? 130 : 490)));

add('recovery', [edit(0, 'draft')], [80], [1]);
add('recovery', typing(300, 'first', 'last'), [50, 180], [2]);
add('recovery', typing(40, 'fix', 'fixed'), [100, 150], [1, 2]);
add('recovery', typing(160, 'alpha', 'beta', 'gamma'), [90, 300, 60], [2]);
add('recovery', typing(210, 'keep', ''), [140, 80, 120], [2, 3]);
add('recovery', typing(60, 'a', 'ab', 'abc', 'abcd'), [500, 300, 200, 30], [1, 4]);

add('switch', [edit(0, 'plan'), open(30, 'B'), edit(60, 'budget')], [300, 70]);
add('switch', [edit(0, 'left'), open(10, 'B'), edit(50, 'right'), open(120, 'A')], [200, 400]);
add('switch', [open(0, 'B'), edit(25, 'B1'), open(40, 'A'), edit(50, 'A1')], [500, 120]);
add('switch', [edit(0, 'a'), open(10, 'B'), edit(20, 'b'), open(30, 'A'), edit(40, 'aa')], [440, 220, 70]);
add('switch', [edit(0, 'x'), open(30, 'B'), edit(50, 'y'), edit(80, 'z'), open(150, 'A')], [500, 50, 110]);
add('switch', [edit(0, '1'), open(10, 'B'), edit(20, '2'), open(30, 'A'), edit(40, ''), open(50, 'B')], [300, 35, 40]);

export class SubmissionError extends Error {}

// The trusted clock, storage and oracle stay outside the VM. The guest sees only the
// current event and returns bounded write/timer requests and one status string.
export function runSchedule({ category, inputs, delays, failures, deadline }, turn) {
  const events = [], queue = [...inputs];
  const latest = { A: '', B: '' }, stored = { A: '', B: '' };
  let at = 0, note = 'A', request = 0, status, reason;
  const log = (type, details = {}) => events.push({ at, type, note, ...details });
  function observe(event) {
    const result = turn(event);
    for (const [op, id, key, text] of result.effects) {
      if (op === 'write') {
        const delay = delays[request] ?? 100;
        const failed = failures.includes(++request);
        log('request', { id, note: key, text, delay, request });
        queue.push({ type: failed ? 'reject' : 'commit', at: at + delay, id, note: key, text, request });
      } else if (op === 'timer') {
        queue.push({ type: 'timer', at: at + key, id });
        log('schedule', { id, delay: key });
      } else {
        const index = queue.findIndex(e => e.type === 'timer' && e.id === key);
        if (index >= 0) queue.splice(index, 1);
        log('cancel', { id: key });
      }
    }
    status = result.status;
    log('status', { status });
    if (status === 'saved') {
      const match = latest[note] === stored[note];
      log('reload', { text: stored[note], expected: latest[note], match });
      if (!match) reason ??= 'false saved';
    }
  }

  try {
    log('start');
    observe({ type: 'start' });
    while (queue.length) {
      // Stable sort preserves insertion order for same-time events.
      queue.sort((a, b) => a.at - b.at);
      if (queue[0].at > deadline) break;
      const event = queue.shift();
      at = event.at;
      if (event.type === 'switch') note = event.note;
      if (event.type === 'edit') latest[note] = event.text;
      if (event.type === 'commit') stored[event.note] = event.text;
      log(event.type, event);
      observe(event);
    }
    at = deadline;
    log('deadline');
    observe({ type: 'deadline', at });
    if (queue.length || status !== 'saved') reason ??= 'deadline';
    if (latest.A !== stored.A || latest.B !== stored.B) reason ??= 'lost edit';
  } catch (error) {
    if (!(error instanceof SubmissionError)) throw error;
    log('error', { reason: error.message });
    reason ??= error.message;
  }
  return { category, deadline, events, latest, stored, passed: !reason, reason: reason ?? null };
}
