import React from 'react';

/**
 * An interactive Ishikawa (fishbone) diagram drawn in SVG.
 * Six bones (the 6M), causes written along each bone, the problem in the head.
 */
const TOP = ['Machine', 'Method', 'Material'];
const BOTTOM = ['Man', 'Measurement', 'Environment'];
const W = 820;
const H = 300;
const SPINE_Y = 150;
const ANCHORS = [320, 500, 680]; // where each bone meets the spine
const SLANT = 110; // horizontal run of each bone
const MAX_SHOWN = 4;

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function wrap(text, width, maxLines) {
  const words = (text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > width) { if (cur) lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
    if (lines.length === maxLines) break;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (words.join(' ').length > lines.join(' ').length && lines.length) lines[lines.length - 1] = clip(lines[lines.length - 1] + '…', width);
  return lines;
}

export default function Fishbone({ causes, head, selected, onSelect }) {
  const bone = (cat, i, top) => {
    const ax = ANCHORS[i];
    const endY = top ? 30 : H - 30;
    const endX = ax - SLANT;
    const list = causes.filter((c) => c.cat === cat);
    const shown = list.slice(0, MAX_SHOWN);
    return (
      <g key={cat}>
        <line className="bone" x1={ax} y1={SPINE_Y} x2={endX} y2={endY} />
        <text className="cat" x={endX} y={top ? endY - 10 : endY + 20} textAnchor="middle">{cat}</text>
        {shown.map((c, j) => {
          // Spread causes along the bone, from its outer end towards the spine.
          const y = top ? endY + 22 + j * 24 : endY - 22 - j * 24;
          const t = (y - endY) / (SPINE_Y - endY);
          const x = endX + t * SLANT;
          const cls = ['cause', c.status, c.root ? 'root' : '', selected === c.id ? 'sel' : ''].join(' ');
          return (
            <g key={c.id} onClick={() => onSelect(c.id)}>
              <line x1={x - 2} y1={y} x2={x - 22} y2={y} stroke="var(--border-strong)" strokeWidth="1" />
              <text className={cls} x={x - 26} y={y + 4} textAnchor="end">
                {c.root ? '● ' : ''}{clip(c.text, 22)}
              </text>
              <title>{`${c.text} — ${c.status}${c.root ? ', ROOT CAUSE' : ''}`}</title>
            </g>
          );
        })}
        {list.length > MAX_SHOWN && (
          <text className="cause" x={ax - 40} y={top ? SPINE_Y - 8 : SPINE_Y + 18} textAnchor="end">+{list.length - MAX_SHOWN} more</text>
        )}
      </g>
    );
  };
  const lines = wrap(head, 14, 6);
  return (
    <svg className="fish" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Fishbone diagram">
      <line className="spine" x1={20} y1={SPINE_Y} x2={700} y2={SPINE_Y} />
      <polygon points={`700,${SPINE_Y - 8} 712,${SPINE_Y} 700,${SPINE_Y + 8}`} fill="var(--text)" />
      <rect className="headbox" x={716} y={SPINE_Y - 56} width={96} height={112} rx={8} />
      {lines.map((l, i) => (
        <text key={i} className="headtxt" x={764} y={SPINE_Y - (lines.length - 1) * 7.5 + i * 15 + 4} textAnchor="middle">{l}</text>
      ))}
      {TOP.map((c, i) => bone(c, i, true))}
      {BOTTOM.map((c, i) => bone(c, i, false))}
    </svg>
  );
}
