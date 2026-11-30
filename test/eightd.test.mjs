import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, gateIssues, advance, clocks, similar, pareto, reportStorage, reopenAt, newId, summarize } from '../src/lib/eightd.js';

const T0 = '2026-12-01T00:00:00.000Z';
const at = (h) => new Date(Date.parse(T0) + h * 36e5).toISOString();

function filledThrough(stage) {
  const s = emptyState(T0);
  Object.assign(s, { customer: 'Northstar Motors', partNumber: 'BRK-2207', defectQty: '312' });
  s.d0.emergency = 'Quarantined finished goods; 100% visual check at shipping';
  s.d1 = { champion: 'Quality manager', members: [{ name: 'A', role: 'Quality' }, { name: 'B', role: 'Production' }, { name: 'C', role: 'Maintenance' }] };
  s.d2 = { statement: 'Burr on mounting hole of bracket', what: 'burr', where: 'press line 3', when: 'night shift', howMany: '312 pcs', isNotWhat: 'no cracks', isNotWhere: 'line 2 ok', isNotWhen: '', isNotHowMany: '' };
  s.d3 = { actions: [{ id: 'a', text: 'Sort stock', done: true }], suspect: '4000', checked: '4000', rejected: '312', verified: true };
  const occ = { id: 'r1', cat: 'Machine', text: 'Worn punch', status: 'verified', root: true, kind: 'occurrence' };
  const esc = { id: 'r2', cat: 'Measurement', text: 'Go-gauge does not catch burr', status: 'verified', root: true, kind: 'escape' };
  s.d4 = { causes: [occ, esc, { id: 'x', cat: 'Material', text: 'Coil hardness', status: 'ruledOut' }], whys: { r1: ['a', 'b', 'c'], r2: ['a', 'b', 'c'] } };
  s.d5 = { pcas: [{ id: 'p1', rootId: 'r1', text: 'Punch change every 50k strokes', verification: 'Cpk' }, { id: 'p2', rootId: 'r2', text: 'Add burr height gauge', verification: 'MSA' }] };
  s.d6 = { actions: [{ id: 'i1', pcaId: 'p1', text: 'PM schedule', done: true }, { id: 'i2', pcaId: 'p2', text: 'Gauge', done: true }], validation: '0 burrs in 20k pcs' };
  s.d7 = { pfmea: true, controlPlan: true, workInstruction: false, training: true, horizontal: 'BRK-2208 same die', lesson: 'Track punch strokes' };
  s.d8 = { recognition: 'Thanks team' };
  return s;
}

test('empty 8D: D0 gate lists what is missing', () => {
  const m = gateIssues(emptyState(T0), 'D0');
  assert.deepEqual(m, ['Customer', 'Part number', 'Defect quantity reported', 'Emergency response taken']);
});

test('advance refuses an open gate and walks a complete 8D to closure', () => {
  assert.throws(() => advance(emptyState(T0), T0), /D0 is not complete/);
  let s = filledThrough('D8');
  for (let i = 0; i < 9; i++) s = advance(s, at(i + 1));
  assert.equal(s.closedAt, at(9));
  assert.equal(Object.keys(s.done).length, 9);
});

test('D1 needs a cross-functional team', () => {
  const s = filledThrough();
  s.d1.members = [{ name: 'A', role: 'Quality' }, { name: 'B', role: 'quality' }, { name: 'C', role: 'Quality ' }];
  assert.ok(gateIssues(s, 'D1').includes('A cross-functional team (2+ different roles)'));
});

test('D4 needs both an occurrence and an escape root cause with 5-why chains', () => {
  const s = filledThrough();
  s.d4.causes = s.d4.causes.filter((c) => c.kind !== 'escape');
  s.d4.whys.r1 = ['only one'];
  const m = gateIssues(s, 'D4');
  assert.ok(m.includes('A verified root cause for why it escaped detection'));
  assert.ok(m.some((x) => x.startsWith('5-Why chain')));
});

test('clocks: containment met in time, closure overdue', () => {
  const s = filledThrough();
  s.done = { D3: at(20) };
  const c = clocks(s, at(24 * 31));
  assert.equal(c.find((x) => x.stage === 'D3').status, 'met');
  assert.equal(c.find((x) => x.stage === 'D5').status, 'overdue');
  assert.equal(c.find((x) => x.stage === 'D8').status, 'overdue');
  const late = clocks({ ...s, done: { D3: at(30) } }, at(31)).find((x) => x.stage === 'D3');
  assert.equal(late.status, 'late');
  assert.equal(late.hours, -6);
});

test('lessons-learned recall ranks the same failure mode first and boosts the same part', () => {
  const past = (key, part, statement) => { const s = filledThrough(); s.partNumber = part; s.d2 = { ...s.d2, statement, what: '', where: '' }; return { key, summary: statement, state: s }; };
  const corpus = [
    past('QE-1', 'BRK-2207', 'Burr on bracket mounting hole after punching'),
    past('QE-2', 'HSG-1100', 'Porosity in aluminium die-cast housing'),
    past('QE-3', 'BRK-9000', 'Sharp burr on punched hole, customer assembly line injury risk'),
    past('QE-4', 'CLP-0042', 'Wrong colour paint on clip'),
  ];
  const r = similar({ key: 'QE-9', text: 'Burr found on punched mounting hole', partNumber: 'BRK-2207' }, corpus);
  assert.equal(r[0].key, 'QE-1');
  assert.ok(r[0].samePart);
  assert.ok(r.some((x) => x.key === 'QE-3'));
  assert.ok(!r.some((x) => x.key === 'QE-4'));
});

test('pareto counts root causes by 6M category', () => {
  const p = pareto([filledThrough(), filledThrough()]);
  assert.deepEqual(p.slice(0, 2), [{ category: 'Machine', count: 2 }, { category: 'Measurement', count: 2 }]);
});

test('report escapes user text and includes every stage', () => {
  const s = filledThrough();
  s.d2.statement = '<script>x</script> & burr';
  const html = reportStorage(s, { key: 'QE-1', summary: 'x', url: 'https://x' }, at(1));
  assert.ok(html.includes('&lt;script&gt;x&lt;/script&gt; &amp; burr'));
  for (const d of ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8']) assert.ok(html.includes(`<h2>${d}`), d);
});

test('reopen clears completion from that stage on', () => {
  let s = filledThrough();
  for (let i = 0; i < 9; i++) s = advance(s, at(i + 1));
  s = reopenAt(s, 'D6');
  assert.equal(s.stage, 'D6');
  assert.equal(s.closedAt, null);
  assert.deepEqual(Object.keys(s.done), ['D0', 'D1', 'D2', 'D3', 'D4', 'D5']);
});

test('summary for Rovo lists overdue gates and lessons', () => {
  const s = filledThrough();
  const sum = summarize(s, { key: 'QE-1', summary: 'Burr' }, at(48));
  assert.deepEqual(sum.overdue, ['D3']);
  assert.equal(sum.rootCauses.length, 2);
  assert.ok(newId().length >= 5);
});
