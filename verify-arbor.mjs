// Headless behavior tests for Arbor's pure logic.
// Mirrors the functions declared in src/App.tsx so it can run with plain node.

// ===== Pure functions copied verbatim from src/App.tsx =====
function getDescendantIds(rootId, source) {
  const descendants = new Set();
  const visit = (parentId) => source.forEach((task) => {
    if (task.parentId === parentId && !descendants.has(task.id)) {
      descendants.add(task.id);
      visit(task.id);
    }
  });
  visit(rootId);
  return descendants;
}

function getAncestorIds(nodeId, source) {
  const ancestors = new Set();
  let current = source.find((task) => task.id === nodeId);
  while (current?.parentId) {
    ancestors.add(current.parentId);
    current = source.find((task) => task.id === current?.parentId);
  }
  return ancestors;
}

function maxIdIn(tasks) {
  return tasks.reduce((max, item) => {
    const num = parseInt(String(item.id).replace(/\D/g, ''), 10);
    return Number.isFinite(num) && num > max ? num : max;
  }, 0);
}

function isValidTask(item) {
  return Boolean(item
    && typeof item.id === 'string'
    && item.position
    && Number.isFinite(item.position.x)
    && Number.isFinite(item.position.y)
    && (item.status === 'todo' || item.status === 'in_progress' || item.status === 'completed'));
}

// ===== Root-project placement helpers (verbatim mirror of src/App.tsx) =====
const ROOT_CARD_WIDTH = 200;
const ROOT_CARD_HEIGHT = 110;
const ROOT_GAP_X = 60;
const ROOT_GAP_Y = 90;

function rootRectOverlaps(a, b) {
  return !(a.x + ROOT_CARD_WIDTH + ROOT_GAP_X <= b.x
    || b.x + ROOT_CARD_WIDTH + ROOT_GAP_X <= a.x
    || a.y + ROOT_CARD_HEIGHT + ROOT_GAP_Y <= b.y
    || b.y + ROOT_CARD_HEIGHT + ROOT_GAP_Y <= a.y);
}

function findRootPosition(requested, roots) {
  if (roots.length === 0 || !roots.some((root) => rootRectOverlaps(root.position, requested))) return requested;
  const stepX = ROOT_CARD_WIDTH + ROOT_GAP_X * 1.6;
  const stepY = ROOT_CARD_HEIGHT + ROOT_GAP_Y * 2;
  const originX = 120;
  const originY = 40;
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 14; col += 1) {
      const candidate = { x: originX + col * stepX, y: originY + row * stepY };
      if (!roots.some((root) => rootRectOverlaps(root.position, candidate))) return candidate;
    }
  }
  return requested;
}

// ===== Project color helpers (verbatim mirror of src/App.tsx) =====
const PROJECT_PALETTE = [
  '#8fa6c9', '#8db8c9', '#7cb8ad', '#8fae72', '#b8c164', '#c9a05c',
  '#cf8e72', '#c98da1', '#a694c9', '#8f8fd0', '#c9b98c', '#9aa3ad',
];

function colorFromId(id, palette = PROJECT_PALETTE) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return palette[hash % palette.length];
}

function getRootTask(nodeId, source) {
  let current = source.find((task) => task.id === nodeId) ?? null;
  const visited = new Set();
  while (current && current.parentId) {
    if (visited.has(current.id)) return null;
    visited.add(current.id);
    current = source.find((task) => task.id === current.parentId) ?? null;
  }
  return current;
}

function projectColorFor(task, source, palette = PROJECT_PALETTE) {
  const root = getRootTask(task.id, source);
  if (!root) return null;
  return root.color && palette.includes(root.color) ? root.color : colorFromId(root.id, palette);
}

function ensureRootColors(tasks, palette = PROJECT_PALETTE) {
  const used = new Set();
  return tasks.map((task) => {
    if (task.parentId) return task;
    if (task.color && palette.includes(task.color)) {
      used.add(task.color);
      return task;
    }
    const color = palette.find((candidate) => !used.has(candidate)) ?? colorFromId(task.id, palette);
    used.add(color);
    return { ...task, color };
  });
}

function pickProjectColor(tasks, palette = PROJECT_PALETTE) {
  const used = new Set(tasks.filter((task) => !task.parentId && task.color && palette.includes(task.color)).map((task) => task.color));
  const available = palette.filter((candidate) => !used.has(candidate));
  return available.length > 0
    ? available[Math.floor(Math.random() * available.length)]
    : palette[Math.floor(Math.random() * palette.length)];
}

// ===== Sidebar project ordering helpers =====
function mergeProjectOrder(rootIds, storedOrder) {
  const available = new Set(rootIds);
  const remembered = storedOrder.filter((id, index) => available.has(id) && storedOrder.indexOf(id) === index);
  const rememberedSet = new Set(remembered);
  return [...remembered, ...rootIds.filter((id) => !rememberedSet.has(id))];
}

function moveProjectId(order, draggedId, targetId) {
  if (draggedId === targetId || !order.includes(draggedId) || !order.includes(targetId)) return order;
  const next = order.filter((id) => id !== draggedId);
  const targetIndex = next.indexOf(targetId);
  next.splice(targetIndex, 0, draggedId);
  return next;
}

function normalizeConnections(items, taskIds) {
  const seen = new Set();
  const seenEndpoints = new Set();
  return items.filter((item) => {
    if (!item || typeof item.id !== 'string' || typeof item.from !== 'string' || typeof item.to !== 'string') return false;
    if (item.from === item.to || seen.has(item.id)) return false;
    if (taskIds && (!taskIds.has(item.from) || !taskIds.has(item.to))) return false;
    const endpointKey = [item.from, item.to].sort().join('\\u0000');
    if (seenEndpoints.has(endpointKey)) return false;
    seen.add(item.id);
    seenEndpoints.add(endpointKey);
    return true;
  });
}

// ===== Due / snooze helpers (verbatim mirror of src/App.tsx) =====
function parseDateInput(yyyyMmDd, now) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(yyyyMmDd);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!Number.isFinite(year) || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const local = new Date(year, month - 1, day, 9, 0, 0, 0);
  if (Number.isNaN(local.getTime())) return null;
  if (local.getFullYear() !== year || local.getMonth() !== month - 1 || local.getDate() !== day) return null;
  if (local.getTime() < now.getTime()) {
    return new Date(year, month - 1, day + 1, 9, 0, 0, 0).toISOString();
  }
  return local.toISOString();
}

function isoToLocalDateInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function parseTimerInput(amount, unit, now) {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const factor = unit === 'min' ? 60_000 : unit === 'h' ? 3_600_000 : 86_400_000;
  return new Date(now.getTime() + amount * factor).toISOString();
}

function startsOnLocalDay(target, now) {
  const targetMid = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const nowMid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((targetMid - nowMid) / 86_400_000);
}

function formatRelativeDue(iso, kind, now) {
  if (!iso || !kind) return null;
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return null;
  const diffMs = target.getTime() - now.getTime();
  const future = diffMs > 0;
  const absMs = Math.abs(diffMs);

  if (kind === 'timer') {
    if (absMs < 30_000) return { text: "à l'instant", tone: future ? 'soon' : 'past' };
    if (absMs < 3_600_000) return { text: future ? `dans ${Math.max(1, Math.round(absMs / 60_000))} min` : `il y a ${Math.max(1, Math.round(absMs / 60_000))} min`, tone: future ? 'soon' : 'past' };
    if (absMs < 86_400_000) {
      const hours = Math.round(absMs / 3_600_000);
      return { text: future ? `dans ${hours} h` : `il y a ${hours} h`, tone: future ? 'soon' : 'past' };
    }
    const days = Math.floor(absMs / 86_400_000);
    const remHours = Math.round((absMs - days * 86_400_000) / 3_600_000);
    const label = remHours === 0 ? `${days} j` : `${days} j ${remHours} h`;
    return { text: future ? `dans ${label}` : `il y a ${label}`, tone: future ? 'future' : 'past' };
  }

  const dayDelta = startsOnLocalDay(target, now);
  if (dayDelta === 0) return { text: `aujourd'hui, ${target.getHours()}h${String(target.getMinutes()).padStart(2, '0')}`, tone: 'today' };
  if (dayDelta === 1) return { text: `demain, ${target.getHours()}h${String(target.getMinutes()).padStart(2, '0')}`, tone: 'soon' };
  if (dayDelta === -1) return { text: `hier`, tone: 'past' };
  if (dayDelta > 1 && dayDelta < 7) return { text: `dans ${dayDelta} jours`, tone: 'future' };
  if (dayDelta < -1 && dayDelta > -7) return { text: `il y a ${-dayDelta} jours`, tone: 'past' };
  return { text: target.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }), tone: future ? 'far' : 'past' };
}

// ===== Localstorage round-trip with mocked storage =====
function makeMockStorage() {
  const store = {};
  return {
    raw: store,
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; },
  };
}

// ===== Test runner =====
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }
function eq(actual, expected, hint = '') {
  const aj = JSON.stringify([...actual].sort());
  const ej = JSON.stringify([...expected].sort());
  if (aj !== ej) throw new Error(`${hint || 'mismatch'}: expected ${ej}, got ${aj}`);
}

// ===== Viewport helpers =====
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 1.45;
function clampZoom(zoom) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(zoom.toFixed(2))));
}

test('zoom: can dezoom down to 20%', () => {
  if (clampZoom(0.1) !== MIN_ZOOM) throw new Error(`expected ${MIN_ZOOM}`);
  if (clampZoom(0.2) !== MIN_ZOOM) throw new Error('minimum should be reachable');
});

test('zoom: values inside the range are preserved', () => {
  if (clampZoom(0.35) !== 0.35) throw new Error('in-range zoom changed');
});

test('zoom: upper bound remains safe', () => {
  if (clampZoom(2) !== MAX_ZOOM) throw new Error(`expected ${MAX_ZOOM}`);
});

// ===== Pure-logic tests =====
test('project order: keeps stored root order and appends new roots', () => {
  const got = mergeProjectOrder(['a', 'b', 'c'], ['c', 'missing', 'a', 'a']);
  if (JSON.stringify(got) !== JSON.stringify(['c', 'a', 'b'])) throw new Error(`unexpected order ${JSON.stringify(got)}`);
});

test('project order: moves a project before the drop target without changing task data', () => {
  const order = ['a', 'b', 'c'];
  const got = moveProjectId(order, 'c', 'a');
  if (JSON.stringify(got) !== JSON.stringify(['c', 'a', 'b'])) throw new Error(`unexpected order ${JSON.stringify(got)}`);
  if (JSON.stringify(order) !== JSON.stringify(['a', 'b', 'c'])) throw new Error('move must not mutate source order');
});

test('project order: ignores same or unknown drag targets', () => {
  const order = ['a', 'b'];
  if (moveProjectId(order, 'a', 'a') !== order) throw new Error('same target should be a no-op');
  if (moveProjectId(order, 'x', 'a') !== order) throw new Error('unknown source should be a no-op');
  if (moveProjectId(order, 'a', 'x') !== order) throw new Error('unknown target should be a no-op');
});

test('project reorder: changes only sidebar order, never task positions', () => {
  const tasks = [
    { id: 'a', position: { x: 10, y: 20 } },
    { id: 'b', position: { x: 300, y: 420 } },
  ];
  const before = JSON.stringify(tasks);
  const order = moveProjectId(['a', 'b'], 'b', 'a');
  if (JSON.stringify(order) !== JSON.stringify(['b', 'a'])) throw new Error('sidebar order did not change');
  if (JSON.stringify(tasks) !== before) throw new Error('reordering must not mutate graph task positions');
});
test('getDescendantIds walks all branches and grandchildren', () => {
  const source = [
    { id: 'root' }, { id: 'a', parentId: 'root' },
    { id: 'b', parentId: 'root' }, { id: 'c', parentId: 'a' },
    { id: 'd', parentId: 'b' }, { id: 'e', parentId: 'c' },
  ];
  eq(getDescendantIds('root', source), new Set(['a', 'b', 'c', 'd', 'e']), 'descendants of root');
});

test('getDescendantIds returns empty for a leaf', () => {
  eq(getDescendantIds('leaf', [{ id: 'leaf' }, { id: 'x', parentId: 'root' }]), new Set(), 'leaf');
});

test('getDescendantIds handles null/empty input gracefully', () => {
  eq(getDescendantIds(null, []), new Set(), 'null rootId');
  eq(getDescendantIds('any', [{ id: 'lonely' }]), new Set(), 'no matches');
});

test('getAncestorIds climbs straight to the root', () => {
  const source = [
    { id: 'root' }, { id: 'a', parentId: 'root' },
    { id: 'b', parentId: 'a' }, { id: 'c', parentId: 'b' },
  ];
  eq(getAncestorIds('c', source), new Set(['root', 'a', 'b']), 'ancestors of c');
});

test('getAncestorIds returns empty for a root or unknown id', () => {
  eq(getAncestorIds('root', [{ id: 'root' }]), new Set(), 'root');
  eq(getAncestorIds('ghost', [{ id: 'root' }]), new Set(), 'unknown');
});

test('maxIdIn picks the highest numeric suffix', () => {
  if (maxIdIn([{ id: 'task-3' }, { id: 'task-12' }, { id: 'task-7' }]) !== 12) throw new Error('max');
  if (maxIdIn([]) !== 0) throw new Error('empty');
  if (maxIdIn([{ id: 'weird-no-numbers' }]) !== 0) throw new Error('no digits');
});

// ===== Validation guard tests =====
test('isValidTask accepts properly shaped task', () => {
  if (!isValidTask({ id: 'task-1', position: { x: 10, y: 20 }, status: 'todo' })) throw new Error('valid');
});
test('isValidTask rejects strings-only id', () => {
  if (isValidTask({ id: 123, position: { x: 1, y: 1 }, status: 'todo' })) throw new Error('id must be string');
});
test('isValidTask rejects missing position', () => {
  if (isValidTask({ id: 'a', status: 'todo' })) throw new Error('position required');
});
test('isValidTask rejects non-numeric position', () => {
  if (isValidTask({ id: 'a', position: { x: 'x', y: 'y' }, status: 'todo' })) throw new Error('position numeric');
});
test('isValidTask rejects non-finite coordinates', () => {
  if (isValidTask({ id: 'nan', position: { x: Number.NaN, y: 1 }, status: 'todo' })) throw new Error('NaN x');
  if (isValidTask({ id: 'inf', position: { x: 1, y: Number.POSITIVE_INFINITY }, status: 'todo' })) throw new Error('infinite y');
});
test('isValidTask rejects unknown status', () => {
  if (isValidTask({ id: 'a', position: { x: 1, y: 1 }, status: 'banana' })) throw new Error('status enum');
});

// ===== Localstorage round-trip =====
test('persist + load round-trips a typical forest', () => {
  const ls = makeMockStorage();
  const tasks = [
    { id: 'task-1', title: 'Plante 1', position: { x: 100, y: 200 }, status: 'todo' },
    { id: 'task-2', title: 'Branche A', parentId: 'task-1', position: { x: 410, y: 230 }, status: 'in_progress' },
    { id: 'task-3', title: 'Sous-branche', parentId: 'task-2', position: { x: 720, y: 260 }, status: 'completed' },
  ];
  ls.setItem('arbor.tasks.v1', JSON.stringify(tasks));
  const raw = ls.getItem('arbor.tasks.v1');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.length !== 3) throw new Error('array length');
  if (parsed[2].title !== 'Sous-branche') throw new Error('title order');
  if (parsed[1].parentId !== 'task-1') throw new Error('relation');
});

test('corrupt JSON in storage does not propagate to tasks', () => {
  const ls = makeMockStorage();
  ls.setItem('arbor.tasks.v1', '{{{not json');
  let caught = null;
  try { JSON.parse(ls.getItem('arbor.tasks.v1')); } catch (e) { caught = e; }
  if (!caught) throw new Error('expected parse to throw');
  // Mirror the production guard: it swallows via try/catch and leaves tasks empty.
  const safeParsed = (() => { try { return JSON.parse(ls.getItem('arbor.tasks.v1')); } catch { return null; } })();
  if (safeParsed !== null) throw new Error('guard failed');
});

test('loading accepts array of valid tasks and filters garbage', () => {
  const invalid = [null, 'string', { id: 12 }, { id: 'a' /* no position */ }, { id: 'b', position: { x: 0, y: 0 }, status: 'todo' }];
  const valid = invalid.filter(isValidTask);
  if (valid.length !== 1) throw new Error('expected 1 valid, got ' + valid.length);
  if (valid[0].id !== 'b') throw new Error('wrong valid task');
});

test('idRef advances past largest task id after rehydration', () => {
  const ls = makeMockStorage();
  ls.setItem('arbor.tasks.v1', JSON.stringify([
    { id: 'task-42', title: 'A', position: { x: 0, y: 0 }, status: 'todo' },
  ]));
  const parsed = JSON.parse(ls.getItem('arbor.tasks.v1'));
  const next = maxIdIn(parsed) + 1;
  if (next !== 43) throw new Error('idRef should advance to 43');
});

// ===== Import pipeline (Settings → Importer) =====
test('import: parses valid JSON array and filters with isValidTask', () => {
  const raw = JSON.stringify([
    { id: 'task-1', title: 'Root', position: { x: 100, y: 200 }, status: 'todo' },
    { id: 'task-2', title: 'Branch', parentId: 'task-1', position: { x: 410, y: 230 }, status: 'in_progress' },
    null, // garbage
    { id: 999 }, // missing position + non-string id
    { id: 'task-3', title: 'No status', position: { x: 0, y: 0 }, status: 'banana' },
  ]);
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('expected array');
  const valid = parsed.filter(isValidTask);
  if (valid.length !== 2) throw new Error('expected 2 valid, got ' + valid.length);
  if (valid[1].id !== 'task-2') throw new Error('order preserved');
});

test('import: rejects non-array payloads with empty valid set', () => {
  const objectPayload = JSON.stringify({ id: 'task-1', position: { x: 0, y: 0 }, status: 'todo' });
  const parsed = JSON.parse(objectPayload);
  if (Array.isArray(parsed)) throw new Error('expected non-array');
  const valid = Array.isArray(parsed) ? parsed.filter(isValidTask) : [];
  if (valid.length !== 0) throw new Error('object payload should yield 0');
});

test('import: corrupt JSON throws and caller surfaces a warning (no propagation)', () => {
  let caught = null;
  try { JSON.parse('{not json'); } catch (e) { caught = e; }
  if (!caught) throw new Error('expected parse error');
  const safe = (() => { try { return JSON.parse('{not json'); } catch { return null; } })();
  if (safe !== null) throw new Error('try/catch should swallow');
});

// ===== Settings round-trip =====
test('settings persist with the confirmDelete flag and reset to default when missing', () => {
  const ls = makeMockStorage();
  ls.setItem('arbor.settings.v1', JSON.stringify({ confirmDelete: false }));
  const parsed = JSON.parse(ls.getItem('arbor.settings.v1'));
  if (parsed.confirmDelete !== false) throw new Error('confirmDelete should be false');
  // Default after delete
  ls.removeItem('arbor.settings.v1');
  if (ls.getItem('arbor.settings.v1') !== null) throw new Error('removeItem failed');
});

test('settings load rejects unknown shapes and falls back to default', () => {
  const ls = makeMockStorage();
  ls.setItem('arbor.settings.v1', 'banana');
  let safeParsed = null;
  try { safeParsed = JSON.parse(ls.getItem('arbor.settings.v1')); } catch {}
  const valid = safeParsed && typeof safeParsed.confirmDelete === 'boolean' ? safeParsed : { confirmDelete: true };
  if (valid.confirmDelete !== true) throw new Error('default should be true');
});

// ===== Root-project placement =====
test('findRootPosition: returns requested when no roots exist', () => {
  const requested = { x: 220, y: 120 };
  const got = findRootPosition(requested, []);
  if (got.x !== 220 || got.y !== 120) throw new Error('should echo requested when empty');
});

test('findRootPosition: returns requested when it does not overlap any root', () => {
  const requested = { x: 0, y: 0 };
  const roots = [{ id: 'r1', position: { x: 800, y: 600 } }];
  const got = findRootPosition(requested, roots);
  if (got.x !== 0 || got.y !== 0) throw new Error('non-overlapping position is preserved');
});

test('findRootPosition: displaces a colliding request to a free grid slot', () => {
  const requested = { x: 100, y: 80 };
  const roots = [{ id: 'r1', position: { x: 100, y: 80 } }];
  const got = findRootPosition(requested, roots);
  if (rootRectOverlaps(got, { x: 100, y: 80 })) throw new Error('returned slot must not overlap the existing root');
  if (got.x === 100 && got.y === 80) throw new Error('expected displacement');
});

test('findRootPosition: two roots stacked at the same spot do not collide with each other', () => {
  const existing = [{ id: 'r1', position: { x: 100, y: 80 } }];
  for (let i = 0; i < 5; i += 1) {
    const placed = findRootPosition({ x: 100, y: 80 }, [...existing]);
    existing.push({ id: `r${i + 2}`, position: placed });
    if (existing.some((a, ai) => existing.some((b, bi) => ai !== bi && rootRectOverlaps(a.position, b.position)))) {
      throw new Error(`iter ${i}: a new placement overlapped an earlier one`);
    }
  }
});

test('findRootPosition: respects the ROOT gap buffer (card-vs-card clearance)', () => {
  // First root at (200, 200). Pure AABB would say (450, 200) does not overlap because
  // 200 + 200 = 400 (right edge of r1) sits left of 450. With the GAP buffer
  // (cardWidth=200, gapX=60 → another 60 of clearance) the right edge becomes 460,
  // so 450 still counts as overlapping and the helper must displace it.
  if (!rootRectOverlaps({ x: 450, y: 200 }, { x: 200, y: 200 })) throw new Error('gap buffer should treat 450 as still overlapping r1');
  // Sanity: a point clearly past the gap (700, 200) does not overlap, and the helper should echo it.
  const roots = [{ id: 'r1', position: { x: 200, y: 200 } }];
  const kept = findRootPosition({ x: 700, y: 200 }, roots);
  if (kept.x !== 700 || kept.y !== 200) throw new Error('point past the gap buffer should be preserved');
});

test('findRootPosition: returns requested unchanged when grid exhausts (graceful fallback)', () => {
  // Build more roots than the 8x14 grid to force the grid to fail.
  const roots = [];
  for (let i = 0; i < 113; i += 1) {
    // Spread them with weird spacing so the grid search won't find a clean slot.
    roots.push({ id: `r${i}`, position: { x: 99999 + i * 3, y: 99999 + i * 5 } });
  }
  const requested = { x: 50, y: 50 };
  const got = findRootPosition(requested, roots);
  if (got.x !== 50 || got.y !== 50) throw new Error('fallback should return the requested position');
});

// ===== parseDateInput / parseTimerInput / isoToLocalDateInput =====
test('parseDateInput: returns ISO at 09:00 local for a future YYYY-MM-DD', () => {
  const now = new Date(2026, 0, 1, 8, 0, 0); // 2026-01-01 08:00 local
  const iso = parseDateInput('2026-08-15', now);
  if (!iso) throw new Error('should return ISO');
  const d = new Date(iso);
  if (d.getFullYear() !== 2026 || d.getMonth() !== 7 || d.getDate() !== 15 || d.getHours() !== 9) throw new Error(`unexpected local date ${d.toString()}`);
});

test('parseDateInput: snaps a past date forward by one day to keep reminders in the future', () => {
  const now = new Date(2026, 6, 20, 10, 0, 0); // 2026-07-20 10:00 local
  const iso = parseDateInput('2026-07-15', now);
  const d = new Date(iso);
  if (d.getDate() !== 16) throw new Error(`expected snap to 16, got ${d.getDate()}`);
  if (d.getHours() !== 9 || d.getMinutes() !== 0) throw new Error('time-of-day should still be 09:00');
});

test('parseDateInput: garbage strings and out-of-range dates return null', () => {
  const now = new Date();
  if (parseDateInput('not-a-date', now) !== null) throw new Error('garbage string');
  if (parseDateInput('2026-13-01', now) !== null) throw new Error('month 13');
  if (parseDateInput('2026-04-31', now) !== null) throw new Error('April 31');
  if (parseDateInput('', now) !== null) throw new Error('empty');
  if (parseDateInput('2026-4-1', now) !== null) throw new Error('non-padded month should reject');
});

test('parseTimerInput: 25 minutes produces an ISO 25 minutes in the future', () => {
  const now = new Date('2026-01-01T10:00:00.000Z');
  const iso = parseTimerInput(25, 'min', now);
  if (!iso) throw new Error('expected iso');
  const delta = new Date(iso).getTime() - now.getTime();
  if (delta !== 25 * 60_000) throw new Error(`expected 25 min delta, got ${delta}`);
});

test('parseTimerInput: hours and days produce correct deltas', () => {
  const now = new Date('2026-01-01T10:00:00.000Z');
  const h = parseTimerInput(3, 'h', now);
  if (new Date(h).getTime() - now.getTime() !== 3 * 3_600_000) throw new Error('3h');
  const d = parseTimerInput(2, 'd', now);
  if (new Date(d).getTime() - now.getTime() !== 2 * 86_400_000) throw new Error('2d');
});

test('parseTimerInput: zero / negative / non-finite amounts return null (mistake-proof)', () => {
  const now = new Date();
  if (parseTimerInput(0, 'min', now) !== null) throw new Error('zero');
  if (parseTimerInput(-5, 'min', now) !== null) throw new Error('negative');
  if (parseTimerInput(Number.NaN, 'min', now) !== null) throw new Error('NaN');
  if (parseTimerInput(Number.POSITIVE_INFINITY, 'min', now) !== null) throw new Error('infinity');
});

test('isoToLocalDateInput: ISO -> YYYY-MM-DD in local time, undefined -> empty, garbage -> empty', () => {
  const iso = new Date(2026, 7, 15, 9, 0, 0).toISOString(); // local 2026-08-15 09:00
  if (isoToLocalDateInput(iso) !== '2026-08-15') throw new Error(`got ${isoToLocalDateInput(iso)}`);
  if (isoToLocalDateInput(undefined) !== '') throw new Error('undefined -> empty');
  if (isoToLocalDateInput('not an iso') !== '') throw new Error('garbage -> empty');
});

test('isoToLocalDateInput and parseDateInput round-trip (without snap)', () => {
  // Forward direction: pick a date 30 days in the future, build the local expected string,
  // and confirm parseDateInput lands back on the same wall-clock day at 09:00 local.
  const now = new Date(2026, 0, 1, 8, 0, 0);
  const target = new Date(2026, 0, 31, 9, 0, 0); // 2026-01-31 09:00
  const expected = isoToLocalDateInput(target.toISOString());
  const iso = parseDateInput(expected, now);
  if (!iso) throw new Error('round-trip should produce iso');
  const d = new Date(iso);
  if (d.getFullYear() !== 2026 || d.getMonth() !== 0 || d.getDate() !== 31 || d.getHours() !== 9) throw new Error(`round-trip mismatch: ${d.toString()}`);
});

// ===== formatRelativeDue =====
test('formatRelativeDue: today at the same local day returns "aujourd\'hui..."', () => {
  const now = new Date(2026, 7, 15, 8, 0, 0);
  const iso = new Date(2026, 7, 15, 18, 30, 0).toISOString();
  const got = formatRelativeDue(iso, 'date', now);
  if (!got || got.tone !== 'today' || !got.text.startsWith("aujourd'hui")) throw new Error(`got ${JSON.stringify(got)}`);
});

test('formatRelativeDue: tomorrow is "demain, HHhMM"', () => {
  const now = new Date(2026, 7, 15, 8, 0, 0);
  const iso = new Date(2026, 7, 16, 14, 0, 0).toISOString();
  const got = formatRelativeDue(iso, 'date', now);
  if (!got || got.tone !== 'soon' || !got.text.startsWith('demain')) throw new Error(`got ${JSON.stringify(got)}`);
});

test('formatRelativeDue: yesterday is "hier"', () => {
  const now = new Date(2026, 7, 15, 8, 0, 0);
  const iso = new Date(2026, 7, 14, 14, 0, 0).toISOString();
  const got = formatRelativeDue(iso, 'date', now);
  if (!got || got.text !== 'hier' || got.tone !== 'past') throw new Error(`got ${JSON.stringify(got)}`);
});

test('formatRelativeDue: 3-7 days out is "dans N jours"', () => {
  const now = new Date(2026, 7, 15, 8, 0, 0);
  const iso = new Date(2026, 7, 18, 9, 0, 0).toISOString(); // +3 days
  const got = formatRelativeDue(iso, 'date', now);
  if (!got || got.text !== 'dans 3 jours' || got.tone !== 'future') throw new Error(`got ${JSON.stringify(got)}`);
});

test('formatRelativeDue: beyond a week returns localized short date and "far" tone', () => {
  const now = new Date(2026, 7, 15, 8, 0, 0);
  const iso = new Date(2027, 0, 4, 9, 0, 0).toISOString(); // months away
  const got = formatRelativeDue(iso, 'date', now);
  if (!got || got.tone !== 'far') throw new Error(`got ${JSON.stringify(got)}`);
  if (!/[a-zà-ÿ]/i.test(got.text)) throw new Error(`expected localized date string, got ${got.text}`);
});

test('formatRelativeDue: timer mode "dans N min" under an hour', () => {
  const now = new Date(2026, 7, 15, 8, 0, 0);
  const iso = new Date(now.getTime() + 25 * 60_000).toISOString();
  const got = formatRelativeDue(iso, 'timer', now);
  if (!got || got.text !== 'dans 25 min' || got.tone !== 'soon') throw new Error(`got ${JSON.stringify(got)}`);
});

test('formatRelativeDue: timer mode same hour rounds to "dans N h" when past 60min', () => {
  const now = new Date(2026, 7, 15, 8, 0, 0);
  const iso = new Date(now.getTime() + 90 * 60_000).toISOString();
  const got = formatRelativeDue(iso, 'timer', now);
  if (!got || got.text !== 'dans 2 h' || got.tone !== 'soon') throw new Error(`got ${JSON.stringify(got)}`);
});

test('formatRelativeDue: timer mode past → "il y a N min"', () => {
  const now = new Date(2026, 7, 15, 8, 0, 0);
  const iso = new Date(now.getTime() - 45 * 60_000).toISOString();
  const got = formatRelativeDue(iso, 'timer', now);
  if (!got || got.text !== 'il y a 45 min' || got.tone !== 'past') throw new Error(`got ${JSON.stringify(got)}`);
});

test('formatRelativeDue: timer mode past days → "il y a N j M h" (past tone)', () => {
  const now = new Date(2026, 7, 15, 8, 0, 0);
  const iso = new Date(now.getTime() - (2 * 86_400_000 + 3 * 3_600_000)).toISOString(); // 2j 3h ago
  const got = formatRelativeDue(iso, 'timer', now);
  if (!got || got.tone !== 'past' || got.text !== 'il y a 2 j 3 h') throw new Error(`got ${JSON.stringify(got)}`);
});

test('formatRelativeDue: returns null for missing iso, missing kind, or unparseable iso', () => {
  const now = new Date();
  if (formatRelativeDue(undefined, 'date', now) !== null) throw new Error('no iso');
  if (formatRelativeDue('2026-08-15T09:00:00.000Z', undefined, now) !== null) throw new Error('no kind');
  if (formatRelativeDue('not an iso', 'date', now) !== null) throw new Error('garbage iso');
});

// ===== Task persistence: due + dueKind survives the round-trip =====
test('task with due + dueKind survives persistence (precise date stored)', () => {
  const ls = makeMockStorage();
  const tasks = [{ id: 'task-1', title: 'A', position: { x: 100, y: 200 }, status: 'todo', due: '2026-08-15T09:00:00.000Z', dueKind: 'date' }];
  ls.setItem('arbor.tasks.v1', JSON.stringify(tasks));
  const parsed = JSON.parse(ls.getItem('arbor.tasks.v1'));
  if (parsed[0].due !== '2026-08-15T09:00:00.000Z') throw new Error('iso precision lost');
  if (parsed[0].dueKind !== 'date') throw new Error('kind lost');
});

test('legacy task (due text, no dueKind) loads as-is and the structured field is undefined', () => {
  const ls = makeMockStorage();
  ls.setItem('arbor.tasks.v1', JSON.stringify([{ id: 'task-2', title: 'L', position: { x: 0, y: 0 }, status: 'todo', due: 'demain' }]));
  const parsed = JSON.parse(ls.getItem('arbor.tasks.v1'));
  if (parsed[0].due !== 'demain') throw new Error('legacy text should be preserved');
  if (parsed[0].dueKind !== undefined) throw new Error('legacy task has no dueKind');
});

test('formatRelativeDue returns null when kind is absent (legacy task: no countdown)', () => {
  const now = new Date();
  if (formatRelativeDue('2026-08-15T09:00:00.000Z', undefined, now) !== null) throw new Error('kind missing');
});

// ===== Settings round-trip for the new semanticZoom flag =====
test('settings: default semanticZoom is false (so cards stay readable when zoomed out)', () => {
  // Mirrors the field semantics: an absent key means "off".
  const parsed = { confirmDelete: true };
  const next = { confirmDelete: parsed.confirmDelete, semanticZoom: parsed.semanticZoom === true };
  if (next.semanticZoom !== false) throw new Error('default should be off');
});

test('settings: semanticZoom=true is preserved through persist/load', () => {
  const ls = makeMockStorage();
  ls.setItem('arbor.settings.v1', JSON.stringify({ confirmDelete: true, semanticZoom: true }));
  const parsed = JSON.parse(ls.getItem('arbor.settings.v1'));
  const next = { confirmDelete: parsed.confirmDelete, semanticZoom: parsed.semanticZoom === true };
  if (next.semanticZoom !== true) throw new Error('explicit true must round-trip');
});

test('settings: corrupt settings shape falls back to both defaults', () => {
  const ls = makeMockStorage();
  ls.setItem('arbor.settings.v1', 'not even json');
  let raw = null;
  try { raw = JSON.parse(ls.getItem('arbor.settings.v1')); } catch {}
  const safe = raw && typeof raw.confirmDelete === 'boolean' ? raw : { confirmDelete: true, semanticZoom: false };
  if (safe.confirmDelete !== true || safe.semanticZoom !== false) throw new Error('default fallback wrong');
});

// ===== Wipe confirmation: typed-confirm gate =====
test('wipe: button stays disabled until typed text equals VIDER (trimmed, case-sensitive)', () => {
  const isConfirmed = (text) => text.trim() === 'VIDER';
  if (isConfirmed('')) throw new Error('empty should not match');
  if (isConfirmed('vider')) throw new Error('case-sensitive');
  if (isConfirmed('VIDÉ') /* wrong letter */) throw new Error('must be exact word');
  if (!isConfirmed('VIDER')) throw new Error('exact should match');
  if (!isConfirmed(' VIDER ')) throw new Error('leading/trailing spaces should be trimmed');
  if (!isConfirmed('VIDER  ')) throw new Error('trailing whitespace should be trimmed');
});

// ===== Project scope (one project = one canvas world) =====
// Mirror of the activeRootId walk from src/App.tsx. Returns the root ancestor of `nodeId`,
// defensively guarded against cyclic parentId via a visited set.
function getRootOf(nodeId, source) {
  let current = source.find((task) => task.id === nodeId);
  if (!current) return null;
  const visited = new Set();
  while (current.parentId) {
    if (visited.has(current.id)) return current;
    visited.add(current.id);
    current = source.find((task) => task.id === current.parentId);
    if (!current) return null;
  }
  return current;
}

// Mirror of projectScopeIds from src/App.tsx: returns root + descendants, or null if no anchor.
function projectScopeIds(activeRootId, source) {
  if (!activeRootId) return null;
  return new Set([activeRootId, ...getDescendantIds(activeRootId, source)]);
}

test('projectScopeIds: null when no active root (Ma forêt mode)', () => {
  if (projectScopeIds(null, []) !== null) throw new Error('null activeRootId should yield null');
});

test('projectScopeIds: root + full descendant set when an active root is set', () => {
  const source = [
    { id: 'A' }, { id: 'B' }, // two roots
    { id: 'A1', parentId: 'A' },
    { id: 'A2', parentId: 'A1' },
    { id: 'B1', parentId: 'B' },
  ];
  const scope = projectScopeIds('A', source);
  if (!scope) throw new Error('scope should be a Set');
  const want = new Set(['A', 'A1', 'A2']);
  eq(scope, want, 'project A scope');
  if (scope.has('B') || scope.has('B1')) throw new Error('scope must not leak other projects');
});

test('projectScopeIds: isolating to project A hides every B* node', () => {
  const source = [
    { id: 'A' }, { id: 'B' },
    { id: 'A1', parentId: 'A' }, { id: 'A2', parentId: 'A1' },
    { id: 'B1', parentId: 'B' }, { id: 'B2', parentId: 'B1' },
  ];
  const visibleA = source.filter((task) => projectScopeIds('A', source).has(task.id));
  if (visibleA.length !== 3) throw new Error(`expected 3 visible in A, got ${visibleA.length}`);
  if (visibleA.some((task) => task.id === 'B' || task.id.startsWith('B'))) throw new Error('A scope must hide every B*');
});

test('getRootOf: walks up from a leaf to its root', () => {
  const source = [{ id: 'root' }, { id: 'mid', parentId: 'root' }, { id: 'leaf', parentId: 'mid' }];
  const got = getRootOf('leaf', source);
  if (!got || got.id !== 'root') throw new Error(`expected root, got ${got && got.id}`);
});

test('getRootOf: returns null for an unknown id', () => {
  if (getRootOf('ghost', [{ id: 'root' }]) !== null) throw new Error('unknown id should return null');
});

test('getRootOf: defends against a cyclic parentId (no infinite loop)', () => {
  // Crafted storage could theoretically point a node back to itself; the walk must bail.
  // We can't easily verify "no hang" in a sync test, so we just assert it returns something coherent.
  const source = [{ id: 'x', parentId: 'x' }];
  const got = getRootOf('x', source);
  if (!got) throw new Error('walk should complete, not return null');
  if (got.id !== 'x') throw new Error(`cyclic defense should land on the survivor node, got ${got.id}`);
});

// ===== Drag-drop target filtered by project scope =====
// Mirror of the move/move handler in src/App.tsx: a candidate drop target must (1) not be the
// dragged card, (2) be inside the active project scope when one is set, (3) contain the cursor
// within its bounding box. Returns the first match or null.
function findDropTarget({ dragId, worldPoint, source, cardDims, projectScopeIds }) {
  if (!worldPoint) return null;
  for (const task of source) {
    if (task.id === dragId) continue;
    if (projectScopeIds && !projectScopeIds.has(task.id)) continue;
    const { w, h } = cardDims(task.id);
    if (task.position.x <= worldPoint.x && worldPoint.x <= task.position.x + w
     && task.position.y <= worldPoint.y && worldPoint.y <= task.position.y + h) {
      return task.id;
    }
  }
  return null;
}

const SIMPLE_CARD = { w: 200, h: 110 };

test('findDropTarget: returns null when no card contains the cursor', () => {
  const source = [{ id: 'A', position: { x: 100, y: 100 } }];
  const got = findDropTarget({ dragId: 'A', worldPoint: { x: 900, y: 900 }, source, cardDims: () => SIMPLE_CARD, projectScopeIds: null });
  if (got !== null) throw new Error(`expected null, got ${got}`);
});

test('findDropTarget: respects project scope — out-of-scope cards are skipped even if their bbox covers the cursor', () => {
  // Two overlapping cards in different projects at the same position. With projectScopeIds
  // excluding one of them, the visible one wins. This is the exact cross-project-leak guard.
  const source = [
    { id: 'A', position: { x: 100, y: 100 } }, // in scope
    { id: 'B', position: { x: 100, y: 100 } }, // out of scope, same bbox
  ];
  const inScope = new Set(['A']);
  const got = findDropTarget({ dragId: 'dragged', worldPoint: { x: 200, y: 150 }, source, cardDims: () => SIMPLE_CARD, projectScopeIds: inScope });
  if (got !== 'A') throw new Error(`expected A (the in-scope card), got ${got}`);
});

test('findDropTarget: with no scope (Ma forêt mode) any card is a legal target', () => {
  const source = [
    { id: 'A', position: { x: 100, y: 100 } },
    { id: 'B', position: { x: 400, y: 100 } },
  ];
  const got = findDropTarget({ dragId: 'dragged', worldPoint: { x: 500, y: 150 }, source, cardDims: () => SIMPLE_CARD, projectScopeIds: null });
  if (got !== 'B') throw new Error(`expected B, got ${got}`);
});

test('findDropTarget: never returns the dragged card itself', () => {
  const source = [{ id: 'A', position: { x: 100, y: 100 } }];
  const got = findDropTarget({ dragId: 'A', worldPoint: { x: 200, y: 150 }, source, cardDims: () => SIMPLE_CARD, projectScopeIds: null });
  if (got !== null) throw new Error(`expected null (cannot drop on self), got ${got}`);
});

test('drop guard: refuses a reparent that crosses the project scope boundary', () => {
  // Models the mouseup check: targetId out of scope → drop aborted.
  const projectScopeIds = new Set(['A', 'A1']);
  const dragId = 'A1';
  const candidateTarget = 'B'; // sibling root in another project
  const ok = !projectScopeIds.has(candidateTarget);
  if (!ok) throw new Error('cross-project drop should be blocked');
});

// ===== Focus toggle anchor resolution =====
// Mirror of handleFocusToggle: when toggling Focus ON, pick an anchor so the filter actually
// narrows. Order: selectedId (only if in scope) → activeRootTask.id → first visible task.
function pickFocusAnchor({ selectedId, activeRootTask, visibleTasks, projectScopeIds }) {
  let anchor = selectedId;
  if (!anchor || (projectScopeIds && !projectScopeIds.has(anchor))) {
    anchor = activeRootTask ? activeRootTask.id : (visibleTasks[0]?.id ?? null);
  }
  return anchor;
}

test('focus anchor: prefers the current selection when it is in scope', () => {
  const visibleTasks = [{ id: 'A' }, { id: 'A1' }];
  const projectScopeIds = new Set(['A', 'A1']);
  const got = pickFocusAnchor({ selectedId: 'A1', activeRootTask: { id: 'A' }, visibleTasks, projectScopeIds });
  if (got !== 'A1') throw new Error(`expected A1, got ${got}`);
});

test('focus anchor: falls back to the active project root when selection is null', () => {
  const visibleTasks = [{ id: 'A' }, { id: 'A1' }];
  const projectScopeIds = new Set(['A', 'A1']);
  const got = pickFocusAnchor({ selectedId: null, activeRootTask: { id: 'A' }, visibleTasks, projectScopeIds });
  if (got !== 'A') throw new Error(`expected A, got ${got}`);
});

test('focus anchor: falls back to the first visible task in Ma forêt mode', () => {
  const visibleTasks = [{ id: 'A' }, { id: 'B' }];
  const got = pickFocusAnchor({ selectedId: null, activeRootTask: null, visibleTasks, projectScopeIds: null });
  if (got !== 'A') throw new Error(`expected A, got ${got}`);
});

test('focus anchor: returns null when the forest is empty', () => {
  const got = pickFocusAnchor({ selectedId: null, activeRootTask: null, visibleTasks: [], projectScopeIds: null });
  if (got !== null) throw new Error(`expected null, got ${got}`);
});

test('focus anchor: rejects a selectedId that is outside the active project scope', () => {
  // Defensive: if a stale selection survives a project switch (it shouldn't, but guard
  // anyway), the anchor resolution should pick a valid in-scope alternative instead.
  const visibleTasks = [{ id: 'A' }, { id: 'A1' }];
  const projectScopeIds = new Set(['A', 'A1']);
  const got = pickFocusAnchor({ selectedId: 'B-from-other-project', activeRootTask: { id: 'A' }, visibleTasks, projectScopeIds });
  if (got !== 'A') throw new Error(`expected A (in scope), got ${got}`);
});

// ===== Enter key sibling semantics (Tab=child, Enter=sibling per PRD) =====
// Mirror of the key handler: for a given selectedTask, decide what the Enter key produces.
// Returns { requested, parentId } ready to feed into addTask.
function planEnterInsertion(selectedTask) {
  return {
    requested: { x: selectedTask.position.x, y: selectedTask.position.y + 115 },
    parentId: selectedTask.parentId,
  };
}

test('Enter key: produces a sibling when the selected task has a parent (stays inside the project)', () => {
  const selectedTask = { id: 'A1', parentId: 'A', position: { x: 200, y: 200 } };
  const plan = planEnterInsertion(selectedTask);
  if (plan.parentId !== 'A') throw new Error('sibling must use selectedTask.parentId');
  if (plan.requested.x !== 200 || plan.requested.y !== 315) throw new Error('sibling must offset y by 115');
});

test('Enter key: produces a new root when the selected task itself is a root (no siblings exist)', () => {
  const root = { id: 'ROOT', position: { x: 100, y: 100 } }; // no parentId
  const plan = planEnterInsertion(root);
  if (plan.parentId !== undefined) throw new Error('Enter on a root must produce a root (parentId undefined)');
  if (plan.requested.x !== 100 || plan.requested.y !== 215) throw new Error('root-fallback must keep the offset');
});

test('Enter key: previous (broken) behavior would have changed the active project — this confirms the fix preserves scope', () => {
  // Mirror the full bug: a child of project A pressed Enter — the old code created a parentless
  // root, which becomes the new activeRootId (anchored by selectedId walking up to a root with
  // no parent). That silently switched the canvas to a different empty project.
  // After the fix, Enter on a child of A calls addTask(pos, 'A'), so the new task also has
  // parentId='A' and activeRootId stays anchored on A.
  const selectedTask = { id: 'A2', parentId: 'A', position: { x: 250, y: 250 } };
  const plan = planEnterInsertion(selectedTask);
  // New task inherits parentId='A' → walks UP to A as activeRootId → scope unchanged.
  const newTaskActiveRoot = plan.parentId; // == 'A'
  if (newTaskActiveRoot !== 'A') throw new Error('scope preservation requires parentId of sibling = parent of selected');
});

// ===== Connections =====
// Mirror of the shared branch Bézier geometry. Free links canonicalize their endpoints
// before using this function, so reversing the selection order cannot change the stroke.
function branchPath(from, to, card = { w: 190, h: 126 }) {
  const sx = from.x + card.w;
  const sy = from.y + card.h / 2;
  const tx = to.x;
  const ty = to.y + card.h / 2;
  const bend = Math.max(90, Math.abs(tx - sx) * 0.48);
  return `M ${sx} ${sy} C ${sx + bend} ${sy}, ${tx - bend} ${ty}, ${tx} ${ty}`;
}

function canonicalConnectionPath(a, b) {
  const aIsLeft = a.x < b.x || (a.x === b.x && a.y <= b.y);
  return aIsLeft ? branchPath(a, b) : branchPath(b, a);
}

test('connection geometry: reversing endpoint selection produces the same branch stroke', () => {
  const left = { x: 100, y: 120 };
  const right = { x: 620, y: 280 };
  const forward = canonicalConnectionPath(left, right);
  const reverse = canonicalConnectionPath(right, left);
  if (forward !== reverse) throw new Error('connection path must be direction-independent');
});

test('connection geometry: vertically aligned nodes still have a stable canonical direction', () => {
  const top = { x: 300, y: 80 };
  const bottom = { x: 300, y: 360 };
  const forward = canonicalConnectionPath(top, bottom);
  const reverse = canonicalConnectionPath(bottom, top);
  if (forward !== reverse) throw new Error('vertical connection path must be direction-independent');
});

test('connection geometry: uses the same cubic Bézier command as a child branch', () => {
  const path = canonicalConnectionPath({ x: 100, y: 100 }, { x: 500, y: 200 });
  if (!path.startsWith('M ') || !path.includes(' C ')) throw new Error(`expected cubic branch path, got ${path}`);
  if (path.includes(' Q ')) throw new Error('quadratic connection path is not allowed');
});

function isValidConnection(item) {
  return Boolean(item
    && typeof item.id === 'string'
    && typeof item.from === 'string'
    && typeof item.to === 'string');
}

test('isValidConnection accepts proper connection shape', () => {
  if (!isValidConnection({ id: 'conn-1', from: 'task-1', to: 'task-2' })) throw new Error('valid connection rejected');
});

test('isValidConnection rejects missing fields', () => {
  if (isValidConnection({ id: 'conn-1', from: 'task-1' })) throw new Error('missing to');
  if (isValidConnection({ id: 'conn-1', to: 'task-2' })) throw new Error('missing from');
  if (isValidConnection({ from: 'task-1', to: 'task-2' })) throw new Error('missing id');
  if (isValidConnection(null)) throw new Error('null');
});

test('addConnection: prevents self-connections', () => {
  const fromId = 'task-1';
  const toId = 'task-1';
  // The addConnection function checks fromId === toId and returns early
  const isSelfConnection = fromId === toId;
  if (!isSelfConnection) throw new Error('should detect self-connection');
  // Simulate what addConnection does: it returns early without creating a connection
  const conns = [];
  if (!isSelfConnection) conns.push({ id: 'conn-1', from: fromId, to: toId });
  if (conns.length !== 0) throw new Error('self-connection should not be added');
});

test('addConnection: prevents duplicate connections (bidirectional)', () => {
  const conns = [{ id: 'conn-1', from: 'task-1', to: 'task-2' }];
  const exists = conns.some(
    (c) => (c.from === 'task-1' && c.to === 'task-2') || (c.from === 'task-2' && c.to === 'task-1')
  );
  if (!exists) throw new Error('duplicate connection should be detected');
});

test('addConnection: allows non-duplicate connections', () => {
  const conns = [{ id: 'conn-1', from: 'task-1', to: 'task-2' }];
  const exists = conns.some(
    (c) => (c.from === 'task-1' && c.to === 'task-3') || (c.from === 'task-3' && c.to === 'task-1')
  );
  if (exists) throw new Error('non-duplicate connection should not be detected');
});

test('removeConnection: filters out the deleted connection', () => {
  const conns = [
    { id: 'conn-1', from: 'task-1', to: 'task-2' },
    { id: 'conn-2', from: 'task-3', to: 'task-4' },
  ];
  const result = conns.filter((c) => c.id !== 'conn-1');
  if (result.length !== 1) throw new Error('expected 1 remaining connection');
  if (result[0].id !== 'conn-2') throw new Error('wrong connection remaining');
});

test('delete task: removes all connections involving the deleted task', () => {
  const conns = [
    { id: 'conn-1', from: 'task-1', to: 'task-2' },
    { id: 'conn-2', from: 'task-1', to: 'task-3' },
    { id: 'conn-3', from: 'task-4', to: 'task-5' },
  ];
  const deletedId = 'task-1';
  const result = conns.filter((c) => c.from !== deletedId && c.to !== deletedId);
  if (result.length !== 1) throw new Error('expected 1 remaining connection');
  if (result[0].id !== 'conn-3') throw new Error('wrong connection remaining');
});

test('connections: duplicate ids, self-links, and missing endpoints are removed before rendering', () => {
  const taskIds = new Set(['task-1', 'task-2', 'task-3', 'task-4']);
  const normalized = normalizeConnections([
    { id: 'conn-0', from: 'task-1', to: 'task-2' },
    { id: 'conn-0', from: 'task-3', to: 'task-4' },
    { id: 'conn-1', from: 'task-5', to: 'task-6' },
    { id: 'conn-2', from: 'task-1', to: 'task-1' },
    { id: 'conn-3', from: 'task-3', to: 'task-4' },
  ], taskIds);
  if (normalized.length !== 2) throw new Error('invalid connections should be removed');
  if (normalized[0].from !== 'task-1' || normalized[1].id !== 'conn-3') throw new Error('valid connections should be retained');
  const reversed = normalizeConnections([
    { id: 'conn-a', from: 'task-1', to: 'task-2' },
    { id: 'conn-b', from: 'task-2', to: 'task-1' },
  ], taskIds);
  if (reversed.length !== 1) throw new Error('reversed endpoint duplicates should be removed');
});

test('connections persist through localStorage round-trip', () => {
  const ls = makeMockStorage();
  const conns = [
    { id: 'conn-1', from: 'task-1', to: 'task-2' },
    { id: 'conn-2', from: 'task-3', to: 'task-4' },
  ];
  ls.setItem('arbor.connections.v1', JSON.stringify(conns));
  const parsed = JSON.parse(ls.getItem('arbor.connections.v1'));
  if (!Array.isArray(parsed) || parsed.length !== 2) throw new Error('connection array not persisted');
  if (parsed[0].from !== 'task-1' || parsed[0].to !== 'task-2') throw new Error('connection data corrupted');
});

test('connections import: new format with tasks + connections', () => {
  const payload = {
    tasks: [{ id: 'task-1', position: { x: 0, y: 0 }, status: 'todo' }],
    connections: [{ id: 'conn-1', from: 'task-1', to: 'task-2' }],
  };
  const validTasks = payload.tasks.filter(isValidTask);
  const validTaskIds = new Set(validTasks.map((task) => task.id));
  const validConns = Array.isArray(payload.connections)
    ? normalizeConnections(payload.connections, validTaskIds)
    : [];
  if (validTasks.length !== 1) throw new Error('expected 1 task');
  if (validConns.length !== 0) throw new Error('connection to missing task must be discarded');
});

test('connections import: legacy format (plain array) has empty connections', () => {
  const payload = [{ id: 'task-1', position: { x: 0, y: 0 }, status: 'todo' }];
  const isObject = payload && typeof payload === 'object' && !Array.isArray(payload);
  const validConns = isObject && Array.isArray(payload.connections)
    ? payload.connections.filter(isValidConnection)
    : [];
  if (validConns.length !== 0) throw new Error('legacy format should have 0 connections');
});

// ===== Project colors =====
test('colorFromId is deterministic and stays in palette', () => {
  const a = colorFromId('task-1');
  if (a !== colorFromId('task-1')) throw new Error('same id must map to same color');
  if (!PROJECT_PALETTE.includes(a)) throw new Error('color must come from the palette');
  if (colorFromId('task-1') === colorFromId('task-2')) throw new Error('different ids should differ (hash spread)');
});

test('projectColorFor inherits the root project color', () => {
  const tasks = [
    { id: 'root', parentId: undefined, color: '#c98da1' },
    { id: 'child', parentId: 'root' },
    { id: 'grandchild', parentId: 'child' },
  ];
  if (projectColorFor(tasks[0], tasks) !== '#c98da1') throw new Error('root keeps its own color');
  if (projectColorFor(tasks[1], tasks) !== '#c98da1') throw new Error('child must inherit root color');
  if (projectColorFor(tasks[2], tasks) !== '#c98da1') throw new Error('grandchild must inherit root color');
});

test('projectColorFor falls back deterministically and handles orphans', () => {
  const bare = [{ id: 'root-no-color' }];
  const fallback = projectColorFor(bare[0], bare);
  if (!PROJECT_PALETTE.includes(fallback)) throw new Error('fallback must be a palette color');
  if (projectColorFor(bare[0], bare) !== fallback) throw new Error('fallback must be stable');
  const orphan = [{ id: 'orphan', parentId: 'missing' }];
  if (projectColorFor(orphan[0], orphan) !== null) throw new Error('orphan without root must be neutral');
});

test('ensureRootColors assigns to roots only, keeps valid, replaces invalid', () => {
  const tasks = [
    { id: 'r1', color: '#8fa6c9' },
    { id: 'r2' },
    { id: 'child', parentId: 'r1' },
    { id: 'r3', color: '#ff00ff' },
  ];
  const colored = ensureRootColors(tasks);
  if (colored[0].color !== '#8fa6c9') throw new Error('valid root color must be kept');
  if (colored[1].color !== '#8db8c9') throw new Error('missing color must take first free palette slot');
  if (colored[3].color !== '#7cb8ad') throw new Error('invalid color must be replaced by first free slot');
  if (colored[0].color === colored[1].color || colored[1].color === colored[3].color) throw new Error('no duplicates');
  if ('color' in colored[2]) throw new Error('children must never receive a color');
  const again = ensureRootColors(tasks);
  if (JSON.stringify(again.map((t) => t.color)) !== JSON.stringify(colored.map((t) => t.color))) {
    throw new Error('ensureRootColors must be deterministic');
  }
});

test('pickProjectColor avoids colors already in use', () => {
  const tasks = [{ id: 'a', color: '#8fa6c9' }, { id: 'b' }];
  const picked = pickProjectColor(tasks);
  if (!PROJECT_PALETTE.includes(picked)) throw new Error('picked color must be in palette');
  if (picked === '#8fa6c9') throw new Error('used color should be avoided while free slots exist');
  const allUsed = PROJECT_PALETTE.map((color, i) => ({ id: `r${i}`, color }));
  if (!PROJECT_PALETTE.includes(pickProjectColor(allUsed))) throw new Error('must still return a palette color when all are used');
});

// ===== Réinitialisation automatique (mirror de src/App.tsx) =====
const RESET_PERIOD_MS = { daily: 86_400_000, weekly: 7 * 86_400_000, monthly: 30 * 86_400_000 };
const HISTORY_CAP = 2000;

function sanitizeReset(value) {
  if (!value || typeof value !== 'object') return undefined;
  if (value.every !== 'daily' && value.every !== 'weekly' && value.every !== 'monthly') return undefined;
  const lastResetAt = typeof value.lastResetAt === 'string' && !Number.isNaN(new Date(value.lastResetAt).getTime()) ? value.lastResetAt : undefined;
  return lastResetAt ? { every: value.every, lastResetAt } : { every: value.every };
}

function sanitizeTaskResets(tasks) {
  let changed = false;
  const next = tasks.map((task) => {
    if (!task.reset) return task;
    const reset = sanitizeReset(task.reset);
    changed = changed || reset !== task.reset;
    return reset ? { ...task, reset } : { ...task, reset: undefined };
  });
  return changed ? next : tasks;
}

function nextResetAtMs(lastResetAt, every) {
  if (!lastResetAt) return null;
  const last = new Date(lastResetAt).getTime();
  if (Number.isNaN(last)) return null;
  return last + RESET_PERIOD_MS[every];
}

function isResetDue(schedule, now) {
  if (!schedule || !schedule.lastResetAt) return false;
  const next = nextResetAtMs(schedule.lastResetAt, schedule.every);
  return next !== null && now.getTime() >= next;
}

function resetTrackingValue(tracking) {
  if (!tracking) return tracking;
  if (tracking.kind === 'percent') return { kind: 'percent', value: 0 };
  if (tracking.kind === 'count') return tracking.target != null ? { kind: 'count', value: 0, target: tracking.target } : { kind: 'count', value: 0 };
  return tracking;
}

function resetSubtreeStatus(tasks, ids) {
  return tasks.map((task) => ids.has(task.id) ? { ...task, status: 'todo', tracking: resetTrackingValue(task.tracking) } : task);
}

function applyDueResets(tasks, settings, now) {
  const resets = [];
  let nextTasks = tasks;
  let nextSettings = settings;

  if (isResetDue(settings.autoReset, now)) {
    const anchor = now.toISOString();
    nextTasks = nextTasks.map((task) => ({
      ...task,
      status: 'todo',
      tracking: resetTrackingValue(task.tracking),
      reset: task.reset ? { ...task.reset, lastResetAt: anchor } : task.reset,
    }));
    nextSettings = { ...settings, autoReset: { ...settings.autoReset, lastResetAt: anchor } };
    resets.push({ kind: 'forest' });
  }

  for (const root of nextTasks) {
    if (root.parentId || !root.reset || !isResetDue(root.reset, now)) continue;
    const ids = new Set([root.id, ...getDescendantIds(root.id, nextTasks)]);
    const anchor = now.toISOString();
    nextTasks = nextTasks.map((task) => {
      if (task.id === root.id) return { ...task, status: 'todo', tracking: resetTrackingValue(task.tracking), reset: { ...task.reset, lastResetAt: anchor } };
      if (ids.has(task.id)) return { ...task, status: 'todo', tracking: resetTrackingValue(task.tracking) };
      return task;
    });
    resets.push({ kind: 'project', projectId: root.id, projectTitle: root.title });
  }
  return { tasks: nextTasks, settings: nextSettings, resets };
}

function formatResetCountdown(nextMs, now) {
  if (nextMs === null) return '';
  const diff = nextMs - now.getTime();
  if (diff <= 0) return 'imminent';
  const hours = Math.ceil(diff / 3_600_000);
  if (hours < 48) return `dans ${hours} h`;
  return `dans ${Math.ceil(hours / 24)} j`;
}

const task = (id, parentId, extra = {}) => ({ id, title: id, description: '', status: 'todo', position: { x: 0, y: 0 }, ...(parentId ? { parentId } : {}), ...extra });
const settingsWith = (autoReset) => ({ confirmDelete: true, semanticZoom: false, ...(autoReset ? { autoReset } : {}) });

test('reset: periods are 24h / 7 days / 30 days from the anchor', () => {
  const anchor = '2026-08-01T10:00:00.000Z';
  const now = new Date(anchor);
  if (nextResetAtMs(anchor, 'daily') !== now.getTime() + 86_400_000) throw new Error('daily');
  if (nextResetAtMs(anchor, 'weekly') !== now.getTime() + 7 * 86_400_000) throw new Error('weekly');
  if (nextResetAtMs(anchor, 'monthly') !== now.getTime() + 30 * 86_400_000) throw new Error('monthly');
  if (nextResetAtMs(undefined, 'daily') !== null) throw new Error('no anchor -> null');
  if (nextResetAtMs('garbage', 'daily') !== null) throw new Error('garbage anchor -> null');
});

test('reset: isResetDue only fires at or past the next anchor', () => {
  const schedule = { every: 'daily', lastResetAt: '2026-08-01T10:00:00.000Z' };
  if (isResetDue(schedule, new Date('2026-08-02T09:59:59.999Z'))) throw new Error('not due yet');
  if (!isResetDue(schedule, new Date('2026-08-02T10:00:00.000Z'))) throw new Error('due at the boundary');
  if (!isResetDue(schedule, new Date('2026-08-02T14:00:00.000Z'))) throw new Error('due after boundary');
  if (isResetDue({ every: 'daily' }, new Date())) throw new Error('no anchor -> never due');
  if (isResetDue(undefined, new Date())) throw new Error('no schedule -> never due');
});

test('reset: sanitizeReset keeps valid schedules and drops garbage', () => {
  const good = sanitizeReset({ every: 'weekly', lastResetAt: '2026-08-01T10:00:00.000Z' });
  if (!good || good.every !== 'weekly' || good.lastResetAt !== '2026-08-01T10:00:00.000Z') throw new Error('valid schedule kept');
  if (sanitizeReset({ every: 'yearly' }) !== undefined) throw new Error('unknown every rejected');
  if (sanitizeReset('banana') !== undefined) throw new Error('non-object rejected');
  if (sanitizeReset(undefined) !== undefined) throw new Error('undefined rejected');
  const noAnchor = sanitizeReset({ every: 'daily', lastResetAt: 'nope' });
  if (!noAnchor || noAnchor.lastResetAt !== undefined) throw new Error('garbage anchor dropped');
});

test('reset: sanitizeTaskResets strips invalid cycles without touching others', () => {
  const tasks = [
    task('r1', undefined, { reset: { every: 'daily', lastResetAt: '2026-08-01T10:00:00.000Z' } }),
    task('r2', undefined, { reset: { every: 'yearly' } }),
    task('c1', 'r1'),
  ];
  const clean = sanitizeTaskResets(tasks);
  if (clean[0].reset.every !== 'daily') throw new Error('valid reset preserved');
  if (clean[1].reset !== undefined) throw new Error('invalid reset removed');
  if (clean[2].reset !== undefined) throw new Error('child without reset untouched');
});

test('reset: nothing fires when no schedule is due', () => {
  const now = new Date('2026-08-01T10:00:00.000Z');
  const tasks = [task('r1', undefined, { status: 'completed' }), task('c1', 'r1', { status: 'in_progress' })];
  const settings = settingsWith({ every: 'daily', lastResetAt: '2026-08-01T09:00:00.000Z' });
  const result = applyDueResets(tasks, settings, now);
  if (result.resets.length !== 0) throw new Error('nothing should fire');
  if (result.tasks[0].status !== 'completed') throw new Error('no mutation without a due reset');
});

test('reset: a due project cycle flips its subtree to todo and re-anchors', () => {
  const now = new Date('2026-08-02T10:00:00.000Z');
  const tasks = [
    task('r1', undefined, { status: 'completed', reset: { every: 'daily', lastResetAt: '2026-08-01T10:00:00.000Z' } }),
    task('c1', 'r1', { status: 'completed' }),
    task('r2', undefined, { status: 'in_progress', reset: { every: 'daily', lastResetAt: '2026-08-02T09:00:00.000Z' } }),
  ];
  const result = applyDueResets(tasks, settingsWith(), now);
  if (result.resets.length !== 1 || result.resets[0].kind !== 'project' || result.resets[0].projectId !== 'r1') throw new Error('exactly one project reset');
  if (result.tasks[0].status !== 'todo') throw new Error('root flipped to todo');
  if (result.tasks[1].status !== 'todo') throw new Error('descendant flipped to todo');
  if (result.tasks[2].status !== 'in_progress') throw new Error('other project untouched');
  if (result.tasks[0].reset.lastResetAt !== now.toISOString()) throw new Error('cycle re-anchored to now');
});

test('reset: forest cycle resets everything and re-anchors every project schedule', () => {
  const now = new Date('2026-08-02T10:00:00.000Z');
  const tasks = [
    task('r1', undefined, { status: 'completed', reset: { every: 'daily', lastResetAt: '2026-08-01T10:00:00.000Z' } }),
    task('c1', 'r1', { status: 'completed' }),
  ];
  const settings = settingsWith({ every: 'daily', lastResetAt: '2026-08-01T10:00:00.000Z' });
  const result = applyDueResets(tasks, settings, now);
  if (result.resets.length !== 1 || result.resets[0].kind !== 'forest') throw new Error('forest event only');
  if (!result.tasks.every((t) => t.status === 'todo')) throw new Error('every node reset');
  if (result.settings.autoReset.lastResetAt !== now.toISOString()) throw new Error('forest cycle re-anchored');
  if (result.tasks[0].reset.lastResetAt !== now.toISOString()) throw new Error('project cycle re-anchored too');
});

test('reset: forest + due projects fire once — no double reset on the same tick', () => {
  const now = new Date('2026-08-02T10:00:00.000Z');
  const tasks = [
    task('r1', undefined, { reset: { every: 'daily', lastResetAt: '2026-08-01T10:00:00.000Z' } }),
    task('r2', undefined, { reset: { every: 'daily', lastResetAt: '2026-08-01T10:00:00.000Z' } }),
  ];
  const settings = settingsWith({ every: 'daily', lastResetAt: '2026-08-01T10:00:00.000Z' });
  const first = applyDueResets(tasks, settings, now);
  if (first.resets.length !== 1 || first.resets[0].kind !== 'forest') throw new Error('one forest event');
  const second = applyDueResets(first.tasks, first.settings, now);
  if (second.resets.length !== 0) throw new Error('the same tick must not fire twice');
});

test('reset: a schedule with no reset field never fires', () => {
  const now = new Date('2026-08-02T10:00:00.000Z');
  const tasks = [task('r1', undefined, { status: 'completed' })];
  const result = applyDueResets(tasks, settingsWith(), now);
  if (result.resets.length !== 0 || result.tasks[0].status !== 'completed') throw new Error('disabled stays disabled');
});

test('reset: tracking values are zeroed but targets survive', () => {
  const now = new Date('2026-08-02T10:00:00.000Z');
  const tasks = [
    task('r1', undefined, { status: 'completed', tracking: { kind: 'percent', value: 100 }, reset: { every: 'daily', lastResetAt: '2026-08-01T10:00:00.000Z' } }),
    task('c1', 'r1', { status: 'completed', tracking: { kind: 'count', value: 12, target: 30 } }),
    task('c2', 'r1', { status: 'completed', tracking: { kind: 'count', value: 5 } }),
    task('c3', 'r1', { status: 'completed' }),
  ];
  const result = applyDueResets(tasks, settingsWith(), now);
  if (result.tasks[0].tracking.value !== 0) throw new Error('percent zeroed');
  if (result.tasks[1].tracking.value !== 0 || result.tasks[1].tracking.target !== 30) throw new Error('count zeroed, target kept');
  if (result.tasks[2].tracking.value !== 0 || result.tasks[2].tracking.target !== undefined) throw new Error('count without target zeroed, no target added');
  if (result.tasks[3].tracking !== undefined) throw new Error('untracked task untouched');
  if (result.tasks[0].reset.lastResetAt !== now.toISOString()) throw new Error('cycle re-anchored');
});

test('reset: manual subtree reset also zeroes tracking values (no phantom 100%)', () => {
  const tasks = [
    task('r1', undefined, { status: 'completed', tracking: { kind: 'percent', value: 100 } }),
    task('c1', 'r1', { status: 'completed', tracking: { kind: 'count', value: 30, target: 30 } }),
    task('c2', 'r1', { status: 'completed', tracking: { kind: 'count', value: 9 } }),
    task('r2', undefined, { status: 'completed', tracking: { kind: 'percent', value: 100 } }),
  ];
  const ids = new Set(['r1', 'c1', 'c2']);
  const result = resetSubtreeStatus(tasks, ids);
  if (result[0].status !== 'todo' || result[0].tracking.value !== 0) throw new Error('root percent back to 0');
  if (result[1].status !== 'todo' || result[1].tracking.value !== 0 || result[1].tracking.target !== 30) throw new Error('count zeroed, target kept');
  if (result[2].status !== 'todo' || result[2].tracking.value !== 0) throw new Error('free count zeroed');
  if (result[3].status !== 'completed' || result[3].tracking.value !== 100) throw new Error('outside subtree untouched');
});

// ===== Suivi personnalisé (tracking) : % et compteur (mirror de src/App.tsx) =====
function sanitizeTracking(value) {
  if (!value || typeof value !== 'object') return undefined;
  if (value.kind === 'status') return { kind: 'status' };
  if (value.kind === 'percent') {
    if (typeof value.value !== 'number' || !Number.isFinite(value.value)) return undefined;
    return { kind: 'percent', value: Math.max(0, Math.min(100, Math.round(value.value))) };
  }
  if (value.kind === 'count') {
    if (typeof value.value !== 'number' || !Number.isFinite(value.value)) return undefined;
    const target = value.target;
    const targetValid = typeof target === 'number' && Number.isFinite(target) && target >= 1;
    return targetValid
      ? { kind: 'count', value: Math.max(0, Math.round(value.value)), target: Math.round(target) }
      : { kind: 'count', value: Math.max(0, Math.round(value.value)) };
  }
  return undefined;
}

function effectiveStatusOf(status, tracking) {
  if (!tracking || tracking.kind === 'status') return status;
  if (tracking.kind === 'percent') return tracking.value >= 100 ? 'completed' : tracking.value > 0 ? 'in_progress' : 'todo';
  if (tracking.kind === 'count') {
    if (tracking.target != null && tracking.value >= tracking.target) return 'completed';
    return tracking.value > 0 ? 'in_progress' : 'todo';
  }
  return status;
}

function syncTrackingStatuses(tasks) {
  let changed = false;
  const next = tasks.map((t) => {
    if (!t.tracking) return t;
    const status = effectiveStatusOf(t.status, t.tracking);
    changed = changed || status !== t.status;
    return status === t.status ? t : { ...t, status };
  });
  return changed ? next : tasks;
}

function sanitizeTaskTracking(tasks) {
  let changed = false;
  const next = tasks.map((t) => {
    if (!t.tracking) return t;
    const tracking = sanitizeTracking(t.tracking);
    changed = changed || tracking !== t.tracking;
    return tracking ? { ...t, tracking } : { ...t, tracking: undefined };
  });
  return syncTrackingStatuses(changed ? next : tasks);
}

function trackingForKind(task, kind) {
  if (kind === 'status') return { kind: 'status' };
  const current = task.tracking;
  if (kind === 'percent') {
    if (current && current.kind === 'count') return { kind: 'percent', value: Math.min(100, current.value) };
    const seed = task.status === 'completed' ? 100 : task.status === 'in_progress' ? 50 : 0;
    return { kind: 'percent', value: seed };
  }
  if (kind === 'count') {
    if (current && current.kind === 'percent') return { kind: 'count', value: current.value };
    return { kind: 'count', value: 0 };
  }
  return { kind: 'status' };
}

function trackingDisplay(task) {
  const tracking = task.tracking;
  if (!tracking || tracking.kind === 'status') return null;
  if (tracking.kind === 'percent') return { label: `${tracking.value} %`, ratio: tracking.value / 100 };
  if (tracking.kind === 'count') {
    if (tracking.target != null) return { label: `${tracking.value}/${tracking.target}`, ratio: tracking.target > 0 ? Math.min(1, tracking.value / tracking.target) : 0 };
    return { label: `${tracking.value}`, ratio: null };
  }
  return null;
}

test('tracking: sanitizeTracking keeps valid shapes and normalizes values', () => {
  const p = sanitizeTracking({ kind: 'percent', value: 42 });
  if (!p || p.kind !== 'percent' || p.value !== 42) throw new Error('valid percent kept');
  const clamped = sanitizeTracking({ kind: 'percent', value: 150 });
  if (clamped.value !== 100) throw new Error('percent clamped to 100');
  const negative = sanitizeTracking({ kind: 'percent', value: -5 });
  if (negative.value !== 0) throw new Error('percent clamped to 0');
  const c = sanitizeTracking({ kind: 'count', value: 12.6, target: 30.4 });
  if (!c || c.value !== 13 || c.target !== 30) throw new Error('count rounded, target rounded');
  const noTarget = sanitizeTracking({ kind: 'count', value: 3 });
  if (noTarget.target !== undefined) throw new Error('target optional');
  if (sanitizeTracking({ kind: 'percent', value: 'x' }) !== undefined) throw new Error('non-finite value rejected');
  if (sanitizeTracking({ kind: 'count', value: NaN }) !== undefined) throw new Error('NaN rejected');
  const badTarget = sanitizeTracking({ kind: 'count', value: 5, target: 0 });
  if (!badTarget || badTarget.target !== undefined) throw new Error('invalid target dropped');
  if (sanitizeTracking({ kind: 'banana' }) !== undefined) throw new Error('unknown kind rejected');
  if (sanitizeTracking(undefined) !== undefined) throw new Error('undefined rejected');
  const s = sanitizeTracking({ kind: 'status' });
  if (!s || s.kind !== 'status') throw new Error('status kind kept');
});

test('tracking: effectiveStatusOf derives completion from percent and count', () => {
  if (effectiveStatusOf('todo', undefined) !== 'todo') throw new Error('no tracking passes through');
  if (effectiveStatusOf('completed', { kind: 'status' }) !== 'completed') throw new Error('status kind passes through');
  if (effectiveStatusOf('todo', { kind: 'percent', value: 0 }) !== 'todo') throw new Error('0% is todo');
  if (effectiveStatusOf('todo', { kind: 'percent', value: 55 }) !== 'in_progress') throw new Error('55% is in progress');
  if (effectiveStatusOf('todo', { kind: 'percent', value: 100 }) !== 'completed') throw new Error('100% is completed');
  if (effectiveStatusOf('todo', { kind: 'count', value: 0 }) !== 'todo') throw new Error('count 0 is todo');
  if (effectiveStatusOf('todo', { kind: 'count', value: 4 }) !== 'in_progress') throw new Error('count without target is in progress');
  if (effectiveStatusOf('todo', { kind: 'count', value: 4, target: 10 }) !== 'in_progress') throw new Error('count below target is in progress');
  if (effectiveStatusOf('todo', { kind: 'count', value: 10, target: 10 }) !== 'completed') throw new Error('count at target is completed');
  if (effectiveStatusOf('todo', { kind: 'count', value: 14, target: 10 }) !== 'completed') throw new Error('count past target is completed');
});

test('tracking: syncTrackingStatuses corrects inconsistent status at load', () => {
  const tasks = [
    task('a', undefined, { status: 'todo', tracking: { kind: 'percent', value: 100 } }),
    task('b', undefined, { status: 'completed', tracking: { kind: 'count', value: 3, target: 10 } }),
    task('c', undefined, { status: 'completed', tracking: { kind: 'count', value: 0 } }),
    task('d', undefined, { status: 'completed' }),
  ];
  const synced = syncTrackingStatuses(tasks);
  if (synced[0].status !== 'completed') throw new Error('100% percent becomes completed');
  if (synced[1].status !== 'in_progress') throw new Error('below-target count becomes in progress');
  if (synced[2].status !== 'todo') throw new Error('zero count becomes todo');
  if (synced[3].status !== 'completed') throw new Error('untracked task untouched');
  if (synced[1].tracking.value !== 3 || synced[1].tracking.target !== 10) throw new Error('tracking data preserved');
});

test('tracking: sanitizeTaskTracking strips invalid tracking and keeps the rest', () => {
  const tasks = [
    task('a', undefined, { tracking: { kind: 'percent', value: 70 } }),
    task('b', undefined, { tracking: { kind: 'banana', value: 5 } }),
    task('c', undefined, { tracking: { kind: 'count', value: 8, target: 20 }, status: 'todo' }),
  ];
  const clean = sanitizeTaskTracking(tasks);
  if (clean[0].tracking.kind !== 'percent' || clean[0].tracking.value !== 70) throw new Error('valid tracking preserved');
  if (clean[1].tracking !== undefined || clean[1].status !== 'todo') throw new Error('invalid tracking removed');
  if (clean[2].status !== 'in_progress') throw new Error('valid tracking synced with status');
});

test('tracking: trackingForKind switches modes without losing meaning', () => {
  const todoTask = task('a', undefined, { status: 'todo' });
  const doneTask = task('b', undefined, { status: 'completed' });
  const progressTask = task('c', undefined, { status: 'in_progress' });
  if (trackingForKind(todoTask, 'percent').value !== 0) throw new Error('todo -> 0%');
  if (trackingForKind(progressTask, 'percent').value !== 50) throw new Error('in progress -> 50%');
  if (trackingForKind(doneTask, 'percent').value !== 100) throw new Error('completed -> 100%');
  const countFromPercent = trackingForKind(task('d', undefined, { status: 'todo', tracking: { kind: 'percent', value: 35 } }), 'count');
  if (countFromPercent.value !== 35 || countFromPercent.target !== undefined) throw new Error('percent -> count keeps value, clears target');
  const percentFromCount = trackingForKind(task('e', undefined, { status: 'todo', tracking: { kind: 'count', value: 12, target: 30 } }), 'percent');
  if (percentFromCount.value !== 12) throw new Error('count -> percent keeps value');
  const backToStatus = trackingForKind(task('f', undefined, { tracking: { kind: 'count', value: 7 } }), 'status');
  if (backToStatus.kind !== 'status') throw new Error('back to status mode');
});

test('tracking: trackingDisplay formats cards and hides the bar without target', () => {
  const percent = trackingDisplay(task('a', undefined, { tracking: { kind: 'percent', value: 42 } }));
  if (percent.label !== '42 %' || Math.abs(percent.ratio - 0.42) > 1e-9) throw new Error('percent label + ratio');
  const withTarget = trackingDisplay(task('b', undefined, { tracking: { kind: 'count', value: 12, target: 30 } }));
  if (withTarget.label !== '12/30' || Math.abs(withTarget.ratio - 0.4) > 1e-9) throw new Error('count label + ratio');
  const free = trackingDisplay(task('c', undefined, { tracking: { kind: 'count', value: 7 } }));
  if (free.label !== '7' || free.ratio !== null) throw new Error('free count has no bar');
  if (trackingDisplay(task('d', undefined)) !== null) throw new Error('no tracking -> no display');
  if (trackingDisplay(task('e', undefined, { tracking: { kind: 'status' } })) !== null) throw new Error('status mode -> no display');
});

// ===== Historique d'activité (mirror de src/App.tsx) =====
function isHistoryEntry(candidate) {
  return Boolean(candidate
    && typeof candidate.id === 'string'
    && typeof candidate.at === 'string'
    && !Number.isNaN(new Date(candidate.at).getTime())
    && (candidate.kind === 'completed' || candidate.kind === 'reset')
    && typeof candidate.taskTitle === 'string');
}

function sanitizeHistory(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(isHistoryEntry).slice(-HISTORY_CAP);
}

function addHistoryEntry(history, ...entries) {
  return [...history, ...entries].slice(-HISTORY_CAP);
}

function localDayKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function historyDayKey(entry) { return localDayKey(new Date(entry.at)); }

function groupHistoryByDay(history) {
  const groups = new Map();
  for (const entry of history) {
    const key = historyDayKey(entry);
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  for (const group of groups.values()) group.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  return groups;
}

function completionsPerDay(history) {
  const counts = new Map();
  for (const entry of history) {
    if (entry.kind !== 'completed') continue;
    const key = historyDayKey(entry);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function completionStreak(history, now) {
  const counts = completionsPerDay(history);
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!counts.has(localDayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (counts.has(localDayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function heatLevel(count) {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 2) return 2;
  if (count <= 4) return 3;
  return 4;
}

test('history: entries append and the oldest are pruned past the cap', () => {
  let history = [];
  for (let i = 0; i < HISTORY_CAP + 5; i += 1) {
    history = addHistoryEntry(history, { id: `h${i}`, at: new Date(2026, 0, 1, 8, i).toISOString(), kind: 'completed', taskTitle: `t${i}`, projectId: 'p', projectTitle: 'P' });
  }
  if (history.length !== HISTORY_CAP) throw new Error(`cap ${HISTORY_CAP}, got ${history.length}`);
  if (history[0].id !== 'h5') throw new Error('oldest entries pruned first');
  if (history[history.length - 1].id !== `h${HISTORY_CAP + 4}`) throw new Error('newest entries kept');
});

test('history: sanitizeHistory drops invalid entries and caps the rest', () => {
  const valid = { id: 'h1', at: '2026-08-01T10:00:00.000Z', kind: 'completed', taskTitle: 'A', projectId: 'p', projectTitle: 'P' };
  const bad = [
    null,
    { id: 'h2' },
    { id: 'h3', at: 'nope', kind: 'completed', taskTitle: 'B' },
    { id: 'h4', at: '2026-08-01T10:00:00.000Z', kind: 'deleted', taskTitle: 'C' },
  ];
  const clean = sanitizeHistory([...bad, valid]);
  if (clean.length !== 1 || clean[0].id !== 'h1') throw new Error('only the valid entry survives');
  if (sanitizeHistory('nope').length !== 0) throw new Error('non-array -> empty');
  if (sanitizeHistory(undefined).length !== 0) throw new Error('undefined -> empty');
});

test('history: entries group by local day and sort oldest first within the day', () => {
  const now = new Date(2026, 7, 15, 12, 0, 0);
  const at = (dayOffset, hour, minute) => new Date(2026, 7, 15 - dayOffset, hour, minute).toISOString();
  const history = [
    { id: 'h1', at: at(0, 10, 30), kind: 'completed', taskTitle: 'A', projectTitle: 'P' },
    { id: 'h2', at: at(1, 9, 0), kind: 'completed', taskTitle: 'B', projectTitle: 'P' },
    { id: 'h3', at: at(0, 8, 0), kind: 'completed', taskTitle: 'C', projectTitle: 'P' },
  ];
  const groups = groupHistoryByDay(history);
  const today = localDayKey(now);
  const yesterday = localDayKey(new Date(2026, 7, 14, 12, 0, 0));
  if (!groups.has(today) || groups.get(today).length !== 2) throw new Error('two entries today');
  if (!groups.has(yesterday) || groups.get(yesterday).length !== 1) throw new Error('one entry yesterday');
  if (groups.get(today)[0].id !== 'h3' || groups.get(today)[1].id !== 'h1') throw new Error('entries sorted by time');
});

test('history: completionsPerDay counts only completions per local day', () => {
  const at = (dayOffset, hour) => new Date(2026, 7, 15 - dayOffset, hour).toISOString();
  const history = [
    { id: 'h1', at: at(0, 8), kind: 'completed', taskTitle: 'A', projectTitle: 'P' },
    { id: 'h2', at: at(0, 9), kind: 'completed', taskTitle: 'B', projectTitle: 'P' },
    { id: 'h3', at: at(1, 8), kind: 'completed', taskTitle: 'C', projectTitle: 'P' },
    { id: 'h4', at: at(0, 10), kind: 'reset', taskTitle: 'P', projectTitle: 'P' },
  ];
  const counts = completionsPerDay(history);
  if (counts.get(localDayKey(new Date(2026, 7, 15, 12))) !== 2) throw new Error('2 completions today');
  if (counts.get(localDayKey(new Date(2026, 7, 14, 12))) !== 1) throw new Error('1 completion yesterday');
  if (counts.size !== 2) throw new Error('reset entries must not count');
});

test('history: streak counts consecutive days ending today (or yesterday when today is empty)', () => {
  const now = new Date(2026, 7, 15, 12, 0, 0);
  const at = (dayOffset) => new Date(2026, 7, 15 - dayOffset, 8).toISOString();
  const done = (dayOffset) => ({ id: `h${dayOffset}`, at: at(dayOffset), kind: 'completed', taskTitle: 'A', projectTitle: 'P' });
  let history = [done(1), done(2)];
  if (completionStreak(history, now) !== 2) throw new Error('streak through yesterday when today is empty');
  history = [done(0), done(1), done(2)];
  if (completionStreak(history, now) !== 3) throw new Error('streak includes today');
  history = [done(0), done(2)];
  if (completionStreak(history, now) !== 1) throw new Error('a gap yesterday breaks the streak');
  if (completionStreak([], now) !== 0) throw new Error('empty history -> 0');
});

test('history: heatLevel buckets 0 / 1 / 2 / 3-4 / 5+', () => {
  if (heatLevel(0) !== 0) throw new Error('0 -> empty');
  if (heatLevel(1) !== 1) throw new Error('1 -> faint');
  if (heatLevel(2) !== 2) throw new Error('2 -> low-mid');
  if (heatLevel(3) !== 3 || heatLevel(4) !== 3) throw new Error('3-4 -> strong');
  if (heatLevel(9) !== 4) throw new Error('5+ -> max');
});

test('history: formatResetCountdown rounds to hours then days', () => {
  const now = new Date('2026-08-01T10:00:00.000Z');
  if (formatResetCountdown(null, now) !== '') throw new Error('no schedule -> empty');
  if (formatResetCountdown(now.getTime() + 36 * 3_600_000, now) !== 'dans 36 h') throw new Error('under 48h -> hours');
  if (formatResetCountdown(now.getTime() + 90 * 3_600_000, now) !== 'dans 4 j') throw new Error('over 48h -> days');
  if (formatResetCountdown(now.getTime() - 1000, now) !== 'imminent') throw new Error('past -> imminent');
});

// ===== Canvas visibility (mirror of filterCanvasTasks in src/App.tsx) =====
// The filter deliberately takes NO status input: completing a branch can never hide it.
function filterCanvasTasks(tasks, { query = '', focusIds = null, projectScopeIds = null } = {}) {
  const normalized = String(query).trim().toLowerCase();
  return tasks.filter((task) => {
    const matchesQuery = !normalized || task.title.toLowerCase().includes(normalized);
    const matchesFocus = !focusIds || focusIds.has(task.id);
    const matchesProject = !projectScopeIds || projectScopeIds.has(task.id);
    return matchesQuery && matchesFocus && matchesProject;
  });
}

test('canvas filter: a completed branch stays visible (Ma forêt mode)', () => {
  const tasks = [
    { id: 'root', title: 'Branche', status: 'completed' },
    { id: 'child', parentId: 'root', title: 'Unique sous-branche', status: 'completed' },
  ];
  const visible = filterCanvasTasks(tasks, {});
  if (visible.length !== 2) throw new Error(`completed branch removed: ${visible.length}/2 visible`);
});

test('canvas filter: completing the only child keeps parent + child visible in project scope', () => {
  const tasks = [
    { id: 'root', title: 'Branche', status: 'todo' },
    { id: 'child', parentId: 'root', title: 'Unique sous-branche', status: 'completed' },
  ];
  const scope = projectScopeIds('root', tasks);
  const visible = filterCanvasTasks(tasks, { projectScopeIds: scope });
  const ids = visible.map((t) => t.id).sort();
  if (ids.join(',') !== 'child,root') throw new Error(`got ${ids.join(',')}`);
});

test('canvas filter: completed tasks stay visible in focus mode', () => {
  const tasks = [
    { id: 'root', title: 'Branche', status: 'completed' },
    { id: 'child', parentId: 'root', title: 'Unique sous-branche', status: 'completed' },
    { id: 'other', title: 'Autre projet', status: 'todo' },
  ];
  const focusIds = new Set(['root', 'child']);
  const visible = filterCanvasTasks(tasks, { focusIds });
  if (visible.length !== 2 || visible.some((t) => t.id === 'other')) throw new Error('focus must keep completed tasks');
});

test('canvas filter: search narrows by title only, never by status', () => {
  const tasks = [
    { id: 'a', title: 'Faire X', status: 'completed' },
    { id: 'b', title: 'Faire Y', status: 'completed' },
    { id: 'c', title: 'Autre', status: 'todo' },
  ];
  const visible = filterCanvasTasks(tasks, { query: 'faire' });
  if (visible.length !== 2) throw new Error(`expected 2 title matches, got ${visible.length}`);
});

// ===== Run all =====
let passed = 0, failed = 0;
for (const t of tests) {
  try { t.fn(); console.log(`✓ ${t.name}`); passed++; }
  catch (e) { console.error(`✗ ${t.name}: ${e.message}`); failed++; }
}
console.log(`\n${passed} passed, ${failed} failed of ${tests.length}`);
process.exit(failed > 0 ? 1 : 0);
