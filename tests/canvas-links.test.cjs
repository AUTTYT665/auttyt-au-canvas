const test = require('node:test');
const assert = require('node:assert/strict');
const links = require('../canvas-links.js');

const nodes = Object.entries({
  a: 'image',
  b: 'brief',
  c: 'skill',
  d: 'generate',
  out: 'result',
  note: 'note',
  group: 'group',
  batch: 'batch',
}).map(([id, kind]) => ({ id, kind }));

const port = (id, side) => (Array.isArray(id) ? { ids: id, side } : { id, side });
const edge = (id, source, target, extra = {}) => ({ id, source, target, ...extra });

test('existing studio edges import unchanged; malformed graphs and duplicate identifiers are rejected', () => {
  const legacy = [edge('1', 'b', 'c'), edge('2', 'a', 'c'), edge('3', 'c', 'out')];
  assert.deepEqual(links.validate(nodes, legacy), { edges: legacy, changed: false });
  assert.ok(links.validate(nodes, [edge('x', 'a', 'b'), edge('x', 'c', 'd')]).error);
  assert.ok(links.validate(nodes, [edge('x', 'a', 'missing')]).error);
  assert.ok(links.validate(nodes, [edge('x', 'note', 'a')]).error);
  assert.ok(links.validate(nodes, [edge('x', 'a', 'a')]).error);
  assert.ok(links.validate(nodes, [edge('x', 'a', 'b'), edge('y', 'a', 'b')]).error);
  assert.ok(links.validate(nodes, [edge('x', 'out', 'b')]).error);
  assert.ok(links.validate([...nodes, nodes[0]], []).error);
});

test('single, reversed and selection connections keep existing edges and skip duplicates, notes and self', () => {
  const existing = edge('old', 'a', 'c', { type: 'deletable' });
  const first = links.connect(nodes, [existing], port(['a', 'b', 'note', 'c'], 'out'), port('c', 'in'));
  assert.equal(first.changed, true);
  assert.equal(first.edges[0], existing);
  assert.deepEqual(
    first.edges.map((e) => [e.source, e.target]),
    [
      ['a', 'c'],
      ['b', 'c'],
    ],
  );
  const second = links.connect(nodes, first.edges, port(['b', 'c', 'out'], 'in'), port('d', 'out'));
  assert.equal(second.changed, true);
  assert.deepEqual(
    second.edges.slice(2).map((e) => [e.source, e.target]),
    [
      ['d', 'b'],
      ['d', 'c'],
      ['d', 'out'],
    ],
  );
  const third = links.connect(nodes, second.edges, port('out', 'in'), port('a', 'out'));
  assert.equal(third.changed, true);
  assert.equal(third.edges.filter((e) => e.target === 'out').length, 2);
  assert.equal(new Set(third.edges.map((e) => e.id)).size, third.edges.length);
  for (const [from, to] of [
    [port('a', 'out'), port('b', 'out')],
    [port('a', 'out'), port('a', 'in')],
    [port(['a', 'b'], 'out'), port(['c', 'd'], 'in')],
    [port('out', 'out'), port('a', 'in')],
    [port('a', 'out'), port('note', 'in')],
    [port(['b', 'gone'], 'out'), port('a', 'in')],
    [port('d', 'out'), port('out', 'in')],
  ]) {
    const result = links.connect(nodes, third.edges, from, to);
    assert.ok(result.error);
    assert.equal(result.edges, third.edges);
    assert.equal(result.changed, false);
  }
});

test('group edges round-trip via aggregate selection; explicit outfit slots remain separate', () => {
  assert.equal(links.canPort('groupNode', 'out'), false);
  assert.equal(links.canPort('note', 'in'), false);
  assert.equal(links.canPort('batch', 'in'), true);
  assert.equal(links.canPort('brief', 'in'), true);
  assert.equal(links.canPort('result', 'out'), false);
  assert.ok(links.connect(nodes, [], port('group', 'out'), port('b', 'in')).error);
  const grouped = links.connect(nodes, [], port(['group', 'b'], 'out'), port('a', 'in'));
  assert.equal(grouped.edges[0].source, 'group');
  assert.ok(!links.validate(nodes, grouped.edges).error);
  let edges = grouped.edges;
  for (const handle of ['person', 'garment']) {
    edges = links.connect(nodes, edges, port('a', 'out'), { id: 'batch', side: 'in', handle }).edges;
  }
  assert.deepEqual(
    edges.slice(-2).map((e) => e.targetHandle),
    ['person', 'garment'],
  );
});

test('outgoing migration carries metadata and leaves bridge, other side and excluded neighbors intact', () => {
  const edges = [
    edge('move', 'a', 'd', { style: { width: 3 }, targetHandle: 'one' }),
    edge('bridge', 'a', 'b'),
    edge('opposite', 'c', 'a'),
    edge('skip', 'a', 'batch'),
  ];
  const result = links.migrate(nodes, edges, port('a', 'out'), port('b', 'out'));
  assert.equal(result.changed, true);
  assert.deepEqual(result.edges[0], { ...edges[0], source: 'b' });
  assert.equal(edges[0].source, 'a');
  assert.ok(result.edges.slice(1).every((e, i) => e === edges[i + 1]));
  assert.ok(links.migrate(nodes, edges, port('a', 'out'), port('d', 'in')).error);
  assert.ok(links.migrate(nodes, edges, port(['a', 'b'], 'out'), port('d', 'out')).error);
  assert.ok(links.migrate(nodes, edges, port('a', 'out'), port('batch', 'out')).error);
  assert.ok(links.migrate(nodes, [], port('a', 'in'), port('c', 'in')).error);
});

test('incoming migration folds exact equivalent relations but preserves distinct slots and destination ids', () => {
  const style = { color: 'red', width: 2 };
  const edges = [
    edge('moving', 'd', 'a', { style, sourceHandle: 'a' }),
    edge('different-slot', 'd', 'a', { sourceHandle: 'b' }),
    edge('existing', 'd', 'c', { style: { width: 2, color: 'red' }, sourceHandle: 'a' }),
  ];
  const result = links.migrate(nodes, edges, port('a', 'in'), port('c', 'in'));
  assert.equal(result.changed, true);
  assert.deepEqual(result.edges, [{ ...edges[1], target: 'c' }, edges[2]]);
  assert.equal(result.edges[1], edges[2]);
});

test('a conflicting attributed edge rolls back all migrations, including otherwise valid edges', () => {
  const edges = Object.freeze([
    Object.freeze(edge('move', 'a', 'c')),
    Object.freeze(edge('conflict', 'a', 'd', { data: { label: 'one' } })),
    Object.freeze(edge('existing', 'b', 'd', { data: { label: 'two' } })),
  ]);
  const result = links.migrate(nodes, edges, port('a', 'out'), port('b', 'out'));
  assert.ok(result.error);
  assert.equal(result.changed, false);
  assert.equal(result.edges, edges);
});
