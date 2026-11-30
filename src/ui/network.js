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
  const W = NET.W, t3 = W.topo === 't3';
  const pos = t3 ? { PC0: [40, 50], R1: [150, 50], R2: [280, 50], R3: [410, 50], PC2: [520, 50], PC1: [280, 138] } : { PC1: [40, 60], R2: [150, 60], R1: [280, 60], R3: [410, 60], PC2: [520, 60] };
  let s = '';
  const seen = new Set(); let anySw = false;
  for (const r of NET.ROUTERS) for (const ifn of NET.PHYS) for (const p of NET.lanMembers(r, ifn, false)) {
    const c0 = NET.cableAt(r, ifn); if (c0 && NET.otherEnd(c0, r, ifn).dev === NET.SW) anySw = true;
    const k = [r + ifn, p.dev + p.port].sort().join(); if (seen.has(k)) continue; seen.add(k);
    let to = p.dev; if (!pos[to]) to = null;
    const up = NET.ifUp(r, ifn);
    const [x1, y1] = pos[r]; let x2, y2, lbl = '';
    if (to) { [x2, y2] = pos[to]; } else { x2 = x1; y2 = y1 + 52; lbl = `PC ajeno (${p.via})`; }
    const bend = to && Math.abs(x2 - x1) > 140 ? -40 : 0, vert = x1 === x2;
    s += `<path d="M${x1} ${y1} Q ${(x1 + x2) / 2} ${(y1 + y2) / 2 + bend} ${x2} ${y2}" fill="none" stroke="${up ? 'var(--ok)' : 'var(--err)'}" stroke-width="2" ${up ? '' : 'stroke-dasharray="5 4"'}/>`;
    const i = W.routers[r].running.ifaces[ifn];
    s += `<text x="${x1 + (x2 - x1) * .25 + (vert ? 22 : 0)}" y="${y1 + (y2 - y1) * .25 - (vert ? -4 : 8) + bend / 2}" text-anchor="middle">${ifn}</text>`;
    if (isRouterId(p.dev)) s += `<text x="${x1 + (x2 - x1) * .75}" y="${y1 + (y2 - y1) * .75 - 8 + bend / 2}" text-anchor="middle">${p.port}</text>`;
    const lbl6 = W.topo === 't2' && i.v6 && i.v6.length ? `${NET.fmt6(NET.parse6(i.v6[0].addr) & ~((1n << 64n) - 1n))}/64`.replace('::/64', '::/64') : null;
    if (lbl6) s += `<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 + 18 + bend / 2}" text-anchor="middle">${lbl6}</text>`;
    else if (i.ip && W.topo !== 't2') s += `<text x="${(x1 + x2) / 2 + (vert ? -50 : 0)}" y="${(y1 + y2) / 2 + (vert ? 4 : 18) + bend / 2}" text-anchor="middle">${U.netStr(i.ip, i.len)}/${i.len}</text>`;
    if (lbl) s += `<text x="${x2}" y="${y2 + 16}" text-anchor="middle" style="fill:var(--warn)">${lbl}</text>`;
  }
  for (const [n, [x, y]] of Object.entries(pos)) {
    const rt = isRouterId(n);
    s += rt ? `<circle cx="${x}" cy="${y}" r="17" fill="var(--panel2)" stroke="var(--line2)" stroke-width="2"/>` : `<rect x="${x - 17}" y="${y - 12}" width="34" height="24" rx="3" fill="var(--panel2)" stroke="var(--line2)" stroke-width="2"/>`;
    s += `<text class="nm" x="${x}" y="${y + 4.5}" text-anchor="middle">${n.replace('PC', 'PC-')}</text>`;
    if (t3 && isRouterId(n)) { const c = W.routers[n].running.bgp; s += `<text x="${x}" y="${y - 24}" text-anchor="middle" style="fill:var(--muted)">AS ${c ? c.asn : '—'}</text>`; }
  }
  const H = (t3 ? 165 : 130) + (anySw ? 16 : 0);
  if (anySw) s += `<text x="280" y="${H - 4}" text-anchor="middle" style="fill:var(--muted)">Las LAN (router ↔ PC) pasan por el switch SW5, que no se dibuja: es capa 2.</text>`;
  return `<svg class="logic" viewBox="0 0 560 ${H}" style="width:100%;height:auto" role="img" aria-label="Topología lógica derivada del cableado">${s}</svg>`;
}
export const isRouterId = d => NET.ROUTERS.includes(d);
export function renderRed() {
  const W = NET.W;
  const anyRip = NET.ROUTERS.some(r => W.routers[r].running.rip), anyOspf = NET.ROUTERS.some(r => W.routers[r].running.ospf), anyBgp = NET.ROUTERS.some(r => W.routers[r].running.bgp);
  let h = `<div class="sect"><span class="eyebrow">Topología lógica (se deduce de tus cables)</span><div class="tblwrap" style="padding:6px">${renderLogic()}</div>
    <p class="note">Verde: enlace up/up. Rojo punteado: hay cable, pero el enlace está caído (interfaz apagada o el otro extremo no responde).</p></div>`;
  h += `<div class="sect"><span class="eyebrow">Router</span><div class="seg">${NET.ROUTERS.map(r => `<button class="btn small ${UI.selRouter === r ? 'on' : ''}" data-selr="${r}">${r}</button>`).join('')}</div></div>`;
  if (!anyRip && !anyOspf && !anyBgp && W.topo !== 't2') h += `<div class="empty"><strong>Todavía ningún router ejecuta un protocolo.</strong> Cuando configures <span class="mono">router rip</span>, <span class="mono">router ospf</span> o <span class="mono">router bgp</span> por consola, aquí verás cómo descubren la red paso a paso.</div>`;
  // in the IPv6 / BGP labs, R1's leftover IPv4 RIP alone is noise: show RIP only when routers really exchange it
  if (anyRip && (W.topo === 't1' || NET.ROUTERS.filter(r => W.routers[r].running.rip).length > 1)) h += renderRip();
  if (anyOspf) h += renderOspf();
  if (anyBgp) h += renderBgp();
  if (W.topo === 't2' || NET.ROUTERS.some(r => W.routers[r].running.ripng || W.routers[r].running.ospf3)) h += renderV6();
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
  return `<p class="note mono">${PCN(T.src)} → ${T.dst}</p><ul class="hops">${T.ev.map(e => { const ic = e.kind === 'drop' ? 'drop' : e.pkt ? e.pkt.role : 'request'; return `<li><span class="ic ${ic}"></span><span>${esc(e.note)}${e.pkt ? ` <span class="mono note">${e.pkt.hl != null ? 'Hop Limit ' + e.pkt.hl : 'TTL ' + e.pkt.ttl}</span>` : ''}</span></li>`; }).join('')}</ul>`;
}

// BGP: sessions and the BGP table of the selected router, with the AS_PATH of every path.
export function renderBgp() {
  const W = NET.W, r = UI.selRouter, c = W.routers[r].running.bgp;
  let h = `<div class="sect"><span class="eyebrow">BGP · vector de rutas (AS_PATH)</span>
    <p class="note">Cada anuncio lleva la red y la lista de sistemas autónomos que atraviesa. Al reenviarlo a otro AS, el router agrega su propio AS al inicio; si recibe una ruta que ya contiene su AS, la descarta (así se evitan los bucles). Gana el camino con más peso (las redes propias tienen 32768) y luego el AS_PATH más corto.</p>`;
  if (!c) return h + `<p class="note">${r} no ejecuta BGP.</p></div>`;
  const sess = c.nbrs.map(n => ({ n, s: W.bgp.sess[r + '|' + n.ip] || { st: 'Idle', why: '' } }));
  h += sess.length ? `<div class="tblwrap"><table><thead><tr><th>Vecino de ${r} (AS ${c.asn})</th><th>AS remoto</th><th>Estado</th><th>Por qué</th></tr></thead><tbody>${sess.map(({ n, s }) => `<tr><td class="mono">${n.ip}</td><td class="mono">${n.as}</td><td class="mono ${s.st === 'Established' ? 'ok-text' : 'err-text'}">${s.st}</td><td style="white-space:normal">${s.st === 'Established' ? 'Sesión TCP 179 abierta: intercambian UPDATE y KEEPALIVE.' : esc(s.why || '')}</td></tr>`).join('')}</tbody></table></div>`
    : `<p class="note">${r} no tiene ningún <span class="mono">neighbor</span> configurado.</p>`;
  const tbl = NET.bgpTable(r);
  h += tbl.length ? `<div class="tblwrap"><table><thead><tr><th>Red</th><th>Siguiente salto</th><th>AS_PATH</th><th>Mejor</th></tr></thead><tbody>${tbl.flatMap(({ paths, best }) => [best, ...paths.filter(p => p !== best)].map((p, i) => `<tr><td class="mono">${i === 0 ? p.net + '/' + p.len : ''}</td><td class="mono">${p.local ? 'propia (0.0.0.0)' : p.nh}</td><td class="mono">${p.path.join(' ') || '(vacío: la origina ' + r + ')'}</td><td>${p === best ? '✓' : ''}</td></tr>`)).join('')}</tbody></table></div>`
    : `<p class="note">La tabla BGP de ${r} está vacía: ningún <span class="mono">network</span> coincide con su tabla de enrutamiento y no ha aprendido rutas.</p>`;
  return h + '</div>';
}

// IPv6 (Topología 2): the selected router's IPv6 table and its RIPng / OSPFv3 neighbours.
export function renderV6() {
  const W = NET.W, r = UI.selRouter, c = W.routers[r].running, rows = NET.routingTable6(r);
  let h = `<div class="sect"><span class="eyebrow">IPv6 · tabla de ${r}</span>
    <p class="note">${c.v6routing ? '' : `<span class="err-text">${r} no tiene «ipv6 unicast-routing»: no reenvía IPv6 ni ejecuta RIPng u OSPFv3.</span> `}RIPng y OSPFv3 anuncian los prefijos /64 de las interfaces donde se habilitan, y usan como siguiente salto la dirección <b>link-local</b> del vecino (FE80::…), no su dirección global.</p>`;
  h += rows.length ? `<div class="tblwrap"><table><thead><tr><th>Código</th><th>Prefijo</th><th>[DA/métrica]</th><th>Siguiente salto</th></tr></thead><tbody>${rows.map(x => `<tr><td class="mono">${x.code}</td><td class="mono">${NET.fmt6(x.net)}/${x.len}</td><td class="mono">[${x.ad}/${x.metric}]</td><td class="mono">${x.code === 'C' ? 'conectada, ' + x.iface : x.code === 'L' ? 'propia (' + x.iface + ')' : x.nh.map(n => NET.fmt6(n.ip) + ' (' + n.via + ')').join(', ')}</td></tr>`).join('')}</tbody></table></div>`
    : `<p class="note">${r} todavía no tiene direcciones IPv6 en interfaces activas.</p>`;
  if (c.ospf3) {
    const adj = W.ospf3.adjs.filter(a => a.a === r || a.b === r);
    h += `<p class="note">OSPFv3: router ID ${NET.rid3(r) || '<span class="err-text">sin configurar (sin IPv4 no se puede elegir solo)</span>'} · ${adj.length ? adj.map(a => `vecino ${a.a === r ? a.b : a.a} en FULL`).join(', ') : 'sin vecinos'}.</p>`;
  }
  return h + '</div>';
}
