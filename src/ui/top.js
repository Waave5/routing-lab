import * as NET from '../engine/index.js';
import { brCode } from './broken.js';
import { UI } from './state.js';
import { $ } from './util.js';

// ------------------------------------------------------------------ rendering: top bar
export function renderTop() {
  const W = NET.W;
  $('#clock').textContent = `t = ${W.time} s`;
  $('#actName').textContent = UI.mode === 'broken' ? (UI.br ? `Jaula rota · ${UI.br.proto === 'rip' ? 'RIPv1' : 'OSPF'} · ${brCode(UI.br)}` : 'Jaula rota') : UI.act === 'rip' ? '6.1 RIPv1' : '6.2 OSPF';
  const anyRip = NET.ROUTERS.some(r => W.routers[r].running.rip), anyOspf = NET.ROUTERS.some(r => W.routers[r].running.ospf);
  let h = '';
  if (anyRip) h += W.rip.converged ? `<span class="chip ok"><i class="dot"></i>RIP estable · ronda ${W.rip.round}</span> ` : `<span class="chip warn"><i class="dot"></i>RIP · ronda ${W.rip.round}</span> `;
  if (anyOspf) h += `<span class="chip ${W.ospf.phase >= 5 ? 'ok' : 'warn'}" style="${W.ospf.phase >= 5 ? '' : 'color:var(--ospf);background:rgba(180,140,255,.13)'}"><i class="dot"></i>OSPF ${W.ospf.phase}/5</span>`;
  if (!anyRip && !anyOspf) h = `<span class="chip"><i class="dot"></i>Sin protocolo de enrutamiento</span>`;
  $('#protoChip').innerHTML = h;
  $('#playBtn').textContent = UI.playing ? '⏸ Pausar' : '▶ Reanudar';
  $('#playBtn').setAttribute('aria-label', UI.playing ? 'Pausar simulación' : 'Reanudar simulación');
}
