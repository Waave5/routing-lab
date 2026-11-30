import * as NET from '../engine/index.js';
import { brCode } from './broken.js';
import { UI } from './state.js';
import { $ } from './util.js';

// ------------------------------------------------------------------ rendering: top bar
export function renderTop() {
  const W = NET.W;
  $('#clock').textContent = `t = ${W.time} s`;
  $('#actName').textContent = UI.mode === 'broken' ? (UI.br ? `Topología 1 · Jaula rota · ${UI.br.proto === 'rip' ? 'RIPv1' : 'OSPF'} · ${brCode(UI.br)}` : 'Jaula rota') : UI.act === 'rip' ? 'Topología 1 · 6.1 RIPv1' : UI.act === 'ospf' ? 'Topología 1 · 6.2 OSPF' : UI.act === 'ripng' ? 'Topología 2 · 6.3 RIPng (IPv6)' : UI.act === 'ospf3' ? 'Topología 2 · 6.4 OSPFv3 (IPv6)' : 'Topología 3 · 6.5 BGP';
  const anyRip = NET.ROUTERS.some(r => W.routers[r].running.rip), anyOspf = NET.ROUTERS.some(r => W.routers[r].running.ospf);
  let h = '';
  // "estable" only means something once at least two routers exchange RIP
  const nRip = NET.ROUTERS.filter(r => W.routers[r].running.rip).length;
  if (anyRip && (W.topo === 't1' || nRip > 1)) h += nRip < 2 ? `<span class="chip" title="Solo un router ejecuta RIP: no hay con quién intercambiar rutas">RIP en ${nRip}/3 routers</span> ` : W.rip.converged ? `<span class="chip ok" title="La última ronda no cambió ninguna tabla"><i class="dot"></i>RIP estable · ${nRip}/3 routers</span> ` : `<span class="chip warn"><i class="dot"></i>RIP convergiendo · ronda ${W.rip.round}</span> `;
  if (anyOspf) h += `<span class="chip ${W.ospf.phase >= 5 ? 'ok' : 'warn'}" style="${W.ospf.phase >= 5 ? '' : 'color:var(--ospf);background:rgba(180,140,255,.13)'}"><i class="dot"></i>OSPF ${W.ospf.phase}/5</span>`;
  const bs = Object.values(W.bgp.sess), up = bs.filter(s => s.st === 'Established').length, anyBgp = NET.ROUTERS.some(r => W.routers[r].running.bgp);
  if (anyBgp) h += `<span class="chip ${bs.length && up === bs.length ? 'ok' : 'warn'}" title="Sesiones BGP establecidas / configuradas (cada extremo cuenta)"><i class="dot"></i>BGP · ${up}/${bs.length} sesiones</span>`;
  const nRng = NET.ROUTERS.filter(r => W.routers[r].running.ripng && W.routers[r].running.v6routing).length, nO3 = NET.ROUTERS.filter(r => W.routers[r].running.ospf3).length;
  if (nRng) h += `<span class="chip ${nRng > 1 && W.ripng.converged ? 'ok' : 'warn'}"><i class="dot"></i>RIPng ${nRng}/3 routers${nRng > 1 && W.ripng.converged ? ' · estable' : ''}</span> `;
  if (nO3) h += `<span class="chip ${W.ospf3.adjs.length && W.ospf3.converged ? 'ok' : 'warn'}"><i class="dot"></i>OSPFv3 · ${W.ospf3.adjs.length} vecindad(es)</span> `;
  if (!anyRip && !anyOspf && !anyBgp && !nRng && !nO3) h = `<span class="chip"><i class="dot"></i>Sin protocolo de enrutamiento</span>`;
  $('#protoChip').innerHTML = h;
  $('#playBtn').innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UI.playing ? '<path d="M9 6v12M15 6v12"/>' : '<path d="M8 5v14l11-7L8 5Z"/>'}</svg>`;
  $('#playBtn').title = UI.playing ? 'Pausar: el reloj de la simulación avanza solo; pausa para mirar con calma' : 'Reanudar la simulación';
  $('#playBtn').setAttribute('aria-label', UI.playing ? 'Pausar simulación' : 'Reanudar simulación');
}
