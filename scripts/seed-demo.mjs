#!/usr/bin/env node
/**
 * Seed a demo site with an 8D history for a fictional Thai auto-parts supplier.
 *
 *   ATLASSIAN_SITE=your-site.atlassian.net ATLASSIAN_EMAIL=you@example.com ATLASSIAN_TOKEN=… node scripts/seed-demo.mjs
 *
 * Creates (if missing) a Jira project QE "Quality Engineering" and a Confluence
 * space QUAL, then 8 closed 8Ds, 3 open ones and one fresh customer complaint
 * with no 8D yet (the one the demo video walks through). Every company,
 * customer, person and part number is made up.
 */
import { emptyState, PROPERTY_KEY, STAGES } from '../src/lib/eightd.js';

const SITE = process.env.ATLASSIAN_SITE;
const AUTH = 'Basic ' + Buffer.from(`${process.env.ATLASSIAN_EMAIL}:${process.env.ATLASSIAN_TOKEN}`).toString('base64');
if (!SITE || !process.env.ATLASSIAN_TOKEN) throw new Error('Set ATLASSIAN_SITE, ATLASSIAN_EMAIL, ATLASSIAN_TOKEN');

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`https://${SITE}${path}`, {
    method,
    headers: { Authorization: AUTH, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const DAY = 864e5;
const NOW = Date.now();
const ago = (days, hours = 0) => new Date(NOW - days * DAY + hours * 36e5).toISOString();
const adf = (text) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

const TEAM = [
  { name: 'Somchai Kittisak', role: 'Quality' },
  { name: 'Nattaya Prasert', role: 'Production' },
  { name: 'Wichai Thongdee', role: 'Maintenance' },
  { name: 'Ploy Srisuk', role: 'Process engineering' },
];

let n = 0;
const id = () => `s${++n}`;

/**
 * Build a full 8D state. `upTo` = the last completed stage ('D8' = closed),
 * `openedDaysAgo` sets the clocks; `stageDays` spreads completion times.
 */
function make(spec) {
  const s = emptyState(ago(spec.openedDaysAgo));
  Object.assign(s, { customer: spec.customer, partNumber: spec.part, severity: spec.severity || 'B', defectQty: String(spec.qty) });
  s.d0.emergency = spec.emergency;
  s.d1 = { champion: 'Somchai Kittisak (QA manager)', members: spec.team || TEAM.slice(0, 3) };
  s.d2 = { ...s.d2, ...spec.d2 };
  s.d3 = { actions: spec.containment.map((t) => ({ id: id(), text: t, due: '', done: true })), suspect: String(spec.suspect), checked: String(spec.suspect), rejected: String(spec.rejected), verified: true };
  const causes = [];
  const whys = {};
  for (const c of spec.causes) {
    const cid = id();
    causes.push({ id: cid, cat: c.cat, text: c.text, status: c.status || 'verified', root: !!c.root, kind: c.kind || 'occurrence' });
    if (c.whys) whys[cid] = c.whys;
  }
  s.d4 = { causes, whys };
  const roots = causes.filter((c) => c.root);
  s.d5 = { pcas: spec.pcas.map((p, i) => ({ id: id(), rootId: roots[i]?.id || roots[0].id, text: p.text, verification: p.verification })) };
  s.d6 = { actions: s.d5.pcas.map((p) => ({ id: id(), pcaId: p.id, text: `Implement: ${p.text}`, due: '', done: true })), validation: spec.validation };
  s.d7 = { pfmea: true, controlPlan: true, workInstruction: true, training: true, horizontal: spec.horizontal, lesson: spec.lesson };
  s.d8 = { recognition: 'Thank you team — customer accepted the 8D.' };
  // Completion times: D3 inside the 24 h clock unless told otherwise.
  const upTo = STAGES.findIndex((x) => x.id === spec.upTo);
  const offsets = spec.offsets || [0.1, 0.2, 0.4, 0.8, 6, 9, 20, 24, 26];
  s.done = {};
  for (let i = 0; i <= upTo; i++) s.done[STAGES[i].id] = new Date(Date.parse(s.openedAt) + offsets[i] * DAY).toISOString();
  if (spec.upTo === 'D8') { s.closedAt = s.done.D8; s.stage = 'D8'; } else s.stage = STAGES[upTo + 1].id;
  // Trim the record to what an open 8D would really contain.
  if (upTo < 3) { s.d3.verified = false; s.d3.actions = s.d3.actions.map((a) => ({ ...a, done: false })); }
  if (upTo < 4) { s.d4 = spec.openCauses ? { causes: spec.openCauses.map((c) => ({ id: id(), status: 'suspect', root: false, kind: 'occurrence', ...c })), whys: {} } : { causes: [], whys: {} }; s.d5 = { pcas: [] }; s.d6 = { actions: [], validation: '' }; }
  if (upTo < 6) { s.d6.validation = ''; s.d6.actions = s.d6.actions.map((a, i) => ({ ...a, done: i === 0 })); }
  if (upTo < 7) { s.d7 = { pfmea: false, controlPlan: false, workInstruction: false, training: false, horizontal: '', lesson: '' }; s.d8 = { recognition: '' }; }
  return s;
}

const withIndex = (state) => ({
  ...state,
  idx: { stage: state.closedAt ? 'CLOSED' : state.stage, part: state.partNumber.toUpperCase(), customer: state.customer, open: state.closedAt ? 'no' : 'yes', opened: state.openedAt.slice(0, 10) },
});

/* ------------------------------ the history ------------------------------ */

const CLOSED = [
  {
    summary: 'Burr on mounting hole — bracket BRK-2207', customer: 'Northstar Motors', part: 'BRK-2207', qty: 184, severity: 'B', openedDaysAgo: 152,
    emergency: 'Customer line stock quarantined (2 pallets). 100% burr check at our shipping dock from lot 2604-C.',
    d2: { statement: 'Burr up to 0.3 mm on the Ø8.5 mounting hole of bracket BRK-2207 stops the bolt seating at the customer assembly line', what: 'Burr on punched Ø8.5 hole, exit side', where: 'Press line 3, piercing die D-2207-04', when: 'Lots 2604-A to 2604-C, all shifts', howMany: '184 pcs of 6,000 delivered', isNotWhat: 'Not on the Ø6 holes', isNotWhere: 'Not on press line 2 (same die design)', isNotWhen: 'Not before lot 2604-A' },
    containment: ['Quarantine and sort customer stock', '100% burr check at shipping with fingernail test + gauge'], suspect: 6000, rejected: 184,
    causes: [
      { cat: 'Machine', text: 'Piercing punch worn, edge radius 0.12 mm', root: true, whys: ['Burr forms on the exit side of the hole', 'Punch edge radius had grown to 0.12 mm', 'Punch ran 140,000 strokes without regrind', 'Nobody tracked strokes per punch', 'The PM plan was calendar-based, not stroke-based'] },
      { cat: 'Measurement', text: 'Go/no-go pin gauge cannot detect burr height', root: true, kind: 'escape', whys: ['Defective parts passed final inspection', 'Inspection used a go/no-go pin only', 'A pin checks diameter, not burr height', 'Control plan had no burr characteristic'] },
      { cat: 'Material', text: 'Coil hardness out of spec', status: 'ruledOut' },
      { cat: 'Man', text: 'New operator on night shift', status: 'ruledOut' },
    ],
    pcas: [{ text: 'Regrind piercing punches every 60,000 strokes, counted by the press stroke counter', verification: 'Burr height < 0.1 mm on 3 lots' }, { text: 'Add burr-height check with dial gauge, 1 pc every 2 h, to the control plan', verification: 'MSA gauge R&R 9%' }],
    validation: '0 burrs above 0.1 mm in 18,000 pcs over 3 lots; customer confirmed no further rejects.',
    horizontal: 'Same stroke counting rolled out to dies D-2208, D-2209, D-3150.', lesson: 'Count strokes on every piercing punch and regrind at 60k — and reset the counter when the punch is changed.', upTo: 'D8',
  },
  {
    summary: 'Porosity leak on die-cast housing HSG-1100', customer: 'Andaman Trucks', part: 'HSG-1100', qty: 37, severity: 'A', openedDaysAgo: 131,
    emergency: 'Shipments held; 100% helium leak test at 2.0 bar added before packing.',
    d2: { statement: 'Oil leak through porosity in the boss area of aluminium housing HSG-1100 found at customer end-of-line test', what: 'Gas porosity in boss, leak path to oil gallery', where: 'Die-cast cell 2, die HSG-1100-B', when: 'Week 31–32, after die maintenance', howMany: '37 pcs', isNotWhat: 'No shrinkage cracks', isNotWhere: 'Not cell 1', isNotWhen: 'Not before die maintenance' },
    containment: ['Hold and leak-test all stock at 2.0 bar'], suspect: 2400, rejected: 41,
    causes: [
      { cat: 'Machine', text: 'Vacuum valve clogged after die maintenance', root: true, whys: ['Gas trapped in boss', 'Vacuum level only 180 mbar', 'Vacuum valve partly clogged', 'Valve not cleaned during die maintenance', 'Maintenance checklist did not include the valve'] },
      { cat: 'Measurement', text: 'Leak test pressure set to 0.5 bar instead of 2.0', root: true, kind: 'escape', whys: ['Leaky parts passed our test', 'Test pressure was 0.5 bar', 'Recipe changed during a tester repair', 'Recipe had no lock or verification'] },
      { cat: 'Material', text: 'Alloy hydrogen content', status: 'ruledOut' },
    ],
    pcas: [{ text: 'Add vacuum-valve cleaning and vacuum-level check to die maintenance checklist', verification: 'Vacuum ≥ 60 mbar on 5 shots after each maintenance' }, { text: 'Lock leak-test recipe; daily master-leak check', verification: 'Master part rejected 10/10' }],
    validation: 'X-ray of 200 pcs: no porosity in the boss. 0 leaks in 9,000 pcs.', horizontal: 'Checklist applied to all 4 die-cast dies.', lesson: 'After die maintenance, prove the vacuum level before the first good shot.', upTo: 'D8',
  },
  {
    summary: 'Rust on brake bracket BRK-3150 after sea shipment', customer: 'Northstar Motors', part: 'BRK-3150', qty: 420, severity: 'B', openedDaysAgo: 118,
    emergency: 'Customer stock inspected; rusty parts scrapped; air freight replacement sent.',
    d2: { statement: 'Red rust on uncoated surfaces of BRK-3150 when containers arrive at the customer during monsoon season', what: 'Red rust, uncoated faces', where: 'Export containers from Laem Chabang', when: 'July–September shipments', howMany: '420 pcs in 3 containers', isNotWhat: 'No rust on e-coated faces', isNotWhere: 'Not in domestic deliveries', isNotWhen: 'Not in dry-season shipments' },
    containment: ['Re-pack all stock with VCI film and desiccant'], suspect: 12000, rejected: 420,
    causes: [
      { cat: 'Environment', text: 'Container humidity above 85% in monsoon with no VCI packing', root: true, whys: ['Condensation in container', 'Humid air packed with the parts', 'No VCI film or desiccant', 'Packing standard written for domestic trucks'] },
      { cat: 'Method', text: 'Packing standard has no export / monsoon variant', root: true, kind: 'escape', whys: ['Nobody checked rust risk before export', 'Packing spec copied from domestic spec', 'No review when export started'] },
    ],
    pcas: [{ text: 'Export packing: VCI bag + 2 desiccant packs per box, all year', verification: 'Salt-spray free 72 h test' }, { text: 'Packing spec review gate for every new export destination', verification: 'Audit of 3 new routes' }],
    validation: 'Two monsoon shipments arrived rust-free.', horizontal: 'Applied to all export part numbers.', lesson: 'Thai monsoon + sea freight needs VCI packing; never reuse domestic packing for export.', upTo: 'D8',
  },
  {
    summary: 'Missing weld nut on cross member CMB-310', customer: 'Siam EV Co.', part: 'CMB-310', qty: 6, severity: 'A', openedDaysAgo: 96,
    emergency: 'Line stopped at customer for 40 min; we sent a team to sort 1,200 pcs on site.',
    d2: { statement: 'Cross member CMB-310 delivered without the M10 weld nut at position 3; seat belt anchor cannot be fitted', what: 'Weld nut missing at position 3', where: 'Projection welding station W-07', when: 'Night shift, 12 Aug', howMany: '6 pcs', isNotWhat: 'Positions 1, 2, 4 OK', isNotWhere: 'Not W-05', isNotWhen: 'Not day shift' },
    containment: ['Sort all stock with nut-presence check'], suspect: 1200, rejected: 6,
    causes: [
      { cat: 'Method', text: 'Manual nut loading with no presence check (no poka-yoke)', root: true, whys: ['Part welded without nut', 'Operator skipped position 3 when the feeder jammed', 'Nothing stops the weld cycle without a nut', 'Station designed before nut sensors were standard'] },
      { cat: 'Measurement', text: 'Final check is visual only', root: true, kind: 'escape', whys: ['Missing nut not seen', 'Visual check of 4 nuts in 6 s', 'No sensor at final check'] },
      { cat: 'Man', text: 'Operator fatigue on night shift', status: 'verified' },
    ],
    pcas: [{ text: 'Nut-presence sensor interlocked with weld cycle at W-07', verification: '50 trials with missing nut: 50 stops' }, { text: 'Camera check of all 4 nuts at final inspection', verification: 'Detection 100% on 30 seeded defects' }],
    validation: '0 missing nuts in 25,000 pcs.', horizontal: 'Sensors added to W-05 and W-09.', lesson: 'Any manually loaded fastener needs a presence interlock before the weld cycle.', upTo: 'D8', offsets: [0.05, 0.1, 0.3, 1.4, 6, 8, 18, 22, 25],
  },
  {
    summary: 'Paint peeling on clip CLP-0042', customer: 'Andaman Trucks', part: 'CLP-0042', qty: 900, severity: 'C', openedDaysAgo: 75,
    emergency: 'Customer agreed to use stock after re-inspection; peeling lots replaced.',
    d2: { statement: 'Paint peels off clip CLP-0042 in the cross-hatch test at incoming inspection', what: 'Adhesion failure, cross-hatch 3B', where: 'Paint line 1', when: 'Lots 2609-04 to 2609-09', howMany: '900 pcs', isNotWhat: 'Colour and thickness OK', isNotWhere: 'Not paint line 2', isNotWhen: '' },
    containment: ['Cross-hatch test every lot before shipping'], suspect: 15000, rejected: 900,
    causes: [
      { cat: 'Material', text: 'Phosphate bath concentration below range', root: true, whys: ['Poor adhesion', 'Weak phosphate coating', 'Bath concentration 60% of target', 'Titration skipped for 6 days'] },
      { cat: 'Method', text: 'Adhesion tested weekly, not per lot', root: true, kind: 'escape', whys: ['Bad lots shipped', 'Test frequency weekly', 'Frequency set when line was low volume'] },
    ],
    pcas: [{ text: 'Auto-dosing pump with concentration alarm on phosphate bath', verification: '30 days in range' }, { text: 'Cross-hatch test on first piece of every lot', verification: 'Control plan updated' }],
    validation: '30 consecutive lots at 5B.', horizontal: 'Paint line 2 bath checked: OK.', lesson: 'Chemical baths need automatic dosing; manual titration gets skipped.', upTo: 'D8',
  },
  {
    summary: 'Hole pitch out of tolerance — bracket BRK-2209', customer: 'Northstar Motors', part: 'BRK-2209', qty: 58, severity: 'B', openedDaysAgo: 61,
    emergency: 'Stock sorted with a check fixture; good parts released in 9 h.',
    d2: { statement: 'Hole pitch 0.4 mm over tolerance on bracket BRK-2209 prevents assembly', what: 'Pitch between holes A and B +0.4 mm', where: 'Progressive die D-2209 on press line 3', when: 'After die repair on 2 Oct', howMany: '58 pcs', isNotWhat: 'Hole diameters OK', isNotWhere: '', isNotWhen: 'Not before die repair' },
    containment: ['Check fixture at press, 100% until fix'], suspect: 3000, rejected: 58,
    causes: [
      { cat: 'Machine', text: 'Pilot pin worn, strip not located', root: true, whys: ['Holes in wrong position', 'Strip shifted between stations', 'Pilot pin worn 0.15 mm', 'Pilot pins not in the PM plan'] },
      { cat: 'Measurement', text: 'First-off check did not measure pitch', root: true, kind: 'escape', whys: ['Out-of-spec parts released', 'First-off check covers diameters only', 'Check sheet not updated after part revision'] },
    ],
    pcas: [{ text: 'Pilot pins added to stroke-based PM with the punches', verification: 'Pitch Cpk 1.9' }, { text: 'Pitch added to first-off check sheet', verification: 'Audit of 10 first-offs' }],
    validation: 'Pitch Cpk 1.9 on 3 lots.', horizontal: 'Pilot pins added to PM on all progressive dies.', lesson: 'Wear parts in a die (punches AND pilots) belong in the stroke-based PM plan.', upTo: 'D8',
  },
  {
    summary: 'Burr on flange edge — heat shield HSD-880', customer: 'Siam EV Co.', part: 'HSD-880', qty: 120, severity: 'C', openedDaysAgo: 44,
    emergency: 'Deburred at customer site by our team.',
    d2: { statement: 'Sharp burr on the trimmed flange of heat shield HSD-880 cut a customer operator glove', what: 'Burr on trimmed flange edge', where: 'Trim die T-880', when: 'After trim die regrind', howMany: '120 pcs', isNotWhat: 'Not on pierced holes', isNotWhere: '', isNotWhen: 'Not before regrind' },
    containment: ['Manual deburr + edge check with glove test'], suspect: 2000, rejected: 120,
    causes: [
      { cat: 'Machine', text: 'Trim clearance too large after regrind (18% of thickness)', root: true, whys: ['Burr on trim edge', 'Cutting clearance 18%', 'Shim not refitted after regrind', 'Regrind work instruction had no clearance check'] },
      { cat: 'Method', text: 'No edge check after die maintenance', root: true, kind: 'escape', whys: ['Burr not caught', 'First-off after maintenance checks dimensions only'] },
    ],
    pcas: [{ text: 'Clearance check with feeler gauge in regrind instruction', verification: 'Clearance 8–10% on 3 regrinds' }, { text: 'Glove test on first-off after any die maintenance', verification: 'Added to control plan' }],
    validation: 'No burrs in 6,000 pcs.', horizontal: 'All trim dies.', lesson: 'After any die regrind, measure cutting clearance before production.', upTo: 'D8',
  },
  {
    summary: 'Wrong torque on M8 bolts — seat rail SRA-450', customer: 'Andaman Trucks', part: 'SRA-450', qty: 300, severity: 'A', openedDaysAgo: 33,
    emergency: 'All shipped rails re-torqued at customer warehouse.',
    d2: { statement: 'M8 bolts on seat rail SRA-450 found at 18 Nm instead of 25 Nm', what: 'Under-torque 18 Nm', where: 'Assembly cell A-2', when: '3 days in October', howMany: '300 pcs', isNotWhat: 'Bolts and threads OK', isNotWhere: 'Not cell A-1', isNotWhen: '' },
    containment: ['Re-torque and mark all stock'], suspect: 2100, rejected: 300,
    causes: [
      { cat: 'Measurement', text: 'Torque wrench out of calibration', root: true, whys: ['Bolts under-torqued', 'Wrench delivered 18 Nm at 25 Nm setting', 'Calibration overdue by 2 months', 'Calibration list missed tools moved between cells'] },
      { cat: 'Method', text: 'No torque audit after assembly', root: true, kind: 'escape', whys: ['Under-torque not detected', 'No audit step in the cell'] },
    ],
    pcas: [{ text: 'DC nutrunner with torque/angle monitoring and OK/NG output', verification: '0 NG passed in 500 cycles' }, { text: 'Tool calibration list by asset tag, not by cell', verification: 'Audit: 100% tools listed' }],
    validation: 'Torque Cpk 2.3.', horizontal: 'All manual torque stations.', lesson: 'Calibrate tools by asset tag; tools move between cells.', upTo: 'D8', offsets: [0.05, 0.1, 0.3, 0.9, 5, 8, 14, 18, 21],
  },
];

const OPEN = [
  {
    summary: 'Crack at bend radius — reinforcement RFM-120', customer: 'Siam EV Co.', part: 'RFM-120', qty: 14, severity: 'A', openedDaysAgo: 12,
    emergency: 'Customer stock quarantined; 100% dye-penetrant check on bend area.',
    d2: { statement: 'Hairline crack on the 90° bend of reinforcement RFM-120 found at customer body shop', what: 'Crack on outer fibre of bend', where: 'Press line 1, bending station 3', when: 'Coil lot 26-118', howMany: '14 pcs', isNotWhat: '', isNotWhere: 'Not on the other bends', isNotWhen: 'Not other coil lots' },
    containment: ['Dye-penetrant check 100%', 'Block coil lot 26-118'], suspect: 2600, rejected: 14,
    openCauses: [{ cat: 'Material', text: 'Coil lot elongation below spec' }, { cat: 'Machine', text: 'Bend radius tool worn' }, { cat: 'Method', text: 'Grain direction not specified on drawing' }],
    causes: [{ cat: 'Material', text: 'x', root: true }], pcas: [{ text: 'x' }], validation: '', horizontal: '', lesson: '', upTo: 'D3',
  },
  {
    summary: 'Mixed left/right brackets in one box — BRK-2210', customer: 'Northstar Motors', part: 'BRK-2210', qty: 3, severity: 'B', openedDaysAgo: 8,
    emergency: 'Customer stock sorted by our resident engineer.',
    d2: { statement: 'Left-hand BRK-2210L parts found in boxes labelled right-hand BRK-2210R', what: 'LH parts in RH box', where: 'Packing area, line 3', when: 'Shift change, 22 Nov', howMany: '3 pcs', isNotWhat: '', isNotWhere: 'Not other part families', isNotWhen: '' },
    containment: ['Sort all LH/RH stock with check fixture'], suspect: 4000, rejected: 3,
    causes: [
      { cat: 'Method', text: 'LH and RH packed at the same table at shift change', root: true, whys: ['Parts mixed', 'Both boxes open on one table', 'Shift change overlap', 'No rule for one part number per table'] },
      { cat: 'Measurement', text: 'No LH/RH distinguishing check at packing', root: true, kind: 'escape', whys: ['Mix not detected', 'Parts look alike', 'No feature check'] },
    ],
    pcas: [{ text: 'One part number per packing table, colour-coded bins', verification: 'Audit 2 weeks' }, { text: 'Hole-position check fixture at packing', verification: 'Detects 10/10 seeded' }],
    validation: '', horizontal: '', lesson: '', upTo: 'D5', offsets: [0.05, 0.1, 0.3, 0.7, 4, 6.5],
  },
  {
    summary: 'Short shot on connector housing PCN-77', customer: 'Siam EV Co.', part: 'PCN-77', qty: 22, severity: 'B', openedDaysAgo: 0.75,
    emergency: 'Customer stock on hold; sorting team on the way.',
    d2: { statement: '', what: '', where: '', when: '', howMany: '' },
    containment: ['Sort customer stock'], suspect: 0, rejected: 0,
    causes: [{ cat: 'Machine', text: 'x', root: true }], pcas: [{ text: 'x' }], validation: '', horizontal: '', lesson: '', upTo: 'D1', offsets: [0.1, 0.3],
  },
];

/* --------------------------------- run ---------------------------------- */

const me = await api('/rest/api/3/myself');
let project = await api('/rest/api/3/project/QE').catch(() => null);
if (!project) {
  project = await api('/rest/api/3/project', {
    method: 'POST',
    body: { key: 'QE', name: 'Quality Engineering', projectTypeKey: 'software', projectTemplateKey: 'com.pyxis.greenhopper.jira:gh-simplified-kanban-classic', leadAccountId: me.accountId, description: 'Customer complaints and 8D problem solving — Chao Phraya Stamping (demo data, fictional).' },
  });
  console.log('created project QE');
}
const meta = await api('/rest/api/3/issue/createmeta/QE/issuetypes');
const taskType = (meta.issueTypes || meta.values).find((t) => !t.subtask && /task/i.test(t.name));

async function createIssue(summary, description) {
  const r = await api('/rest/api/3/issue', { method: 'POST', body: { fields: { project: { key: 'QE' }, issuetype: { id: taskType.id }, summary, labels: ['customer-complaint'], description: adf(description) } } });
  return r.key;
}

async function toDone(key) {
  const { transitions } = await api(`/rest/api/3/issue/${key}/transitions`);
  const t = transitions.find((x) => x.to?.statusCategory?.key === 'done');
  if (t) await api(`/rest/api/3/issue/${key}/transitions`, { method: 'POST', body: { transition: { id: t.id } } });
}

async function toInProgress(key) {
  const { transitions } = await api(`/rest/api/3/issue/${key}/transitions`);
  const t = transitions.find((x) => x.to?.statusCategory?.key === 'indeterminate');
  if (t) await api(`/rest/api/3/issue/${key}/transitions`, { method: 'POST', body: { transition: { id: t.id } } });
}

const existing = await api('/rest/api/3/search/jql', { method: 'POST', body: { jql: 'project = QE', fields: ['summary'], maxResults: 100 } });
const have = new Set(existing.issues.map((i) => i.fields.summary));

for (const spec of [...CLOSED, ...OPEN]) {
  if (have.has(spec.summary)) { console.log('skip', spec.summary); continue; }
  const key = await createIssue(spec.summary, `Customer complaint from ${spec.customer}. Part ${spec.part}.`);
  await api(`/rest/api/3/issue/${key}/properties/${PROPERTY_KEY}`, { method: 'PUT', body: withIndex(make(spec)) });
  if (spec.upTo === 'D8') await toDone(key); else await toInProgress(key);
  console.log(key, spec.summary);
}

const DEMO = 'Customer complaint: burrs on mounting hole — bracket BRK-2207';
if (!have.has(DEMO)) {
  const key = await createIssue(DEMO, 'Northstar Motors rejected 212 brackets BRK-2207 at their assembly line this morning: burrs on the Ø8.5 mounting hole stop the bolt from seating. Lot 2611-B. Photos attached by the customer SQE. 8D requested: containment within 24 hours.');
  console.log('demo issue', key);
}

// Confluence space for the 8D reports.
const spaces = await api('/wiki/api/v2/spaces?keys=QUAL');
if (!spaces.results.length) {
  await api('/wiki/rest/api/space', { method: 'POST', body: { key: 'QUAL', name: 'Quality Reports', description: { plain: { value: '8D reports published by Andon 8D', representation: 'plain' } } } });
  console.log('created Confluence space QUAL');
}
console.log('done');
