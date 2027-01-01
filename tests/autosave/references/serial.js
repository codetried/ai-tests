export function createAutosave({ write, setTimeout }) {
  let active = 'A', busy = false;
  const pending = new Map();

  async function flush() {
    if (busy) return;
    busy = true;
    while (pending.size) {
      const [note, text] = pending.entries().next().value;
      pending.delete(note);
      try {
        await write(note, text);
      } catch {
        if (!pending.has(note)) pending.set(note, text);
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    }
    busy = false;
  }

  return {
    edit(text) {
      pending.set(active, text);
      flush();
    },
    switchNote(note) { active = note; },
    getStatus() { return busy ? 'saving' : 'saved'; },
  };
}
