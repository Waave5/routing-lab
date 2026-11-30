// ------------------------------------------------------------------ topology menu (header) and panel search
import * as NET from '../engine/index.js';
import { TOPOS } from './guide.js';
import { UI } from './state.js';
import { $ } from './util.js';

const ICON = {
  t1: '<circle cx="4" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="20" cy="12" r="2"/><path d="M6 12h4M14 12h4"/>',
  t2: '<path d="M4 7h16M4 12h16M4 17h10"/><circle cx="18" cy="17" r="2"/>',
  t3: '<circle cx="5" cy="7" r="2.5"/><circle cx="19" cy="7" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M7.5 7h9M6.5 9l4 7M17.5 9l-4 7"/>',
};
const svg = d => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

// Header dropdown: the three topologies, each with its activities. The buttons carry the same
// data-topo / data-act attributes as the Guía picker, so the same click handlers apply.
export function renderTopoMenu() {
  const cur = UI.mode === 'broken' ? 't1' : NET.W.topo;
  $('#topoMenu').innerHTML = TOPOS.map(t => `<div class="tm-row ${t.id === cur ? 'on' : ''}">
      <button class="item ${t.id === cur ? 'on' : ''}" data-topo="${t.id}" role="menuitem"><span class="tile">${svg(ICON[t.id])}</span><span class="txt"><b>${t.name}</b><small>${t.sub}</small></span></button>
      <div class="tm-acts">${t.acts.map(([k, l]) => `<button class="btn small ${UI.mode !== 'broken' && UI.act === k ? 'on' : ''}" data-act="${k}" data-topo-of="${t.id}" role="menuitem">${l}</button>`).join('')}</div>
    </div>`).join('') + `<div class="tm-foot"><button class="btn small ${UI.mode === 'broken' ? 'on' : ''}" data-mode="broken" role="menuitem">Jaula rota (reto de diagnóstico)</button></div>`;
}
export function topoMenu(open) {
  const m = $('#topoMenu'), b = $('#topoBtn'); if (!m) return;
  const show = open ?? m.hidden;
  if (show) renderTopoMenu();
  m.hidden = !show; b.setAttribute('aria-expanded', String(show));
}

// Panel search: filters the rows of the open tab (steps, table rows, log lines, hops) by their text.
const PH = { guia: 'Buscar paso o dirección…', red: 'Buscar en el registro…', ref: 'Buscar comando o error…' };
export function applySearch() {
  const box = $('#searchBox'), inp = $('#panelSearch'), empty = $('#searchEmpty'); if (!box) return;
  box.hidden = UI.tab === 'term'; if (box.hidden) { empty.hidden = true; return; }
  inp.placeholder = PH[UI.tab] || 'Buscar…';
  const q = (UI.search[UI.tab] || '').trim().toLowerCase();
  if (inp.value !== (UI.search[UI.tab] || '')) inp.value = UI.search[UI.tab] || '';
  const pane = $('#pane-' + UI.tab); if (!pane) return;
  let shown = 0, total = 0;
  for (const el of pane.querySelectorAll('li.task, tbody tr, .lg, .hops li')) {
    total++;
    const hit = !q || el.textContent.toLowerCase().includes(q) || (el.querySelector('input') && [...el.querySelectorAll('input')].some(i => i.value.toLowerCase().includes(q)));
    el.classList.toggle('s-hide', !hit); if (hit) shown++;
  }
  // while searching, sections with nothing that matches disappear (no empty table headers)
  for (const sec of pane.querySelectorAll(':scope > .sect, :scope > details, :scope > div > .sect')) {
    const rows = sec.querySelectorAll('li.task, tbody tr, .lg, .hops li');
    const keep = !q || (rows.length ? [...rows].some(r => !r.classList.contains('s-hide')) : sec.textContent.toLowerCase().includes(q));
    sec.classList.toggle('s-hide', !keep);
  }
  empty.hidden = !q || shown > 0;
  empty.textContent = q && !shown ? `Nada en esta pestaña coincide con «${UI.search[UI.tab]}».` : '';
}
export function initTopoMenuAndSearch() {
  UI.search = {};
  document.addEventListener('click', e => {
    const m = $('#topoMenu'); if (!m || m.hidden) return;
    if (e.target.closest('#topoMenu [data-topo], #topoMenu [data-act], #topoMenu [data-mode]')) { setTimeout(() => topoMenu(false), 0); return; }
    if (!e.target.closest('.topo-wrap')) topoMenu(false);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#topoMenu').hidden) { topoMenu(false); $('#topoBtn').focus(); } });
  $('#panelSearch').addEventListener('input', e => { UI.search[UI.tab] = e.target.value; applySearch(); });
  // panes re-render often (every clock tick): re-apply the filter whenever their content changes
  const obs = new MutationObserver(() => applySearch());
  for (const id of ['pane-guia', 'pane-red', 'pane-ref']) obs.observe($('#' + id), { childList: true, subtree: true });
}
