/**
 * Andon 8D — Forge backend.
 *
 * Resolvers called by the Custom UI (issue panel + 8D board) and the
 * functions behind the Rovo agent's actions. All product calls run
 * `asUser()`, so Jira and Confluence enforce the caller's own permissions.
 *
 * Where the data lives: each 8D is a Jira issue property called `andon8d`
 * on the problem's issue. The `jira:entityProperty` module in the manifest
 * indexes a few of its fields so we can find every 8D with one JQL query.
 */
import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import {
  PROPERTY_KEY, STAGES, DEFAULT_TARGETS, emptyState, advance, reopenAt, gateIssues,
  similar, summarize, pareto, reportStorage, problemText, lessonsOf, stageIndex,
} from './lib/eightd.js';

const resolver = new Resolver();
const nowIso = () => new Date().toISOString();

/* ----------------------------- Jira helpers ----------------------------- */

async function jira(path, options = {}) {
  const res = await api.asUser().requestJira(path, {
    ...options,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  if (res.status === 204) return null;
  const text = await res.text();
  if (!res.ok) throw new Error(`Jira ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

async function readState(issueKey) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEY}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Jira ${res.status} reading 8D`);
  return (await res.json()).value;
}

/**
 * Indexed copy of a few fields, flattened at the top of the property so the
 * entityProperty module can index them for JQL (aliases andonStage, andonPart…).
 */
function withIndex(state) {
  return {
    ...state,
    idx: {
      stage: state.closedAt ? 'CLOSED' : state.stage,
      part: (state.partNumber || '').trim().toUpperCase(),
      customer: state.customer || '',
      open: state.closedAt ? 'no' : 'yes',
      opened: (state.openedAt || '').slice(0, 10),
    },
  };
}

async function writeState(issueKey, state) {
  await jira(route`/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEY}`, {
    method: 'PUT',
    body: JSON.stringify(withIndex(state)),
  });
  return state;
}

async function getIssue(issueKey) {
  return jira(route`/rest/api/3/issue/${issueKey}?fields=summary,project,status`);
}

/** Every issue that carries an 8D, with its property, in one JQL search (paged). */
async function allEightDs(max = 500) {
  const out = [];
  let nextPageToken;
  do {
    const body = {
      jql: 'andonStage IS NOT EMPTY ORDER BY created DESC',
      fields: ['summary', 'status', 'project', 'created'],
      properties: [PROPERTY_KEY],
      maxResults: 100,
      ...(nextPageToken ? { nextPageToken } : {}),
    };
    const page = await jira(route`/rest/api/3/search/jql`, { method: 'POST', body: JSON.stringify(body) });
    for (const i of page.issues || []) {
      const state = i.properties?.[PROPERTY_KEY];
      if (state) out.push({ key: i.key, summary: i.fields.summary, status: i.fields.status?.name, project: i.fields.project?.key, state });
    }
    nextPageToken = page.nextPageToken;
  } while (nextPageToken && out.length < max);
  return out;
}

/** Customer clock targets (days). One place to change them for the whole site. */
async function settings() {
  return { targets: DEFAULT_TARGETS };
}

/** Jira status category of linked action issues → mark actions done/undone. */
async function syncActionStatus(state) {
  const keys = [...state.d3.actions, ...state.d6.actions].map((a) => a.issueKey).filter(Boolean);
  if (!keys.length) return { state, changed: false };
  const page = await jira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    body: JSON.stringify({ jql: `key in (${keys.join(',')})`, fields: ['status'], maxResults: 100 }),
  });
  const done = new Map((page.issues || []).map((i) => [i.key, i.fields.status?.statusCategory?.key === 'done']));
  let changed = false;
  const fix = (a) => {
    if (!a.issueKey || !done.has(a.issueKey)) return a;
    const d = done.get(a.issueKey);
    if (d !== !!a.done) changed = true;
    return { ...a, done: d, jiraStatus: d ? 'Done' : 'Open' };
  };
  return {
    state: { ...state, d3: { ...state.d3, actions: state.d3.actions.map(fix) }, d6: { ...state.d6, actions: state.d6.actions.map(fix) } },
    changed,
  };
}

/* ------------------------------ Resolvers ------------------------------- */

resolver.define('getState', async ({ context }) => {
  const key = context.extension.issue.key;
  let state = await readState(key);
  if (state) {
    const synced = await syncActionStatus(state);
    if (synced.changed) await writeState(key, synced.state);
    state = synced.state;
  }
  const issue = await getIssue(key);
  return { state, issue: { key, summary: issue.fields.summary, project: issue.fields.project.key }, now: nowIso(), ...(await settings()) };
});

resolver.define('start', async ({ context, payload }) => {
  const key = context.extension.issue.key;
  const existing = await readState(key);
  if (existing) return { state: existing };
  const state = emptyState(nowIso());
  Object.assign(state, {
    customer: payload?.customer || '',
    partNumber: payload?.partNumber || '',
  });
  await writeState(key, state);
  return { state };
});

resolver.define('save', async ({ context, payload }) => {
  const key = context.extension.issue.key;
  // The stage and completion times are owned by advance/reopen, never by the editor.
  const current = await readState(key);
  if (!current) throw new Error('No 8D on this issue yet');
  const next = { ...payload.state, stage: current.stage, done: current.done, openedAt: current.openedAt, closedAt: current.closedAt };
  await writeState(key, next);
  return { state: next };
});

resolver.define('advance', async ({ context, payload }) => {
  const key = context.extension.issue.key;
  const current = { ...(await readState(key)), ...payload.state };
  const before = await readState(key);
  current.stage = before.stage; current.done = before.done; current.openedAt = before.openedAt; current.closedAt = before.closedAt;
  const missing = gateIssues(current, current.stage);
  if (missing.length) return { state: current, missing };
  const next = advance(current, nowIso());
  await writeState(key, next);
  // Leave a visible trail on the issue itself.
  const label = STAGES[stageIndex(before.stage)];
  await jira(route`/rest/api/3/issue/${key}/comment`, {
    method: 'POST',
    body: JSON.stringify({ body: adfText(`✅ Andon 8D: ${label.id} "${label.name}" completed${next.closedAt ? ' — 8D closed.' : `. Next: ${next.stage}.`}`) }),
  });
  return { state: next, missing: [] };
});

resolver.define('reopen', async ({ context, payload }) => {
  const key = context.extension.issue.key;
  const current = await readState(key);
  const next = reopenAt(current, payload.stage);
  await writeState(key, next);
  return { state: next };
});

/** Create a real Jira task for a containment or implementation action and link it to the 8D issue. */
resolver.define('createTask', async ({ context, payload }) => {
  const key = context.extension.issue.key;
  const projectKey = context.extension.project.key;
  const { text, due, kind } = payload;
  const types = await jira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`);
  const list = types.issueTypes || types.values || [];
  const type = list.find((t) => !t.subtask && /task/i.test(t.name)) || list.find((t) => !t.subtask);
  const fields = {
    project: { key: projectKey },
    issuetype: { id: type.id },
    summary: `[${key} ${kind === 'D3' ? 'Containment' : 'Corrective'}] ${text}`.slice(0, 250),
    labels: ['andon-8d', kind === 'D3' ? 'containment' : 'corrective-action'],
    description: adfText(`Action from 8D ${key} (${kind === 'D3' ? 'D3 containment' : 'D6 implementation'}). Done here = done in the 8D.`),
  };
  if (due) fields.duedate = due;
  let created;
  try {
    created = await jira(route`/rest/api/3/issue`, { method: 'POST', body: JSON.stringify({ fields }) });
  } catch (e) {
    // Some projects hide the due date field on the create screen; retry without it.
    delete fields.duedate;
    created = await jira(route`/rest/api/3/issue`, { method: 'POST', body: JSON.stringify({ fields }) });
  }
  await jira(route`/rest/api/3/issueLink`, {
    method: 'POST',
    body: JSON.stringify({ type: { name: 'Relates' }, inwardIssue: { key: created.key }, outwardIssue: { key } }),
  }).catch(() => null);
  return { issueKey: created.key };
});

/** Lessons-learned recall: past 8Ds that look like this one. */
resolver.define('similar', async ({ context, payload }) => {
  const key = context.extension.issue.key;
  const corpus = (await allEightDs()).filter((x) => x.key !== key);
  const hits = similar({ key, text: payload.text, partNumber: payload.partNumber }, corpus.map((c) => ({ key: c.key, summary: c.summary, state: c.state })));
  return hits.map((h) => ({ key: h.key, summary: h.summary, score: Math.min(99, Math.round(h.textScore * 100)), samePart: h.samePart, shared: h.shared.slice(0, 6), partNumber: h.state.partNumber, customer: h.state.customer, closed: !!h.state.closedAt, ...lessonsOf(h.state) }));
});

/** Everything the 8D board needs. */
resolver.define('board', async () => {
  const items = await allEightDs();
  const now = nowIso();
  const { targets } = await settings();
  const rows = items.map((i) => ({ ...summarize(i.state, i, now, targets), status: i.status, project: i.project, progress: i.state.closedAt ? 9 : stageIndex(i.state.stage) }));
  const closed = items.filter((i) => i.state.closedAt).map((i) => i.state);
  const byPart = {};
  for (const i of items) {
    const p = (i.state.partNumber || '').toUpperCase();
    if (p) byPart[p] = (byPart[p] || 0) + 1;
  }
  return {
    now,
    rows,
    pareto: pareto(closed),
    repeatParts: Object.entries(byPart).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).map(([part, count]) => ({ part, count })),
    stats: {
      open: rows.filter((r) => !r.closedAt).length,
      overdue: rows.filter((r) => r.overdue.length).length,
      closed: closed.length,
      containmentOnTime: pct(items.map((i) => i.state).filter((s) => s.done?.D3), (s) => Date.parse(s.done.D3) - Date.parse(s.openedAt) <= targets.D3 * 864e5),
    },
  };
});

/* --------------------------- Confluence report -------------------------- */

resolver.define('spaces', async () => {
  const res = await api.asUser().requestConfluence(route`/wiki/api/v2/spaces?limit=50&sort=name`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Confluence ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return (data.results || []).filter((s) => s.type !== 'personal').map((s) => ({ id: s.id, key: s.key, name: s.name }));
});

resolver.define('publish', async ({ context, payload }) => {
  const key = context.extension.issue.key;
  const state = await readState(key);
  const issue = await getIssue(key);
  const siteUrl = context.siteUrl || '';
  const body = reportStorage(state, { key, summary: issue.fields.summary, url: `${siteUrl}/browse/${key}` }, nowIso());
  const title = `8D Report — ${key}: ${issue.fields.summary}`.slice(0, 250);
  const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
  let page;
  if (state.reportPageId) {
    // Update the existing report instead of creating duplicates.
    const cur = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${state.reportPageId}`, { headers });
    if (cur.ok) {
      const c = await cur.json();
      const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${state.reportPageId}`, {
        method: 'PUT', headers,
        body: JSON.stringify({ id: state.reportPageId, status: 'current', title, body: { representation: 'storage', value: body }, version: { number: c.version.number + 1, message: 'Updated by Andon 8D' } }),
      });
      if (!res.ok) throw new Error(`Confluence ${res.status}: ${(await res.text()).slice(0, 300)}`);
      page = await res.json();
    }
  }
  if (!page) {
    const create = (t) => api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
      method: 'POST', headers,
      body: JSON.stringify({ spaceId: payload.spaceId, status: 'current', title: t, body: { representation: 'storage', value: body } }),
    });
    let res = await create(title);
    // A page with this title may already exist (e.g. an earlier report of a reopened 8D): keep both.
    if (res.status === 400 || res.status === 409) res = await create(`${title} (${nowIso().slice(0, 16).replace('T', ' ')} UTC)`.slice(0, 255));
    if (!res.ok) throw new Error(`Confluence ${res.status}: ${(await res.text()).slice(0, 300)}`);
    page = await res.json();
  }
  const url = `${siteUrl}/wiki${page._links?.webui || ''}`;
  await writeState(key, { ...state, reportPageId: page.id, reportUrl: url });
  return { url, pageId: page.id };
});

/* ------------------------------ Rovo actions ---------------------------- */

/** Rovo: status of one 8D (uses the issue in context when no key is given). */
export async function rovoGetStatus(payload) {
  const key = (payload.issueKey || payload.context?.jira?.issueKey || '').toUpperCase();
  if (!key) return 'Tell me which Jira issue (e.g. QE-12) holds the 8D.';
  const state = await readState(key);
  if (!state) return `${key} has no 8D yet. Open the issue and press "Start 8D" in the Andon 8D panel.`;
  const issue = await getIssue(key);
  return summarize(state, { key, summary: issue.fields.summary }, nowIso());
}

/** Rovo: open 8Ds with an overdue customer clock. */
export async function rovoListOverdue() {
  const now = nowIso();
  const rows = (await allEightDs()).map((i) => summarize(i.state, i, now)).filter((r) => r.overdue.length);
  if (!rows.length) return 'No 8D is past a customer deadline right now.';
  return rows.map((r) => ({ key: r.key, summary: r.summary, customer: r.customer, part: r.partNumber, stage: r.stage, overdue: r.overdue, missingForCurrentStage: r.missingForCurrentStage }));
}

/** Rovo: past 8Ds similar to a described failure, with their root causes and fixes. */
export async function rovoFindSimilar(payload) {
  const text = payload.problem || '';
  const corpus = await allEightDs();
  const hits = similar({ key: payload.context?.jira?.issueKey, text, partNumber: payload.partNumber || '' }, corpus.map((c) => ({ key: c.key, summary: c.summary, state: c.state })), { limit: 5, min: 0.08 });
  if (!hits.length) return 'No similar past 8D found.';
  return hits.map((h) => ({ key: h.key, summary: h.summary, textSimilarity: `${Math.min(99, Math.round(h.textScore * 100))}%`, samePart: h.samePart, ...lessonsOf(h.state) }));
}

/* -------------------------------- utils --------------------------------- */

function adfText(text) {
  return { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

function pct(list, ok) {
  if (!list.length) return null;
  return Math.round((100 * list.filter(ok).length) / list.length);
}

// Exported for completeness of the manifest wiring.
export { problemText };
export const handler = resolver.getDefinitions();
