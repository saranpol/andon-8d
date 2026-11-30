import React from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import Panel from './Panel.jsx';
import Board from './Board.jsx';
import './styles.css';

// One bundle serves two Forge modules: the issue panel and the global "8D board" page.
async function boot() {
  await view.theme.enable().catch(() => null); // light/dark mode tokens (--ds-*)
  const ctx = await view.getContext();
  const isBoard = ctx.moduleKey === 'andon-8d-board';
  createRoot(document.getElementById('root')).render(isBoard ? <Board context={ctx} /> : <Panel context={ctx} />);
}
boot();
