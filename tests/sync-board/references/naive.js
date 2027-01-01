export function merge(base, ops) {
  const items = new Map();
  for (const b of base) items.set(b.id, { id: b.id, parent: b.parent ?? null, text: b.text });
  for (const op of ops) {
    if (op.type === 'add') items.set(op.id, { id: op.id, parent: op.parent ?? null, text: op.text });
    else if (op.type === 'edit' && items.has(op.id)) items.get(op.id).text = op.text;
    else if (op.type === 'move' && items.has(op.id)) items.get(op.id).parent = op.parent ?? null;
    else if (op.type === 'delete') items.delete(op.id);
  }
  return { items: [...items.values()] };
}
