function cmpStr(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function merge(base, ops) {
  const nodes = new Map();
  for (const item of base) {
    nodes.set(item.id, { id: item.id, parent: item.parent ?? null, text: item.text, deleted: false });
  }
  const seen = new Set();
  const unique = [];
  for (const op of ops) {
    if (seen.has(op.opId)) continue;
    seen.add(op.opId);
    unique.push(op);
  }
  unique.sort((a, b) => (a.lamport - b.lamport) || cmpStr(a.actor, b.actor) || cmpStr(a.opId, b.opId));

  function wouldCycle(id, targetParent) {
    let cur = targetParent;
    const guard = new Set();
    while (cur !== null) {
      if (cur === id || guard.has(cur)) return true;
      guard.add(cur);
      const node = nodes.get(cur);
      cur = node ? node.parent : null;
    }
    return false;
  }

  for (const op of unique) {
    if (op.type === 'add') {
      if (nodes.has(op.id)) continue;
      if (op.parent !== null && !nodes.has(op.parent)) continue;
      nodes.set(op.id, { id: op.id, parent: op.parent ?? null, text: op.text, deleted: false });
    } else if (op.type === 'edit') {
      const node = nodes.get(op.id);
      if (node && !node.deleted) node.text = op.text;
    } else if (op.type === 'move') {
      const node = nodes.get(op.id);
      if (!node || node.deleted) continue;
      const target = op.parent ?? null;
      if (target !== null && (!nodes.has(target) || nodes.get(target).deleted)) continue;
      if (wouldCycle(op.id, target)) continue;
      node.parent = target;
    } else if (op.type === 'delete') {
      const node = nodes.get(op.id);
      if (node) node.deleted = true;
    }
  }

  function visible(node) {
    let cur = node;
    const guard = new Set();
    while (cur) {
      if (cur.deleted || guard.has(cur.id)) return false;
      guard.add(cur.id);
      if (cur.parent === null) return true;
      cur = nodes.get(cur.parent);
    }
    return false;
  }

  const live = [];
  for (const node of nodes.values()) {
    if (visible(node)) live.push({ id: node.id, parent: node.parent, text: node.text });
  }
  live.sort((a, b) => cmpStr(a.parent ?? '', b.parent ?? '') || cmpStr(a.id, b.id));
  return { items: live };
}
