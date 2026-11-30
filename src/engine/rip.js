import { ethPeer, ifUp, isRouter } from './cabling.js';
import { classfulLen, ip2i, majorOf, netStr, sameNet } from './ip.js';
import { connected } from './routing.js';
import { ROUTERS, isLoop, longIf } from './topology.js';
import { W, emit, log } from './world.js';

// =====================================================================
// RIP (v1 default; "version 2" changes what is sent/accepted)
// Synchronous 30 s rounds = distributed Bellman-Ford.
// =====================================================================
export function ripOn(r, ifn) {
  const c = W.routers[r].running, i = c.ifaces[ifn];
  return !!(c.rip && i && i.ip && ifUp(r, ifn) && c.rip.nets.includes(majorOf(i.ip)));
}
export const ripSendV = r => W.routers[r].running.rip.version || 1;
export const ripAccepts = (r, v) => { const ver = W.routers[r].running.rip.version; return ver == null ? true : ver === v; };
export function ripAdvertise(r, ifn) {
  const cfg = W.routers[r].running, out = cfg.ifaces[ifn], outMajor = majorOf(out.ip), outNet = netStr(out.ip, out.len);
  const cands = [];
  for (const [n, i] of Object.entries(cfg.ifaces)) {
    if (!ripOn(r, n)) continue;
    const net = netStr(i.ip, i.len);
    if (net === outNet && i.len === out.len) continue;
    cands.push({ net, len: i.len, metric: 0 });
  }
  for (const rt of W.rip.routes[r].values()) {
    if (rt.metric >= 16) continue;
    if (rt.nh.some(h => h.iface === ifn)) continue; // split horizon (IOS default)
    cands.push({ net: rt.net, len: rt.len, metric: rt.metric });
  }
  const v = ripSendV(r), map = new Map();
  for (const c of cands) {
    let net, len;
    if (majorOf(c.net) === outMajor) { if (v === 1 && c.len !== out.len) continue; net = c.net; len = c.len; }
    else { net = majorOf(c.net); len = classfulLen(c.net); }           // classful summary at the major-network boundary
    const k = net + '/' + len, prev = map.get(k);
    if (!prev || c.metric < prev.metric) map.set(k, { net, len: v === 2 ? len : null, metric: c.metric });
  }
  return [...map.values()].sort((a, b) => ip2i(a.net) - ip2i(b.net));
}
export function ripSnap() { const o = {}; for (const r of ROUTERS) { o[r] = {}; for (const [k, v] of W.rip.routes[r]) o[r][k] = { m: v.metric, nh: v.nh.map(h => h.ip).join(',') }; } return o; }
export function ripProcess(r, ifn, fromIp, from, e, set) {
  const ifc = W.routers[r].running.ifaces[ifn];
  const same = majorOf(e.net) === majorOf(ifc.ip);
  const len = e.len != null ? e.len : (same ? ifc.len : classfulLen(e.net));
  const key = e.net + '/' + len; set.add(key);
  const m = Math.min(e.metric + 1, 16);
  const f = `1 + ${e.metric} = ${m >= 16 ? '16 (∞)' : m}`;
  const conn = connected(r);
  if (conn.some(c => c.code === 'C' && c.net === e.net && c.len === len)) { log('RIP', 'muted', `${r} ignora ${key} de ${from}: ya es una red conectada (DA 0).`); return; }
  if (e.len == null && !same && conn.some(c => c.code === 'C' && majorOf(c.net) === e.net)) { log('RIP', 'warn', `${r} ignora ${key} de ${from}: RIPv1 es classful y ${r} ya tiene una subred de ${e.net} conectada.`); return; }
  const routes = W.rip.routes[r], cur = routes.get(key), hop = { ip: fromIp, iface: ifn, via: from };
  if (!cur) { if (m < 16) { routes.set(key, { net: e.net, len, metric: m, nh: [hop], t: W.time }); log('RIP', 'ok', `${r} aprende ${key} vía ${from} (${fromIp}): d = ${f} < * → ruta nueva.`); } return; }
  const idx = cur.nh.findIndex(h => h.ip === fromIp);
  if (idx >= 0) {
    if (m === cur.metric) { cur.t = W.time; return; }
    if (m < cur.metric) { log('RIP', 'ok', `${r} mejora ${key}: ${f} < ${cur.metric}.`); cur.metric = m; cur.nh = [hop]; cur.t = W.time; return; }
    if (cur.nh.length > 1) { cur.nh.splice(idx, 1); return; }
    if (m >= 16) { routes.delete(key); log('RIP', 'warn', `${r}: ${from} anuncia ${key} como inalcanzable (16) → ruta eliminada.`); return; }
    log('RIP', 'warn', `${r}: ${key} empeora a ${m}; se acepta porque viene de su siguiente salto actual (${from}).`); cur.metric = m; cur.t = W.time; return;
  }
  if (m < cur.metric) { log('RIP', 'ok', `${r} cambia ${key} a vía ${from}: ${f} < ${cur.metric}.`); cur.metric = m; cur.nh = [hop]; cur.t = W.time; return; }
  if (m === cur.metric && m < 16) { cur.nh.push(hop); cur.nh.sort((a, b) => ip2i(a.ip) - ip2i(b.ip)); log('RIP', 'ok', `${r}: ${key} también vía ${from}, mismo costo ${m}.`); return; }
  log('RIP', 'muted', `${r} descarta ${key} vía ${from}: ${f} ≥ ${cur.metric}.`);
}
export const dbg = r => !!(W.routers[r].debug && W.routers[r].debug.rip);
export function ripRound() {
  W.rip.round++; const R = W.rip.round;
  const before = ripSnap(), ads = [];
  for (const r of ROUTERS) {
    const cfg = W.routers[r].running; if (!cfg.rip) continue;
    for (const ifn of Object.keys(cfg.ifaces)) {
      if (isLoop(ifn) || !ripOn(r, ifn)) continue;
      const v = ripSendV(r), entries = ripAdvertise(r, ifn);
      if (dbg(r)) emit(r, `RIP: sending v${v} update to ${v === 1 ? '255.255.255.255' : '224.0.0.9'} via ${longIf(ifn)} (${cfg.ifaces[ifn].ip})\nRIP: build update entries` + entries.map(e => v === 1 ? `\n      network ${e.net} metric ${e.metric + 1}` : `\n      ${e.net}/${e.len} via 0.0.0.0, metric ${e.metric + 1}, tag 0`).join(''));
      const p = ethPeer(r, ifn); if (!p || !isRouter(p.dev)) continue;
      ads.push({ from: r, fromIf: ifn, fromIp: cfg.ifaces[ifn].ip, to: p.dev, toIf: p.port, v, entries });
    }
  }
  const quiet = W.rip.converged; // once converged, periodic updates go to the detailed log only
  log('RIP', quiet ? 'muted' : 'info', `── Ronda ${R} (t=${W.time}s): ${ads.length} RIP Response, UDP 520`);
  const heard = {}; W.rip.lastAds = {};
  for (const ad of ads) {
    W.events.push({ type: 'rip', from: ad.from, port: ad.fromIf });
    const tcfg = W.routers[ad.to].running;
    if (!tcfg.rip) { log('RIP', 'muted', `${ad.to} no ejecuta RIP: descarta lo que llega de ${ad.from}.`); continue; }
    if (!ripOn(ad.to, ad.toIf)) { log('RIP', 'warn', `${ad.to} descarta la actualización de ${ad.from} por ${ad.toIf}: ninguna sentencia network de RIP cubre esa interfaz.`); continue; }
    if (!ripAccepts(ad.to, ad.v)) { if (dbg(ad.to)) emit(ad.to, `RIP: ignored v${ad.v} packet from ${ad.fromIp} (illegal version)`); log('RIP', 'warn', `${ad.to} ignora la actualización RIPv${ad.v} de ${ad.from}: está configurado con "version ${tcfg.rip.version}" y solo acepta RIPv${tcfg.rip.version}.`); continue; }
    if (ad.fromIp === tcfg.ifaces[ad.toIf].ip) { log('RIP', 'err', `${ad.to} descarta la actualización de ${ad.from}: viene de ${ad.fromIp}, que es su propia dirección (IP duplicada en el enlace).`); continue; }
    if (!sameNet(ad.fromIp, tcfg.ifaces[ad.toIf].ip, tcfg.ifaces[ad.toIf].len)) { log('RIP', 'warn', `${ad.to} ignora la actualización de ${ad.from} (${ad.fromIp}): el origen no está en la subred de su interfaz ${ad.toIf}.`); continue; }
    const set = new Set(); heard[ad.to + '|' + ad.fromIp] = set;
    (W.rip.lastAds[ad.to] = W.rip.lastAds[ad.to] || []).push(ad);
    log('RIP', quiet ? 'muted' : 'info', `${ad.from} → ${ad.to} (v${ad.v}, ${ad.v === 1 ? '255.255.255.255' : '224.0.0.9'}): {${ad.entries.map(e => `${e.net}${e.len != null ? '/' + e.len : ''}: ${e.metric}`).join(', ') || 'vacío'}}`);
    if (dbg(ad.to)) emit(ad.to, `RIP: received v${ad.v} update from ${ad.fromIp} on ${longIf(ad.toIf)}` + ad.entries.map(e => `\n      ${e.net}${ad.v === 2 ? '/' + e.len + ' via 0.0.0.0' : ''} in ${e.metric + 1} hops`).join(''));
    for (const e of ad.entries) ripProcess(ad.to, ad.toIf, ad.fromIp, ad.from, e, set);
  }
  for (const r of ROUTERS) for (const [k, rt] of [...W.rip.routes[r]]) {
    const keep = rt.nh.filter(h => { const s = heard[r + '|' + h.ip]; return s && s.has(k); });
    for (const h of rt.nh.filter(x => !keep.includes(x))) log('RIP', 'warn', `${r}: ${h.via} ya no anuncia ${k} → ruta inválida (en IOS: actualización con métrica 16 o vence el temporizador invalid de 180 s).`);
    if (!keep.length) W.rip.routes[r].delete(k); else rt.nh = keep;
  }
  const after = ripSnap(); let changes = 0; W.rip.delta = {};
  for (const r of ROUTERS) {
    W.rip.delta[r] = {};
    for (const k of new Set([...Object.keys(before[r]), ...Object.keys(after[r])])) {
      const a = before[r][k], b = after[r][k];
      const st = !a ? 'new' : !b ? 'lost' : a.m !== b.m ? (b.m < a.m ? 'better' : 'worse') : a.nh !== b.nh ? 'better' : 'same';
      if (st !== 'same') changes++;
      W.rip.delta[r][k] = st;
    }
  }
  W.rip.converged = changes === 0;
  if (changes || !quiet) log('RIP', changes ? 'info' : 'ok', changes ? `Ronda ${R}: ${changes} cambio(s) en las tablas.` : `Ronda ${R}: ninguna tabla cambió → RIP convergió.`);
}
export function purgeDown() {
  for (const r of ROUTERS) {
    if (!W.routers[r].running.rip) { W.rip.routes[r].clear(); continue; }
    for (const [k, rt] of [...W.rip.routes[r]]) {
      const keep = rt.nh.filter(h => ifUp(r, h.iface));
      if (!keep.length) { W.rip.routes[r].delete(k); log('RIP', 'warn', `${r} elimina ${k}: su interfaz de salida ya no está up/up.`); }
      else rt.nh = keep;
    }
  }
}
