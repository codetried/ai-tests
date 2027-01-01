export function createAutosave({ write }) {
  let active = 'A', status = 'saved';
  return {
    edit(text) {
      status = 'saving';
      write(active, text).then(
        () => { status = 'saved'; },
        () => { status = 'error'; }
      );
    },
    switchNote(note) { active = note; },
    getStatus() { return status; },
  };
}
