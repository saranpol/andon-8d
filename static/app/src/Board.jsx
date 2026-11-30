import React, { useEffect, useState } from 'react';
import { router } from '@forge/bridge';
import { call } from './api.js';
import { STAGES } from '../../../src/lib/eightd.js';

const clockLabel = { D3: 'Contain', D5: 'Correct', D8: 'Close' };
const fmt = (h) => (Math.abs(h) < 48 ? `${Math.abs(h)}h` : `${Math.round(Math.abs(h) / 24)}d`);

function colour(r) {
  if (r.closedAt) return 'green';
  if (r.overdue.length) return 'red';
  if (r.clocks.some((c) => c.status === 'open' && c.hours < 24)) return 'amber';
  return 'blue';
}

/** The site-wide 8D board: every 8D, its stage, its customer clocks, and what the closed ones teach. */
export default function Board() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('open');

  useEffect(() => { call('board').then(setData).catch((e) => setError(e.message)); }, []);

  if (error) return <div className="board"><div className="err">{error}</div></div>;
  if (!data) return <div className="board spin">Loading the 8D board…</div>;

  const rows = data.rows.filter((r) => (tab === 'open' ? !r.closedAt : tab === 'overdue' ? r.overdue.length : tab === 'closed' ? r.closedAt : true));
  const max = Math.max(1, ...data.pareto.map((p) => p.count));
  const total = data.pareto.reduce((s, p) => s + p.count, 0);

  return (
    <div className="board">
      <p className="sub">Every customer problem on this site, where it stands in the eight disciplines (D0–D8), and which customer deadlines are slipping.</p>

      <div className="tiles">
        <div className="tile"><div className="n">{data.stats.open}</div><div className="l">Open 8Ds</div></div>
        <div className={`tile ${data.stats.overdue ? 'red' : ''}`}><div className="n">{data.stats.overdue}</div><div className="l">Past a customer deadline</div></div>
        <div className="tile"><div className="n">{data.stats.closed}</div><div className="l">Closed — feeding lessons learned</div></div>
        <div className="tile green"><div className="n">{data.stats.containmentOnTime === null ? '—' : `${data.stats.containmentOnTime}%`}</div><div className="l">Contained within 24 h</div></div>
      </div>

      <div className="cols">
        <div className="card" style={{ padding: 10 }}>
          <div className="tabs">
            {[['open', 'Open'], ['overdue', 'Overdue'], ['closed', 'Closed'], ['all', 'All']].map(([k, l]) => (
              <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
          <table className="t">
            <thead><tr><th /><th>Issue</th><th>Problem</th><th>Customer · part</th><th>Stage</th><th>Customer clocks</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td><span className={`andon ${colour(r)}`} /></td>
                  <td><a className="mono" onClick={() => router.navigate(`/browse/${r.key}`)}>{r.key}</a></td>
                  <td style={{ minWidth: 200 }}>{r.summary}</td>
                  <td className="small">{r.customer}<br /><span className="mono muted">{r.partNumber}</span></td>
                  <td>
                    <div className="dots" title={r.stage}>
                      {STAGES.map((s, i) => <span key={s.id} className={`dot ${i < r.progress ? 'on' : i === r.progress ? 'cur' : ''}`} />)}
                    </div>
                    <div className="small muted" style={{ marginTop: 3 }}>{r.closedAt ? 'Closed' : r.stage}</div>
                  </td>
                  <td>
                    <div className="row wrapx" style={{ gap: 4 }}>
                      {r.clocks.map((c) => (
                        <span key={c.stage} className={`lz ${{ met: 'green', late: 'amber', open: 'blue', overdue: 'red' }[c.status]}`} title={`${c.stage} due ${c.dueAt.slice(0, 10)}`}>
                          {clockLabel[c.stage]} {c.status === 'open' ? `${fmt(c.hours)} left` : c.status === 'overdue' ? `+${fmt(c.hours)}` : c.status}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={6} className="muted">Nothing here.</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="side">
          <div className="card">
            <h3>Where our root causes come from</h3>
            <p className="lead">Verified root causes of {data.stats.closed} closed 8Ds, by 6M category ({total} causes).</p>
            <div className="bars">
              {data.pareto.map((p, i) => (
                <div className="bar" key={p.category}>
                  <span>{p.category}</span>
                  <div className="track"><div className={`fill ${i > 1 ? 'lo' : ''}`} style={{ width: `${(100 * p.count) / max}%` }} /></div>
                  <b>{p.count}</b>
                </div>
              ))}
            </div>
          </div>
          <div className="card">
            <h3>Repeat offenders</h3>
            <p className="lead">Parts with more than one 8D. A repeat means a fix did not reach the system (D7).</p>
            {data.repeatParts.length ? data.repeatParts.map((p) => (
              <div className="row" key={p.part} style={{ marginBottom: 4 }}><span className="mono grow">{p.part}</span><span className="lz red">{p.count} × 8D</span></div>
            )) : <div className="muted small">None yet.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
