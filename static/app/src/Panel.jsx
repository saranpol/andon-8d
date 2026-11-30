import React, { useEffect, useMemo, useRef, useState } from 'react';
import { router } from '@forge/bridge';
import { call } from './api.js';
import { STAGES, CATEGORIES, gateIssues, clocks, stageIndex, newId, rootCauses } from '../../../src/lib/eightd.js';
import Fishbone from './Fishbone.jsx';

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const fmtHours = (h) => {
  const a = Math.abs(h);
  if (a < 48) return `${a}h`;
  return `${Math.round(a / 24)}d`;
};

const localTime = (iso) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const clockLabel = { D3: 'Containment', D5: 'Corrective action', D8: 'Closure' };

function clockText(c) {
  if (c.status === 'met') return `met, ${fmtHours(c.hours)} early`;
  if (c.status === 'late') return `met ${fmtHours(c.hours)} late`;
  if (c.status === 'open') return `${fmtHours(c.hours)} left`;
  return `overdue ${fmtHours(c.hours)}`;
}

/** The worst clock decides the colour of the andon light. */
export function andonColour(state, cl) {
  if (state.closedAt) return 'green';
  if (cl.some((c) => c.status === 'overdue')) return 'red';
  if (cl.some((c) => c.status === 'open' && c.hours < 24)) return 'amber';
  return 'blue';
}

const T = ({ label, value, onChange, rows, placeholder }) => (
  <div className="field">
    <label>{label}</label>
    {rows ? (
      <textarea rows={rows} value={value || ''} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    ) : (
      <input type="text" value={value || ''} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    )}
  </div>
);

/* ------------------------------------------------------------------ */
/* Panel                                                               */
/* ------------------------------------------------------------------ */

export default function Panel({ context }) {
  const [data, setData] = useState(null); // { state, issue, now, targets }
  const [state, setState] = useState(null);
  const [view, setView] = useState(null); // stage being viewed
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const timer = useRef(null);
  const issueKey = context.extension.issue.key;

  useEffect(() => {
    call('getState')
      .then((d) => { setData(d); setState(d.state); setView(d.state ? (d.state.closedAt ? 'D8' : d.state.stage) : null); })
      .catch((e) => setError(e.message));
  }, []);

  /**
   * Edit the 8D locally and auto-save after a short pause while typing.
   * `{ now: true }` saves at once (links to new Jira tasks, checkboxes), so
   * nothing important is lost if the user leaves the issue right away.
   */
  const update = (fn, { now: immediate = false } = {}) => {
    setState((prev) => {
      const next = fn(structuredClone(prev));
      clearTimeout(timer.current);
      setSaving('Saving…');
      const save = () => call('save', { state: next })
        .then(() => setSaving('Saved'))
        .catch((e) => { setSaving(''); setError(e.message); });
      if (immediate) save(); else timer.current = setTimeout(save, 600);
      return next;
    });
  };

  const now = data?.now || new Date().toISOString();
  const cl = useMemo(() => (state ? clocks(state, new Date().toISOString(), data?.targets) : []), [state, data]);

  if (error && !state) return <div className="wrap"><div className="err">{error}</div></div>;
  if (!data) return <div className="spin">Loading 8D…</div>;
  if (!state) return <Start issue={data.issue} onStart={(s) => { setState(s); setView('D0'); }} />;

  const current = state.closedAt ? null : state.stage;
  const missing = current ? gateIssues(state, current) : [];

  const complete = async () => {
    setBusy(true); setError('');
    try {
      clearTimeout(timer.current);
      const res = await call('advance', { state });
      setState(res.state);
      if (!res.missing.length) setView(res.state.closedAt ? 'D8' : res.state.stage);
      setSaving('Saved');
    } catch (e) { setError(e.message); }
    setBusy(false);
  };

  const reopen = async (stage) => {
    setBusy(true);
    try { const res = await call('reopen', { stage }); setState(res.state); setView(stage); } catch (e) { setError(e.message); }
    setBusy(false);
  };

  const colour = andonColour(state, cl);

  return (
    <div className="wrap">
      <div className="head">
        <span className={`andon ${colour}`} title="Andon light: red = a customer deadline is missed" />
        <h2>8D · {state.partNumber || 'part ?'} · {state.customer || 'customer ?'}</h2>
        <span className="lz">{state.closedAt ? 'Closed' : `${state.stage} in progress`}</span>
        <span className="save">{saving}</span>
      </div>

      <div className="clocks">
        {cl.map((c) => (
          <span key={c.stage} className={`clock ${c.status}`} title={`Due ${localTime(c.dueAt)}`}>
            <b>{c.stage} {clockLabel[c.stage]}</b> {clockText(c)}
          </span>
        ))}
      </div>

      <div className="rail">
        {STAGES.map((s, i) => {
          const done = !!state.done?.[s.id];
          const cur = s.id === current;
          return (
            <div key={s.id} className={`step ${done ? 'done' : ''} ${cur ? 'current' : ''} ${view === s.id ? 'view' : ''}`} onClick={() => setView(s.id)} title={s.name}>
              <div className="id">{s.id}</div>
              <div className="nm">{s.short}</div>
            </div>
          );
        })}
      </div>

      {error && <div className="err">{error}</div>}

      {view === current && (
        <div className={`gate ${missing.length ? 'blocked' : 'ready'}`}>
          <div className="grow">
            <div className="title">{missing.length ? `To complete ${current}, still needed:` : `${current} is complete — ready for the next discipline.`}</div>
            {missing.length > 0 && <ul>{missing.map((m) => <li key={m}>{m}</li>)}</ul>}
          </div>
          <button className="btn primary" disabled={missing.length > 0 || busy} onClick={complete}>
            {current === 'D8' ? 'Close 8D' : `Complete ${current} →`}
          </button>
        </div>
      )}
      {state.done?.[view] && view !== current && (
        <div className="row small muted" style={{ marginBottom: 8 }}>
          Completed {localTime(state.done[view])}.
          <button className="btn subtle small" disabled={busy} onClick={() => reopen(view)}>Reopen from {view}</button>
        </div>
      )}

      <Stage id={view} state={state} update={update} issueKey={issueKey} setError={setError} reload={() => call('getState').then((d) => setState(d.state)).catch((e) => setError(e.message))} />

      <Publish state={state} setState={setState} setError={setError} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Start screen                                                        */
/* ------------------------------------------------------------------ */

function Start({ issue, onStart }) {
  const [customer, setCustomer] = useState('');
  const [partNumber, setPart] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <div className="wrap start">
      {err && <div className="err">{err}</div>}
      <div className="card">
        <div className="row" style={{ marginBottom: 6 }}>
          <span className="andon blue" />
          <h3>Run an 8D on {issue.key}</h3>
        </div>
        <p>Andon 8D walks the team through the eight disciplines (D0–D8) on this issue, keeps the customer clocks (containment in 24 h), turns actions into Jira tasks, and shows what similar past problems turned out to be.</p>
        <div className="grid2">
          <T label="Customer" value={customer} onChange={setCustomer} placeholder="e.g. Northstar Motors" />
          <T label="Part number" value={partNumber} onChange={setPart} placeholder="e.g. BRK-2207" />
        </div>
        <button className="btn primary" disabled={busy} onClick={async () => { setBusy(true); try { const r = await call('start', { customer, partNumber }); onStart(r.state); } catch (e) { setErr(e.message); setBusy(false); } }}>
          Start 8D — the 24 h containment clock starts now
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Stage forms                                                         */
/* ------------------------------------------------------------------ */

function Stage({ id, state, update, issueKey, setError, reload }) {
  const s = STAGES[stageIndex(id)];
  const body = {
    D0: <D0 state={state} update={update} />,
    D1: <D1 state={state} update={update} />,
    D2: <D2 state={state} update={update} issueKey={issueKey} />,
    D3: <Actions which="d3" state={state} update={update} setError={setError} reload={reload} />,
    D4: <D4 state={state} update={update} />,
    D5: <D5 state={state} update={update} />,
    D6: <D6 state={state} update={update} setError={setError} reload={reload} />,
    D7: <D7 state={state} update={update} />,
    D8: <D8 state={state} update={update} />,
  }[id];
  const leads = {
    D0: 'Protect the customer first. What did you do in the first hours?',
    D1: 'A small cross-functional team with one champion who owns the result.',
    D2: 'Describe the problem with facts. "Is not" facts narrow where to look.',
    D3: 'Stop defects reaching the customer while you search for the cause. Each action can become a Jira task.',
    D4: 'List possible causes on the fishbone, verify them with data, and prove the root causes with a 5-Why chain — one for why it occurred, one for why it escaped.',
    D5: 'One permanent corrective action per root cause, and how you will prove it works.',
    D6: 'Implement each corrective action as a Jira task, then show data that the problem is gone.',
    D7: 'Change the system so this cannot happen again here or on similar products.',
    D8: 'Close the 8D and thank the team.',
  };
  return (
    <div className="card">
      <h3>{s.id} · {s.name}</h3>
      <p className="lead">{leads[id]}</p>
      {body}
    </div>
  );
}

function D0({ state, update }) {
  return (
    <>
      <div className="grid4">
        <T label="Customer" value={state.customer} onChange={(v) => update((s) => { s.customer = v; return s; })} />
        <T label="Part number" value={state.partNumber} onChange={(v) => update((s) => { s.partNumber = v; return s; })} />
        <div className="field">
          <label>Severity</label>
          <select value={state.severity} onChange={(e) => update((s) => { s.severity = e.target.value; return s; })}>
            <option value="A">A — safety / line stop</option>
            <option value="B">B — function / fit</option>
            <option value="C">C — cosmetic</option>
          </select>
        </div>
        <div className="field">
          <label>Defects reported</label>
          <input type="number" value={state.defectQty} onChange={(e) => update((s) => { s.defectQty = e.target.value; return s; })} />
        </div>
      </div>
      <T label="Emergency response taken" rows={3} value={state.d0.emergency} placeholder="e.g. Customer stock quarantined; 100% inspection at our shipping dock from lot 2611-B."
        onChange={(v) => update((s) => { s.d0.emergency = v; return s; })} />
    </>
  );
}

function D1({ state, update }) {
  return (
    <>
      <T label="Champion (owns the result)" value={state.d1.champion} onChange={(v) => update((s) => { s.d1.champion = v; return s; })} />
      <label className="small muted">Team</label>
      <div className="list">
        {state.d1.members.map((m, i) => (
          <div className="item" key={i}>
            <input type="text" className="grow" placeholder="Name" value={m.name} onChange={(e) => update((s) => { s.d1.members[i].name = e.target.value; return s; })} />
            <input type="text" style={{ width: 180 }} placeholder="Role (Quality, Production…)" value={m.role} onChange={(e) => update((s) => { s.d1.members[i].role = e.target.value; return s; })} />
            <button className="btn danger" onClick={() => update((s) => { s.d1.members.splice(i, 1); return s; })}>✕</button>
          </div>
        ))}
      </div>
      <button className="btn" onClick={() => update((s) => { s.d1.members.push({ name: '', role: '' }); return s; })}>+ Add member</button>
    </>
  );
}

function D2({ state, update, issueKey }) {
  const d = state.d2;
  const set = (k) => (v) => update((s) => { s.d2[k] = v; return s; });
  return (
    <>
      <T label="Problem statement (one sentence the customer would agree with)" rows={2} value={d.statement} onChange={set('statement')} />
      <div className="isnot" style={{ marginBottom: 12 }}>
        <span />
        <span className="h">Is</span>
        <span className="h">Is not</span>
        {[['what', 'What'], ['where', 'Where'], ['when', 'When'], ['howMany', 'How many']].map(([k, q]) => (
          <React.Fragment key={k}>
            <span className="q">{q}</span>
            <textarea rows={2} value={d[k]} onChange={(e) => set(k)(e.target.value)} />
            <textarea rows={2} value={d[`isNot${k[0].toUpperCase()}${k.slice(1)}`]} onChange={(e) => set(`isNot${k[0].toUpperCase()}${k.slice(1)}`)(e.target.value)} />
          </React.Fragment>
        ))}
      </div>
      <Lessons text={[d.statement, d.what, d.where].join(' ')} partNumber={state.partNumber} />
    </>
  );
}

/** Lessons-learned recall: past 8Ds that look like this one. */
function Lessons({ text, partNumber }) {
  const [hits, setHits] = useState(null);
  const t = useRef(null);
  useEffect(() => {
    clearTimeout(t.current);
    if (text.trim().length < 8) { setHits(null); return; }
    t.current = setTimeout(() => call('similar', { text, partNumber }).then(setHits).catch(() => setHits([])), 700);
    return () => clearTimeout(t.current);
  }, [text, partNumber]);
  if (!hits) return null;
  return (
    <div className="lessons">
      <h4>{hits.length ? `Seen before? ${hits.length} past 8D${hits.length > 1 ? 's' : ''} look like this` : 'No similar past 8D found yet'}</h4>
      {hits.map((h) => (
        <div className="past" key={h.key}>
          <div className="row">
            <a className="t" onClick={() => router.open(`/browse/${h.key}`)}>{h.key}</a>
            <span className="grow">{h.summary}</span>
            <span className="lz purple" title="Text similarity of the problem descriptions">{h.score}% similar</span>
            {h.samePart && <span className="lz red">same part</span>}
          </div>
          {h.rootCauses.length > 0 && (
            <ul>
              {h.rootCauses.map((r, i) => <li key={i}><b>{r.kind === 'escape' ? 'Escaped because' : 'Root cause'}:</b> {r.text} <span className="muted">({r.category})</span></li>)}
              {h.actions.map((a, i) => <li key={`a${i}`}><b>Fix:</b> {a}</li>)}
              {h.lesson && <li><b>Lesson:</b> {h.lesson}</li>}
            </ul>
          )}
          {!h.rootCauses.length && <div className="small muted">Still open — root cause not proven yet.</div>}
          <div className="shared">matched on: {h.shared.join(', ')}</div>
        </div>
      ))}
    </div>
  );
}

/** Containment (D3) and implementation (D6) actions, optionally linked to real Jira tasks. */
function ActionList({ which, items, pcaId, update, setError, kind, reload }) {
  const [busy, setBusy] = useState(null);
  const list = items.filter((a) => (pcaId ? a.pcaId === pcaId : true));
  const make = async (a) => {
    setBusy(a.id);
    try {
      const r = await call('createTask', { text: a.text, due: a.due, kind });
      update((s) => { const x = s[which].actions.find((y) => y.id === a.id); x.issueKey = r.issueKey; return s; }, { now: true });
    } catch (e) { setError(e.message); }
    setBusy(null);
  };
  return (
    <>
      <div className="list">
        {list.map((a) => {
          const set = (k, v) => update((s) => { s[which].actions.find((y) => y.id === a.id)[k] = v; return s; });
          return (
            <div className="item" key={a.id}>
              <input type="checkbox" checked={!!a.done} disabled={!!a.issueKey} title={a.issueKey ? 'Follows the Jira task status' : 'Done'} onChange={(e) => update((s) => { s[which].actions.find((y) => y.id === a.id).done = e.target.checked; return s; }, { now: true })} />
              <input type="text" className="grow" placeholder="Action" value={a.text} onChange={(e) => set('text', e.target.value)} />
              <input type="date" style={{ width: 150 }} value={a.due || ''} onChange={(e) => set('due', e.target.value)} />
              {a.issueKey ? (
                <>
                  <a onClick={() => router.open(`/browse/${a.issueKey}`)} className="mono">{a.issueKey}</a>
                  <span className={`lz ${a.done ? 'green' : 'blue'}`}>{a.done ? 'Done' : 'Open'}</span>
                </>
              ) : (
                <button className="btn" disabled={!a.text || busy === a.id} onClick={() => make(a)}>{busy === a.id ? 'Creating…' : 'Create Jira task'}</button>
              )}
              <button className="btn danger" onClick={() => update((s) => { s[which].actions = s[which].actions.filter((y) => y.id !== a.id); return s; })}>✕</button>
            </div>
          );
        })}
      </div>
      <div className="row">
        <button className="btn" onClick={() => update((s) => { s[which].actions.push({ id: newId(), text: '', due: '', done: false, ...(pcaId ? { pcaId } : {}) }); return s; })}>+ Add action</button>
        {list.some((a) => a.issueKey) && reload && <button className="btn subtle" onClick={reload}>↻ Sync status from Jira</button>}
      </div>
    </>
  );
}

function Actions({ state, update, setError, reload }) {
  const d = state.d3;
  const set = (k) => (v) => update((s) => { s.d3[k] = v; return s; });
  return (
    <>
      <ActionList which="d3" kind="D3" items={d.actions} update={update} setError={setError} reload={reload} />
      <div className="grid3" style={{ marginTop: 14 }}>
        {[['suspect', 'Suspect quantity'], ['checked', 'Checked'], ['rejected', 'Rejected']].map(([k, l]) => (
          <div className="field" key={k}><label>{l}</label><input type="number" value={d[k]} onChange={(e) => set(k)(e.target.value)} /></div>
        ))}
      </div>
      <label className="check"><input type="checkbox" checked={!!d.verified} onChange={(e) => set('verified')(e.target.checked)} /> Containment verified effective (no new defects at the customer)</label>
    </>
  );
}

function D4({ state, update }) {
  const [sel, setSel] = useState(null);
  const [cat, setCat] = useState('Machine');
  const [text, setText] = useState('');
  const causes = state.d4.causes;
  const add = () => {
    if (!text.trim()) return;
    const id = newId();
    update((s) => { s.d4.causes.push({ id, cat, text: text.trim(), status: 'suspect', root: false, kind: 'occurrence' }); return s; });
    setText(''); setSel(id);
  };
  return (
    <>
      <Fishbone causes={causes} head={state.d2.statement || state.d2.what || 'Problem'} selected={sel} onSelect={setSel} />
      <div className="legend">
        <span>suspect</span><span style={{ fontWeight: 650 }}>verified</span><span style={{ textDecoration: 'line-through' }}>ruled out</span><span style={{ color: 'var(--red-text)', fontWeight: 800 }}>ROOT CAUSE</span>
        <span className="muted">Verify each cause with data; prove the root causes with a 5-Why below.</span>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <select style={{ width: 150 }} value={cat} onChange={(e) => setCat(e.target.value)}>{CATEGORIES.map((x) => <option key={x}>{x}</option>)}</select>
        <input type="text" className="grow" placeholder="Possible cause, e.g. punch worn beyond limit" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn" onClick={add}>+ Add cause</button>
      </div>
      {causes.length > 0 && (
        <div className="list causes">
          {causes.map((x) => {
            const set = (k, v) => update((s) => { const y = s.d4.causes.find((z) => z.id === x.id); y[k] = v; if (k === 'status' && v !== 'verified') y.root = false; return s; }, { now: k !== 'text' });
            return (
              <div key={x.id} data-cause={x.text} className={`item ${sel === x.id ? 'selrow' : ''} ${x.root ? 'rootrow' : ''}`} onClick={() => setSel(x.id)}>
                <span className="lz" style={{ width: 92, textAlign: 'center' }}>{x.cat}</span>
                <span className="txt" style={{ textDecoration: x.status === 'ruledOut' ? 'line-through' : 'none', fontWeight: x.root ? 700 : 400 }}>{x.text}</span>
                <select aria-label="Status" style={{ width: 128 }} value={x.status} onChange={(e) => set('status', e.target.value)}>
                  <option value="suspect">Suspect</option><option value="verified">Verified</option><option value="ruledOut">Ruled out</option>
                </select>
                <label className="check" style={{ margin: 0 }} title={x.status !== 'verified' ? 'Verify it with data first' : ''}><input type="checkbox" aria-label="Root cause" disabled={x.status !== 'verified'} checked={!!x.root} onChange={(e) => set('root', e.target.checked)} /> Root</label>
                <select aria-label="Kind" style={{ width: 132 }} value={x.kind || 'occurrence'} disabled={!x.root} onChange={(e) => set('kind', e.target.value)}>
                  <option value="occurrence">Why it occurred</option><option value="escape">Why it escaped</option>
                </select>
                <button className="btn danger" aria-label="Delete cause" onClick={() => update((s) => { s.d4.causes = s.d4.causes.filter((y) => y.id !== x.id); delete s.d4.whys[x.id]; return s; }, { now: true })}>✕</button>
              </div>
            );
          })}
        </div>
      )}
      {rootCauses(state).map((r) => (
        <div key={r.id} style={{ marginBottom: 12 }}>
          <div className="small" style={{ fontWeight: 700, marginBottom: 4 }}>5-Why · {r.kind === 'escape' ? 'why it escaped' : 'why it occurred'}: <span style={{ color: 'var(--red-text)' }}>{r.text}</span></div>
          {[0, 1, 2, 3, 4].map((i) => (
            <div className="why" key={i}>
              <span>Why {i + 1}?</span>
              <input type="text" value={(state.d4.whys[r.id] || [])[i] || ''} onChange={(e) => update((s) => { const w = s.d4.whys[r.id] || []; w[i] = e.target.value; s.d4.whys[r.id] = w; return s; })} />
            </div>
          ))}
        </div>
      ))}
      <Lessons text={[state.d2.statement, state.d2.what].join(' ')} partNumber={state.partNumber} />
    </>
  );
}

function D5({ state, update }) {
  const roots = rootCauses(state);
  if (!roots.length) return <div className="muted">Prove at least one root cause in D4 first.</div>;
  return roots.map((r) => (
    <div key={r.id} style={{ marginBottom: 14 }}>
      <div className="small" style={{ fontWeight: 700, marginBottom: 6 }}>{r.kind === 'escape' ? 'Escape' : 'Occurrence'} root cause: <span style={{ color: 'var(--red-text)' }}>{r.text}</span></div>
      <div className="list">
        {state.d5.pcas.filter((p) => p.rootId === r.id).map((p) => {
          const set = (k, v) => update((s) => { s.d5.pcas.find((y) => y.id === p.id)[k] = v; return s; });
          return (
            <div className="item" key={p.id}>
              <input type="text" className="grow" placeholder="Permanent corrective action" value={p.text} onChange={(e) => set('text', e.target.value)} />
              <input type="text" style={{ width: 230 }} placeholder="Verified by (e.g. Cpk ≥ 1.67 on 3 lots)" value={p.verification} onChange={(e) => set('verification', e.target.value)} />
              <button className="btn danger" onClick={() => update((s) => { s.d5.pcas = s.d5.pcas.filter((y) => y.id !== p.id); return s; })}>✕</button>
            </div>
          );
        })}
      </div>
      <button className="btn" onClick={() => update((s) => { s.d5.pcas.push({ id: newId(), rootId: r.id, text: '', verification: '' }); return s; })}>+ Add corrective action</button>
    </div>
  ));
}

function D6({ state, update, setError, reload }) {
  const pcas = state.d5.pcas.filter((p) => p.text);
  return (
    <>
      {!pcas.length && <div className="muted" style={{ marginBottom: 10 }}>Choose corrective actions in D5 first.</div>}
      {pcas.map((p) => (
        <div key={p.id} style={{ marginBottom: 14 }}>
          <div className="small" style={{ fontWeight: 700, marginBottom: 6 }}>{p.text}</div>
          <ActionList which="d6" kind="D6" pcaId={p.id} items={state.d6.actions} update={update} setError={setError} reload={reload} />
        </div>
      ))}
      <T label="Validation evidence" rows={3} value={state.d6.validation} placeholder="e.g. 0 burrs in 21,400 pcs over 3 production days; burr height Cpk 2.1."
        onChange={(v) => update((s) => { s.d6.validation = v; return s; })} />
    </>
  );
}

function D7({ state, update }) {
  const d = state.d7;
  const set = (k) => (v) => update((s) => { s.d7[k] = v; return s; });
  return (
    <>
      <div className="grid2">
        {[['pfmea', 'PFMEA updated'], ['controlPlan', 'Control plan updated'], ['workInstruction', 'Work instruction updated'], ['training', 'Operators trained']].map(([k, l]) => (
          <label className="check" key={k}><input type="checkbox" checked={!!d[k]} onChange={(e) => set(k)(e.target.checked)} /> {l}</label>
        ))}
      </div>
      <T label="Other products, lines or plants checked (horizontal deployment)" rows={2} value={d.horizontal} onChange={set('horizontal')} />
      <T label="Lesson learned — one sentence the next team will see when a similar problem starts" rows={2} value={d.lesson} onChange={set('lesson')} />
    </>
  );
}

function D8({ state, update }) {
  return (
    <>
      {state.closedAt && <div className="gate ready"><div className="title">8D closed on {state.closedAt.slice(0, 10)}. Its root causes and lesson now appear whenever a similar problem is opened.</div></div>}
      <T label="Team recognition" rows={3} value={state.d8.recognition} onChange={(v) => update((s) => { s.d8.recognition = v; return s; })} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Confluence report                                                   */
/* ------------------------------------------------------------------ */

function Publish({ state, setState, setError }) {
  const [spaces, setSpaces] = useState(null);
  const [space, setSpace] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const s = await call('spaces');
      setSpaces(s);
      // Prefer a quality space if the site has one.
      setSpace((s.find((x) => /quality|8d|qa/i.test(x.name)) || s[0])?.id || '');
    } catch (e) { setError(e.message); }
  };
  const publish = async () => {
    setBusy(true);
    try { const r = await call('publish', { spaceId: space }); setState((s) => ({ ...s, reportUrl: r.url, reportPageId: r.pageId })); router.open(r.url); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  return (
    <div className="foot">
      {state.reportUrl ? (
        <>
          <a onClick={() => router.open(state.reportUrl)}>📄 8D report in Confluence</a>
          <button className="btn" disabled={busy} onClick={publish}>{busy ? 'Updating…' : 'Update report'}</button>
        </>
      ) : spaces ? (
        <>
          <span className="small muted">Publish to</span>
          <select style={{ width: 220 }} value={space} onChange={(e) => setSpace(e.target.value)}>{spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <button className="btn primary" disabled={!space || busy} onClick={publish}>{busy ? 'Publishing…' : 'Publish 8D report'}</button>
        </>
      ) : (
        <button className="btn" onClick={load}>Publish 8D report to Confluence…</button>
      )}
      <span className="small muted" style={{ marginLeft: 'auto' }}>Opened {localTime(state.openedAt)}</span>
    </div>
  );
}
