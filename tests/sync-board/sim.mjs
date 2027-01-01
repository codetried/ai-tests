// Deterministic offline-first collaborative outline merge simulator (30 schedules).
export const maxScore = 30;

const add = (opId, actor, lamport, id, parent, text) => ({ opId, actor, lamport, type: 'add', id, parent, text });
const edit = (opId, actor, lamport, id, text) => ({ opId, actor, lamport, type: 'edit', id, text });
const move = (opId, actor, lamport, id, parent) => ({ opId, actor, lamport, type: 'move', id, parent });
const del = (opId, actor, lamport, id) => ({ opId, actor, lamport, type: 'delete', id });

const baseTwo = [
  { id: 'a', parent: null, text: 'Plan' },
  { id: 'b', parent: null, text: 'Build' },
];
const baseTree = [
  { id: 'a', parent: null, text: 'Root A' },
  { id: 'b', parent: 'a', text: 'Child B' },
  { id: 'c', parent: 'b', text: 'Leaf C' },
  { id: 'd', parent: null, text: 'Root D' },
];

export const schedules = [
  // 1-6: concurrent inserts
  { category: 'inserts', base: [], ops: [add('o1', 'u1', 1, 'x', null, 'Alpha'), add('o2', 'u2', 1, 'y', null, 'Beta')] },
  { category: 'inserts', base: baseTwo, ops: [add('o1', 'u1', 2, 'c', 'a', 'Spec'), add('o2', 'u2', 2, 'd', 'b', 'Tests')] },
  { category: 'inserts', base: baseTwo, ops: [add('o2', 'u2', 3, 'z', 'a', 'Z'), add('o1', 'u1', 2, 'm', 'a', 'M')] },
  { category: 'inserts', base: baseTwo, ops: [add('o1', 'u1', 2, 'c', 'missing', 'Orphan'), add('o2', 'u2', 3, 'd', null, 'Keep')] },
  { category: 'inserts', base: [], ops: [add('o1', 'u1', 1, 'p', null, 'P'), add('o2', 'u2', 2, 'q', 'p', 'Q'), add('o3', 'u1', 3, 'r', 'q', 'R')] },
  { category: 'inserts', base: baseTwo, ops: [add('o1', 'u2', 2, 'n1', 'a', 'One'), add('o2', 'u1', 2, 'n2', 'a', 'Two'), add('o3', 'u3', 2, 'n0', 'a', 'Zero')] },

  // 7-12: edit vs delete (delete wins permanently, hides subtree)
  { category: 'edit-delete', base: baseTwo, ops: [edit('o1', 'u1', 5, 'a', 'Updated'), del('o2', 'u2', 2, 'a')] },
  { category: 'edit-delete', base: baseTwo, ops: [del('o1', 'u1', 2, 'a'), edit('o2', 'u2', 9, 'a', 'Zombie')] },
  { category: 'edit-delete', base: baseTree, ops: [del('o1', 'u1', 3, 'a'), edit('o2', 'u2', 5, 'c', 'Edited leaf')] },
  { category: 'edit-delete', base: baseTree, ops: [del('o1', 'u1', 3, 'b'), add('o2', 'u2', 4, 'e', 'b', 'Under deleted')] },
  { category: 'edit-delete', base: baseTwo, ops: [edit('o1', 'u1', 3, 'a', 'First'), edit('o2', 'u2', 3, 'a', 'Second')] },
  { category: 'edit-delete', base: baseTwo, ops: [edit('o1', 'u2', 4, 'b', 'Newer'), edit('o2', 'u1', 2, 'b', 'Older')] },

  // 13-18: concurrent moves
  { category: 'moves', base: baseTree, ops: [move('o1', 'u1', 2, 'd', 'a'), move('o2', 'u2', 4, 'd', 'b')] },
  { category: 'moves', base: baseTree, ops: [move('o1', 'u2', 3, 'd', 'b'), move('o2', 'u1', 3, 'd', null)] },
  { category: 'moves', base: baseTree, ops: [move('o1', 'u1', 2, 'b', 'd'), edit('o2', 'u2', 3, 'b', 'Moved B')] },
  { category: 'moves', base: baseTree, ops: [move('o1', 'u1', 5, 'b', 'd'), del('o2', 'u2', 2, 'b')] },
  { category: 'moves', base: baseTree, ops: [move('o1', 'u1', 2, 'c', 'missing'), edit('o2', 'u2', 3, 'c', 'Valid')] },
  { category: 'moves', base: baseTree, ops: [move('o1', 'u1', 3, 'c', null), move('o2', 'u2', 2, 'b', 'd')] },

  // 19-24: duplicate & out-of-order ops
  { category: 'duplicates', base: baseTwo, ops: [edit('o1', 'u1', 2, 'a', 'Once'), edit('o1', 'u1', 2, 'a', 'Once')] },
  { category: 'duplicates', base: [], ops: [add('o1', 'u1', 1, 'k', null, 'Key'), add('o1', 'u1', 1, 'k', null, 'Key'), edit('o2', 'u1', 2, 'k', 'Val')] },
  { category: 'duplicates', base: baseTwo, ops: [del('o1', 'u1', 2, 'a'), edit('o2', 'u2', 1, 'a', 'Old'), del('o1', 'u1', 2, 'a')] },
  { category: 'duplicates', base: baseTree, ops: [add('o3', 'u1', 3, 'e', 'x', 'Child'), add('o1', 'u1', 1, 'x', null, 'Parent'), add('o3', 'u1', 3, 'e', 'x', 'Child')] },
  { category: 'duplicates', base: baseTwo, ops: [edit('o2', 'u2', 4, 'a', 'Final'), edit('o1', 'u1', 1, 'a', 'Early'), edit('o2', 'u2', 4, 'a', 'Final')] },
  { category: 'duplicates', base: baseTwo, ops: [add('o1', 'u1', 2, 'a', null, 'Duplicate add'), edit('o2', 'u2', 3, 'a', 'Keep text')] },

  // 25-30: cycle prevention (self-parent & mutual ancestor swaps)
  { category: 'cycles', base: baseTree, ops: [move('o1', 'u1', 2, 'a', 'a')] },
  { category: 'cycles', base: baseTree, ops: [move('o1', 'u1', 2, 'a', 'b')] },
  { category: 'cycles', base: baseTree, ops: [move('o1', 'u1', 2, 'a', 'c')] },
  { category: 'cycles', base: baseTree, ops: [move('o1', 'u1', 2, 'a', 'd'), move('o2', 'u2', 3, 'd', 'a')] },
  { category: 'cycles', base: baseTree, ops: [move('o1', 'u1', 2, 'd', 'b'), move('o2', 'u2', 3, 'a', 'd')] },
  { category: 'cycles', base: baseTree, ops: [move('o1', 'u1', 2, 'b', 'd'), move('o2', 'u2', 3, 'd', 'c')] },
];

function cmpStr(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function cmpOp(a, b) {
  return (a.lamport - b.lamport) || cmpStr(a.actor, b.actor) || cmpStr(a.opId, b.opId);
}

// Reference canonical CRDT-like resolver used as the ground truth oracle.
export function referenceMerge(base, ops) {
  const nodes = new Map();
  for (const item of base) {
    nodes.set(item.id, { id: item.id, parent: item.parent ?? null, text: item.text, deleted: false });
  }
  const seen = new Set();
  const ordered = [];
  for (const op of ops) {
    if (seen.has(op.opId)) continue;
    seen.add(op.opId);
    ordered.push(op);
  }
  ordered.sort(cmpOp);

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

  for (const op of ordered) {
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
    } else {
      throw Error(`Unknown operation type: ${op.type}`);
    }
  }

  // Emit only live items reachable from root via live ancestors, sorted by (parent, id).
  const live = [];
  function isVisible(node) {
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
  for (const node of nodes.values()) {
    if (isVisible(node)) live.push({ id: node.id, parent: node.parent, text: node.text });
  }
  live.sort((a, b) => cmpStr(a.parent ?? '', b.parent ?? '') || cmpStr(a.id, b.id));
  return { items: live };
}

export function normalizeOutput(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return null;
  const out = [];
  const ids = new Set();
  for (const item of raw.items) {
    if (!item || typeof item !== 'object') return null;
    if (typeof item.id !== 'string' || typeof item.text !== 'string') return null;
    if (!(item.parent === null || typeof item.parent === 'string')) return null;
    if (ids.has(item.id)) return null;
    ids.add(item.id);
    out.push({ id: item.id, parent: item.parent, text: item.text });
  }
  out.sort((a, b) => cmpStr(a.parent ?? '', b.parent ?? '') || cmpStr(a.id, b.id));
  return { items: out };
}
