import * as NET from '../engine/index.js';
import { UI } from './state.js';
import { $, PCN, U, esc } from './util.js';

// ------------------------------------------------------------------ Red tab
export function netsKnown() {
  const s = new Map();
  for (const r of NET.ROUTERS) for (const x of NET.routingTable(r)) if (x.code === 'C') s.set(x.net + '/' + x.len, x);
  return [...s.keys()].sort((a, b) => U.ip2i(a.split('/')[0]) - U.ip2i(b.split('/')[0]));
}
export const shortNet = k => { const [n, l] = k.split('/'); if (n.startsWith('192.168.') && l === '24') return n.split('.')[2]; if (l === '16') return n.split('.').slice(0, 2).join('.'); return k; };
export function renderLogic() {
  const W = NET.W, pos = { PC1: [40, 60], R2: [150, 60], R1: [280, 60], R3: [410, 60], PC2: [520, 60] };
  let s = '';
  const seen = new Set();
  for (const r of NET.ROUTERS) for (const ifn of NET.PHYS) {
    const p = NET.ethPeer(r, ifn); if (!p) continue;
    const k = [r + ifn, p.dev + p.port].sort().join(); if (seen.has(k)) continue; seen.add(k);
    let to = p.dev; if (!pos[to]) to = null;
    const up = NET.ifUp(r, ifn);
    const [x1, y1] = pos[r]; let x2, y2, lbl = '';
    if (to) { [x2, y2] = pos[to]; } else { x2 = x1; y2 = y1 + 52; lbl = `PC ajeno (${p.via})`; }
    const bend = to && Math.abs(x2 - x1) > 140 ? -40 : 0;
    s += `<path d="M${x1} ${y1} Q ${(x1 + x2) / 2} ${(y1 + y2) / 2 + bend} ${x2} ${y2}" fill="none" stroke="${up ? 'var(--ok)' : 'var(--err)'}" stroke-width="2" ${up ? '' : 'stroke-dasharray="5 4"'}/>`;
    const i = W.routers[r].running.ifaces[ifn];
    s += `<text x="${x1 + (x2 - x1) * .25}" y="${y1 + (y2 - y1) * .25 - 8 + bend / 2}" text-anchor="middle">${ifn}</text>`;
    if (isRouterId(p.dev)) s += `<text x="${x1 + (x2 - x1) * .75}" y="${y1 + (y2 - y1) * .75 - 8 + bend / 2}" text-anchor="middle">${p.port}</text>`;
    if (i.ip) s += `<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 + 18 + bend / 2}" text-anchor="middle">${U.netStr(i.ip, i.len)}/${i.len}</text>`;
    if (lbl) s += `<text x="${x2}" y="${y2 + 16}" text-anchor="middle" style="fill:var(--warn)">${lbl}</text>`;
  }
  for (const [n, [x, y]] of Object.entries(pos)) {
    const rt = isRouterId(n);
    s += rt ? `<circle cx="${x}" cy="${y}" r="17" fill="var(--panel2)" stroke="var(--line2)" stroke-width="2"/>` : `<rect x="${x - 17}" y="${y - 12}" width="34" height="24" rx="3" fill="var(--panel2)" stroke="var(--line2)" stroke-width="2"/>`;
    s += `<text class="nm" x="${x}" y="${y + 4.5}" text-anchor="middle">${n.replace('PC', 'PC-')}</text>`;
  }
  return `<svg class="logic" viewBox="0 0 560 130" style="width:100%;height:auto" role="img" aria-label="Topología lógica derivada del cableado">${s}</svg>`;
}
export const isRouterId = d => NET.ROUTERS.includes(d);
export function renderRed() {
  const W = NET.W;
  const anyRip = NET.ROUTERS.some(r => W.routers[r].running.rip), anyOspf = NET.ROUTERS.some(r => W.routers[r].running.ospf);
  let h = `<div class="sect"><span class="eyebrow">Topología lógica (se deduce de tus cables)</span><div class="tblwrap" style="padding:6px">${renderLogic()}</div>
    <p class="note">Verde: enlace up/up. Rojo punteado: hay cable, pero el enlace está caído (interfaz apagada o el otro extremo no responde).</p></div>`;
  h += `<div class="sect"><span class="eyebrow">Router</span><div class="seg">${NET.ROUTERS.map(r => `<button class="btn small ${UI.selRouter === r ? 'on' : ''}" data-selr="${r}">${r}</button>`).join('')}</div></div>`;
  if (!anyRip && !anyOspf) h += `<div class="empty"><strong>Todavía ningún router ejecuta un protocolo.</strong> Cuando configures <span class="mono">router rip</span> o <span class="mono">router ospf</span> por consola, aquí verás cómo descubren la red paso a paso.</div>`;
  if (anyRip) h += renderRip();
  if (anyOspf) h += renderOspf();
  h += `<div class="sect"><span class="eyebrow">Último ping, salto por salto</span>${renderTrace()}</div>`;
  const rows = W.log.filter(x => UI.showMuted || x.level !== 'muted').slice(-160);
  h += `<div class="sect"><div class="row" style="justify-content:space-between"><span class="eyebrow">Registro de eventos</span><label class="note row" style="gap:6px"><input type="checkbox" id="showMuted" ${UI.showMuted ? 'checked' : ''}>Mostrar detalle</label></div>
    <div class="logs" id="logs">${rows.map(x => `<div class="lg ${x.level}"><span class="t">t=${x.t}s</span><span class="c">${x.cat}</span><span class="m">${esc(x.msg)}</span></div>`).join('')}</div></div>`;
  const pane = $('#pane-red'), keep = pane.scrollTop;
  pane.innerHTML = h; pane.scrollTop = keep;
  const lg = $('#logs'); if (lg) lg.scrollTop = lg.scrollHeight;
}
export function renderRip() {
  const W = NET.W, nets = netsKnown(), lab = nets.map(shortNet);
  let h = `<div class="sect"><span class="eyebrow">RIP · vectores de distancia (notación del curso)</span>
    <p class="note">Cada router solo conoce sus redes conectadas (distancia 0). En cada ronda de 30 s recibe el vector de sus vecinos y aplica d<sub>x</sub>(y) = min<sub>v</sub>{ c(x,v) + d<sub>v</sub>(y) }, con c = 1 salto. «*» = todavía desconocida.</p><div class="vec">`;
  for (const r of NET.ROUTERS) {
    const rows = NET.routingTable(r), delta = W.rip.delta[r] || {};
    const vals = nets.map(k => { const c = rows.find(x => x.code === 'C' && x.net + '/' + x.len === k); if (c) return '<span>0</span>'; const rr = rows.find(x => x.code === 'R' && x.net + '/' + x.len === k); if (rr) return `<span class="${delta[k] && delta[k] !== 'same' ? 'c' : ''}">${rr.metric}</span>`; return '<span class="s">*</span>'; });
    h += `<div>d<sub>${r}</sub>(<span class="n">${lab.join(', ')}</span>) = (${vals.join(', ')})</div>`;
  }
  h += `</div><p class="note">Redes: ${nets.map((k, i) => `<span class="mono">${lab[i]}</span> = ${k}`).join(' · ') || '—'}. En azul, lo que cambió en la última ronda (ronda ${W.rip.round}).</p>`;
  const ads = W.rip.lastAds[UI.selRouter] || [];
  if (ads.length) {
    h += `<div class="tblwrap"><table><thead><tr><th>Vector recibido por ${UI.selRouter}</th>${ads.map(a => `<th>de ${a.from} (v${a.v})</th>`).join('')}</tr></thead><tbody>${
      [...new Set(ads.flatMap(a => a.entries.map(e => e.net)))].sort((a, b) => U.ip2i(a) - U.ip2i(b)).map(n => `<tr><td class="mono">${n}</td>${ads.map(a => { const e = a.entries.find(x => x.net === n); return `<td class="mono">${e ? e.metric : '—'}</td>`; }).join('')}</tr>`).join('')
    }</tbody></table></div><p class="note">${UI.selRouter} suma 1 a cada valor y se queda con el mínimo. Con split horizon, un vecino no le devuelve las rutas que aprendió de él.</p>`;
  } else h += `<p class="note">${UI.selRouter} no aceptó ningún vector en la última ronda.</p>`;
  return h + '</div>';
}
export function renderOspf() {
  const W = NET.W, O = W.ospf, r = UI.selRouter;
  let h = `<div class="sect"><span class="eyebrow">OSPF · estado de enlace</span><div class="phases">${NET.OSPF_PHASES.slice(1).map((p, i) => `<span class="ph ${O.phase > i + 1 ? 'done' : O.phase === i + 1 ? 'cur' : ''}">${i + 1}. ${p}</span>`).join('')}</div>`;
  const adjs = O.phase >= 1 ? O.adjs.filter(a => a.a === r || a.b === r) : [];
  h += adjs.length ? `<div class="tblwrap"><table><thead><tr><th>Vecino de ${r}</th><th>RID</th><th>Estado</th><th>Segmento</th></tr></thead><tbody>${adjs.map(a => { const nb = a.a === r ? a.b : a.a; return `<tr><td>${nb}</td><td class="mono">${NET.ridOf(nb)}</td><td class="mono">${O.phase >= 3 ? 'FULL' : O.phase === 2 ? 'EXCHANGE' : '2WAY'}/${nb === a.dr ? 'DR' : 'BDR'}</td><td class="mono">${a.net}/${a.len}</td></tr>`; }).join('')}</tbody></table></div>` : `<p class="note">${r} todavía no tiene vecinos OSPF.</p>`;
  const db = O.lsdb[r];
  if (O.phase >= 3 && db) {
    h += `<div class="tblwrap"><table><thead><tr><th>LSDB de ${r}</th><th>Enlace</th><th>Costo</th></tr></thead><tbody>${
      Object.entries(db.routers).flatMap(([o, l]) => l.links.map((x, i) => `<tr><td class="mono">${i === 0 ? `Router LSA ${o} (${l.rid})` : ''}</td><td class="mono">${x.type === 'transit' ? `tránsito → DR ${x.drIp}` : `stub ${x.net}/${x.len}${x.note ? ' (' + x.note + ')' : ''}`}</td><td class="mono">${x.cost}</td></tr>`)).join('') +
      Object.values(db.nets).map(n => `<tr><td class="mono">Network LSA ${n.net}/${n.len}</td><td class="mono">DR ${n.dr}: ${n.attached.join(', ')}</td><td class="mono">0</td></tr>`).join('')
    }</tbody></table></div>`;
  }
  const sp = O.spf[r];
  if (sp) {
    const k = Math.min(UI.dij[r] ?? sp.steps.length - 1, sp.steps.length - 1), st = sp.steps[k];
    const nodes = Object.keys(st.dist).length ? [...new Set(sp.steps.flatMap(s => Object.keys(s.dist)))] : [];
    const nm = n => n.startsWith('N:') ? `Red ${(db.nets[n.slice(2)] || {}).net || n.slice(2)}` : n;
    h += `<div class="row" style="justify-content:space-between"><span class="eyebrow">Dijkstra desde ${r} · iteración ${k}/${sp.steps.length - 1}</span><span class="row"><button class="btn small" data-dij="-1" ${k === 0 ? 'disabled' : ''} aria-label="Anterior">◀</button><button class="btn small" data-dij="1" ${k === sp.steps.length - 1 ? 'disabled' : ''} aria-label="Siguiente">▶</button></span></div>
      <div class="tblwrap"><table><thead><tr><th>Nodo</th><th>d</th><th>Anterior</th><th>Fijado</th></tr></thead><tbody>${nodes.map(n => `<tr><td class="mono">${nm(n)}</td><td class="mono">${st.dist[n] ?? '∞'}</td><td class="mono">${(st.prev[n] || []).map(nm).join(', ') || '—'}</td><td>${st.visited.includes(n) ? '✓' : ''}</td></tr>`).join('')}</tbody></table></div>
      <div class="note mono">${st.u ? `Se fija ${nm(st.u)} (d = ${st.du}). ` + (st.relax.map(x => x.res === 'visited' ? `${nm(x.v)} ya fijado.` : `${nm(x.v)}: ${x.du} + ${x.c} = ${x.cand} ${x.res === 'better' ? `< ${x.old ?? '∞'} → actualizar` : x.res === 'equal' ? '= mismo costo' : `≥ ${x.old} → se mantiene`}.`).join(' ') || 'Sin enlaces que relajar.') : `Inicio: d(${r}) = 0, el resto ∞. Los segmentos Ethernet con DR aparecen como nodos "Red" (Network LSA).`}</div>`;
  }
  return h + '</div>';
}
export function renderTrace() {
  const T = NET.W.lastTrace;
  if (!T) return `<p class="note">Haz un ping desde un PC (pestaña Terminal) y aquí verás cada decisión de reenvío.</p>`;
  return `<p class="note mono">${PCN(T.src)} → ${T.dst}</p><ul class="hops">${T.ev.map(e => { const ic = e.kind === 'drop' ? 'drop' : e.pkt ? e.pkt.role : 'request'; return `<li><span class="ic ${ic}"></span><span>${esc(e.note)}${e.pkt ? ` <span class="mono note">TTL ${e.pkt.ttl}</span>` : ''}</span></li>`; }).join('')}</ul>`;
}
