/**
 * Andon 8D — the pure 8D model shared by the Forge backend and the Custom UI.
 *
 * Nothing in this file talks to Jira or Confluence. It only knows the 8D
 * method: the nine stages (D0–D8), what each stage needs before it can be
 * closed (the "gates"), the customer clocks (containment in 24 hours, etc.),
 * how to compare a new problem with past ones (lessons-learned recall), and
 * how to render a finished 8D as a Confluence page.
 *
 * Keeping it pure makes it easy to unit-test (see test/eightd.test.js) and
 * guarantees the panel, the board and the Rovo actions all apply the same rules.
 */

export const PROPERTY_KEY = 'andon8d';

export const STAGES = [
  { id: 'D0', name: 'Prepare & emergency response', short: 'Prepare' },
  { id: 'D1', name: 'Build the team', short: 'Team' },
  { id: 'D2', name: 'Describe the problem', short: 'Problem' },
  { id: 'D3', name: 'Contain the problem', short: 'Contain' },
  { id: 'D4', name: 'Find the root causes', short: 'Root cause' },
  { id: 'D5', name: 'Choose permanent corrective actions', short: 'Corrective' },
  { id: 'D6', name: 'Implement & validate', short: 'Implement' },
  { id: 'D7', name: 'Prevent recurrence', short: 'Prevent' },
  { id: 'D8', name: 'Close & recognize the team', short: 'Close' },
];

/** The six "M" bones of an Ishikawa (fishbone) diagram. */
export const CATEGORIES = ['Man', 'Machine', 'Method', 'Material', 'Measurement', 'Environment'];

/**
 * Default customer clocks, in days from the moment the 8D was opened.
 * Automotive customers commonly ask for containment within 24 hours,
 * root cause and corrective actions within about 10 days, and closure within 30.
 * Teams can override them on the board's settings.
 */
export const DEFAULT_TARGETS = { D3: 1, D5: 10, D8: 30 };

const DAY_MS = 24 * 60 * 60 * 1000;

export const stageIndex = (id) => STAGES.findIndex((s) => s.id === id);

/** A short random id for list items (causes, actions…). */
export const newId = () => Math.random().toString(36).slice(2, 9);

/** A brand-new, empty 8D record. `nowIso` is passed in so tests are deterministic. */
export function emptyState(nowIso) {
  return {
    v: 1,
    stage: 'D0',
    openedAt: nowIso,
    closedAt: null,
    customer: '',
    partNumber: '',
    severity: 'B',
    defectQty: '',
    d0: { emergency: '' },
    d1: { champion: '', members: [] },
    d2: {
      statement: '',
      what: '', where: '', when: '', howMany: '',
      isNotWhat: '', isNotWhere: '', isNotWhen: '', isNotHowMany: '',
    },
    d3: { actions: [], suspect: '', checked: '', rejected: '', verified: false },
    d4: { causes: [], whys: {} },
    d5: { pcas: [] },
    d6: { actions: [], validation: '' },
    d7: { pfmea: false, controlPlan: false, workInstruction: false, training: false, horizontal: '', lesson: '' },
    d8: { recognition: '' },
    // `done` holds the ISO time each stage was completed, e.g. { D0: '…', D1: '…' }.
    done: {},
  };
}

const filled = (s) => typeof s === 'string' ? s.trim().length > 0 : s !== null && s !== undefined && s !== '';
const isNum = (s) => filled(s) && !Number.isNaN(Number(s));

/** Root causes are verified causes marked `root`; occurrence and escape are tracked separately. */
export function rootCauses(state) {
  return (state.d4?.causes || []).filter((c) => c.root && c.status === 'verified');
}

/**
 * What is still missing before `stageId` can be completed.
 * Returns a list of human-readable strings; an empty list means the gate is open.
 */
export function gateIssues(state, stageId) {
  const m = [];
  switch (stageId) {
    case 'D0':
      if (!filled(state.customer)) m.push('Customer');
      if (!filled(state.partNumber)) m.push('Part number');
      if (!isNum(state.defectQty)) m.push('Defect quantity reported');
      if (!filled(state.d0.emergency)) m.push('Emergency response taken');
      break;
    case 'D1': {
      if (!filled(state.d1.champion)) m.push('Champion (problem owner)');
      const members = state.d1.members.filter((x) => filled(x.name));
      if (members.length < 3) m.push('At least 3 team members');
      const roles = new Set(members.map((x) => (x.role || '').trim().toLowerCase()).filter(Boolean));
      if (roles.size < 2) m.push('A cross-functional team (2+ different roles)');
      break;
    }
    case 'D2': {
      const d = state.d2;
      if (!filled(d.statement)) m.push('Problem statement');
      for (const [k, label] of [['what', 'What'], ['where', 'Where'], ['when', 'When'], ['howMany', 'How many']]) {
        if (!filled(d[k])) m.push(`Is: ${label}`);
      }
      const isNot = ['isNotWhat', 'isNotWhere', 'isNotWhen', 'isNotHowMany'].filter((k) => filled(d[k])).length;
      if (isNot < 2) m.push('At least 2 "is not" facts (they narrow the search)');
      break;
    }
    case 'D3': {
      const d = state.d3;
      if (d.actions.length === 0) m.push('At least 1 containment action');
      if (d.actions.some((a) => !a.done)) m.push('All containment actions done');
      if (!isNum(d.suspect)) m.push('Suspect quantity');
      if (!isNum(d.checked)) m.push('Quantity checked');
      if (!isNum(d.rejected)) m.push('Quantity rejected');
      if (!d.verified) m.push('Containment verified effective');
      break;
    }
    case 'D4': {
      const roots = rootCauses(state);
      if (!roots.some((c) => c.kind !== 'escape')) m.push('A verified root cause for why it occurred');
      if (!roots.some((c) => c.kind === 'escape')) m.push('A verified root cause for why it escaped detection');
      for (const c of roots) {
        const chain = (state.d4.whys[c.id] || []).filter(filled);
        if (chain.length < 3) m.push(`5-Why chain (3+ steps) for "${c.text}"`);
      }
      break;
    }
    case 'D5': {
      const roots = rootCauses(state);
      for (const c of roots) {
        if (!state.d5.pcas.some((p) => p.rootId === c.id && filled(p.text))) m.push(`A corrective action for "${c.text}"`);
      }
      if (state.d5.pcas.some((p) => filled(p.text) && !filled(p.verification))) m.push('How each corrective action will be verified');
      break;
    }
    case 'D6': {
      const d = state.d6;
      for (const p of state.d5.pcas.filter((x) => filled(x.text))) {
        const acts = d.actions.filter((a) => a.pcaId === p.id);
        if (acts.length === 0) m.push(`An implementation task for "${p.text}"`);
      }
      if (d.actions.some((a) => !a.done)) m.push('All implementation tasks done');
      if (!filled(d.validation)) m.push('Validation evidence (data showing the fix works)');
      break;
    }
    case 'D7': {
      const d = state.d7;
      if (!d.pfmea && !d.controlPlan) m.push('PFMEA or control plan updated');
      if (!filled(d.lesson)) m.push('Lesson learned (one sentence the next team will read)');
      break;
    }
    case 'D8':
      if (!filled(state.d8.recognition)) m.push('Team recognition note');
      break;
    default:
      m.push('Unknown stage');
  }
  return m;
}

/**
 * Complete the current stage and move to the next one.
 * Returns a new state object, or throws if the gate is not open.
 */
export function advance(state, nowIso) {
  const missing = gateIssues(state, state.stage);
  if (missing.length) {
    const err = new Error(`${state.stage} is not complete: ${missing.join('; ')}`);
    err.missing = missing;
    throw err;
  }
  const i = stageIndex(state.stage);
  const next = { ...state, done: { ...state.done, [state.stage]: nowIso } };
  if (i === STAGES.length - 1) {
    next.closedAt = nowIso;
  } else {
    next.stage = STAGES[i + 1].id;
  }
  return next;
}

/** Re-open a closed or later stage (e.g. a fix failed validation). Clears completion of that stage and after. */
export function reopenAt(state, stageId) {
  const i = stageIndex(stageId);
  const done = {};
  for (const [k, v] of Object.entries(state.done || {})) if (stageIndex(k) < i) done[k] = v;
  return { ...state, stage: stageId, closedAt: null, done };
}

/**
 * The customer clocks. For each target stage: when it is due, when it was met,
 * and a status: 'met' | 'late' (met after the deadline) | 'open' | 'overdue'.
 */
export function clocks(state, nowIso, targets = DEFAULT_TARGETS) {
  const opened = Date.parse(state.openedAt);
  const now = Date.parse(nowIso);
  return Object.entries(targets).map(([stage, days]) => {
    const due = opened + days * DAY_MS;
    const doneAt = state.done?.[stage] ? Date.parse(state.done[stage]) : null;
    let status;
    if (doneAt !== null) status = doneAt <= due ? 'met' : 'late';
    else status = now <= due ? 'open' : 'overdue';
    const ref = doneAt ?? now;
    return {
      stage,
      days,
      dueAt: new Date(due).toISOString(),
      doneAt: doneAt !== null ? new Date(doneAt).toISOString() : null,
      status,
      // positive = time left (or margin), negative = late by
      hours: Math.round((due - ref) / 36e5),
    };
  });
}

/* ---------------------------------------------------------------------------
 * Lessons-learned recall: TF-IDF cosine similarity over past 8Ds.
 * ------------------------------------------------------------------------- */

const STOP = new Set(('a an and are as at be by for from has have in is it its of on or that the this to was were with ' +
  'not no after before during per pcs pc parts part found customer line').split(' '));

export function tokens(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9฀-๿\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) => (t.length > 4 && t.endsWith('s') ? t.slice(0, -1) : t));
}

/** The text of an 8D that describes the failure (what we compare on). */
export function problemText(state, summary = '') {
  const d2 = state.d2 || {};
  return [summary, d2.statement, d2.what, d2.where, state.partNumber].filter(Boolean).join(' ');
}

/**
 * Rank past 8Ds by similarity to `query`.
 * `corpus` items: { key, summary, state }. Returns the top `limit` with score >= `min`.
 */
export function similar(query, corpus, { limit = 3, min = 0.12 } = {}) {
  const docs = corpus.map((c) => ({ ...c, toks: tokens(problemText(c.state, c.summary)) }));
  const qToks = tokens(query.text);
  if (!qToks.length || !docs.length) return [];
  const df = new Map();
  for (const d of docs) for (const t of new Set(d.toks)) df.set(t, (df.get(t) || 0) + 1);
  const N = docs.length + 1;
  const idf = (t) => Math.log((N + 1) / ((df.get(t) || 0) + 1)) + 1;
  const vec = (toks) => {
    const tf = new Map();
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
    const v = new Map();
    for (const [t, n] of tf) v.set(t, (1 + Math.log(n)) * idf(t));
    return v;
  };
  const norm = (v) => Math.sqrt([...v.values()].reduce((s, x) => s + x * x, 0)) || 1;
  const q = vec(qToks);
  const qn = norm(q);
  return docs
    .filter((d) => d.key !== query.key)
    .map((d) => {
      const v = vec(d.toks);
      let dot = 0;
      for (const [t, w] of q) if (v.has(t)) dot += w * v.get(t);
      const textScore = dot / (qn * norm(v));
      let score = textScore;
      const samePart = query.partNumber && d.state.partNumber && query.partNumber.trim().toUpperCase() === d.state.partNumber.trim().toUpperCase();
      if (samePart) score += 0.25;
      const shared = [...q.keys()].filter((t) => v.has(t));
      return { key: d.key, summary: d.summary, score: Math.min(1, score), textScore, samePart, shared, state: d.state };
    })
    .filter((r) => r.score >= min)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** What a past 8D teaches: its root causes and the fixes that worked. */
export function lessonsOf(state) {
  const roots = rootCauses(state);
  return {
    rootCauses: roots.map((c) => ({ category: c.cat, text: c.text, kind: c.kind === 'escape' ? 'escape' : 'occurrence' })),
    actions: (state.d5?.pcas || []).filter((p) => p.text).map((p) => p.text),
    lesson: state.d7?.lesson || '',
    closedAt: state.closedAt,
  };
}

/** Root-cause categories across many 8Ds, most frequent first (a Pareto). */
export function pareto(states) {
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
  for (const s of states) for (const c of rootCauses(s)) counts[c.cat] = (counts[c.cat] || 0) + 1;
  return Object.entries(counts)
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);
}

/** Progress as a fraction 0..1 (completed stages / 9). */
export function progress(state) {
  if (state.closedAt) return 1;
  return stageIndex(state.stage) / STAGES.length;
}

/** A compact, plain summary used by the board and by the Rovo actions. */
export function summarize(state, { key, summary }, nowIso, targets = DEFAULT_TARGETS) {
  const st = STAGES[stageIndex(state.stage)];
  const cl = clocks(state, nowIso, targets);
  return {
    key,
    summary,
    customer: state.customer,
    partNumber: state.partNumber,
    severity: state.severity,
    stage: state.closedAt ? 'Closed' : `${st.id} ${st.name}`,
    openedAt: state.openedAt,
    closedAt: state.closedAt,
    missingForCurrentStage: state.closedAt ? [] : gateIssues(state, state.stage),
    clocks: cl,
    overdue: cl.filter((c) => c.status === 'overdue').map((c) => c.stage),
    ...lessonsOf(state),
  };
}

/* ---------------------------------------------------------------------------
 * Confluence report (storage format XHTML).
 * ------------------------------------------------------------------------- */

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const row = (cells, th = false) => `<tr>${cells.map((c) => (th ? `<th><p>${esc(c)}</p></th>` : `<td><p>${esc(c)}</p></td>`)).join('')}</tr>`;
const table = (head, rows) => `<table><tbody>${row(head, true)}${rows.map((r) => row(r)).join('')}</tbody></table>`;
const status = (title, colour) => `<ac:structured-macro ac:name="status"><ac:parameter ac:name="title">${esc(title)}</ac:parameter><ac:parameter ac:name="colour">${colour}</ac:parameter></ac:structured-macro>`;

/** Render a whole 8D as a Confluence page body. */
export function reportStorage(state, { key, summary, url }, nowIso, targets = DEFAULT_TARGETS) {
  const d2 = state.d2;
  const roots = rootCauses(state);
  const cl = clocks(state, nowIso, targets);
  const colour = { met: 'Green', late: 'Yellow', open: 'Blue', overdue: 'Red' };
  const parts = [];
  parts.push(`<p>${status(state.closedAt ? 'CLOSED' : `IN PROGRESS · ${state.stage}`, state.closedAt ? 'Green' : 'Blue')} Jira: <a href="${esc(url)}">${esc(key)}</a> · Customer: <strong>${esc(state.customer)}</strong> · Part: <strong>${esc(state.partNumber)}</strong> · Severity ${esc(state.severity)}</p>`);
  parts.push(`<h2>Customer clocks</h2>${table(['Gate', 'Target', 'Due (UTC)', 'Completed (UTC)', 'Status'], cl.map((c) => [c.stage, `${c.days} day(s)`, c.dueAt.slice(0, 16).replace('T', ' '), c.doneAt ? c.doneAt.slice(0, 16).replace('T', ' ') : '—', c.status]))}`);
  parts.push(`<p>${cl.map((c) => status(`${c.stage} ${c.status}`, colour[c.status])).join(' ')}</p>`);
  parts.push(`<h2>D0 Emergency response</h2><p>${esc(state.d0.emergency)}</p><p>Defects reported: ${esc(state.defectQty)}</p>`);
  parts.push(`<h2>D1 Team</h2><p>Champion: ${esc(state.d1.champion)}</p>${table(['Name', 'Role'], state.d1.members.map((x) => [x.name, x.role]))}`);
  parts.push(`<h2>D2 Problem description</h2><p><strong>${esc(d2.statement)}</strong></p>${table(['', 'Is', 'Is not'], [
    ['What', d2.what, d2.isNotWhat], ['Where', d2.where, d2.isNotWhere], ['When', d2.when, d2.isNotWhen], ['How many', d2.howMany, d2.isNotHowMany]])}`);
  parts.push(`<h2>D3 Containment</h2>${table(['Action', 'Jira', 'Done'], state.d3.actions.map((a) => [a.text, a.issueKey || '', a.done ? 'Yes' : 'No']))}<p>Suspect ${esc(state.d3.suspect)} · checked ${esc(state.d3.checked)} · rejected ${esc(state.d3.rejected)} · verified: ${state.d3.verified ? 'yes' : 'no'}</p>`);
  const fish = CATEGORIES.map((cat) => [cat, (state.d4.causes || []).filter((c) => c.cat === cat).map((c) => `${c.text} (${c.root ? 'ROOT, ' : ''}${c.status})`).join('; ') || '—']);
  parts.push(`<h2>D4 Root cause analysis</h2><h3>Fishbone (6M)</h3>${table(['Category', 'Causes considered'], fish)}`);
  for (const c of roots) {
    const chain = (state.d4.whys[c.id] || []).filter(Boolean);
    parts.push(`<h3>${c.kind === 'escape' ? 'Escape' : 'Occurrence'} root cause: ${esc(c.text)} <em>(${esc(c.cat)})</em></h3><ol>${chain.map((w) => `<li>Why? ${esc(w)}</li>`).join('')}</ol>`);
  }
  parts.push(`<h2>D5 Permanent corrective actions</h2>${table(['Root cause', 'Corrective action', 'Verification'], state.d5.pcas.map((p) => [roots.find((r) => r.id === p.rootId)?.text || '', p.text, p.verification]))}`);
  parts.push(`<h2>D6 Implementation &amp; validation</h2>${table(['Task', 'Jira', 'Done'], state.d6.actions.map((a) => [a.text, a.issueKey || '', a.done ? 'Yes' : 'No']))}<p>${esc(state.d6.validation)}</p>`);
  const d7 = state.d7;
  parts.push(`<h2>D7 Prevent recurrence</h2><ul><li>PFMEA updated: ${d7.pfmea ? 'yes' : 'no'}</li><li>Control plan updated: ${d7.controlPlan ? 'yes' : 'no'}</li><li>Work instruction updated: ${d7.workInstruction ? 'yes' : 'no'}</li><li>Operators trained: ${d7.training ? 'yes' : 'no'}</li><li>Other products/lines checked: ${esc(d7.horizontal)}</li></ul><p><strong>Lesson learned:</strong> ${esc(d7.lesson)}</p>`);
  parts.push(`<h2>D8 Closure</h2><p>${esc(state.d8.recognition)}</p><p><em>Generated by Andon 8D from ${esc(key)} on ${esc(nowIso.slice(0, 10))}.</em></p>`);
  return parts.join('\n');
}
