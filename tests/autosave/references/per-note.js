export function createAutosave({ write }) {
  let active = 'A';
  const queues = { A: [], B: [] };

  function send(note) {
    const queue = queues[note];
    write(note, queue[0]).then(() => {
      queue.shift();
      if (queue.length) send(note);
    }, () => send(note));
  }

  return {
    edit(text) {
      if (queues[active].push(text) === 1) send(active);
    },
    switchNote(note) { active = note; },
    getStatus() { return queues[active].length ? 'saving' : 'saved'; },
  };
}
