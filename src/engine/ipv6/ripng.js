import { ethPeer, ifUp, isRouter } from '../cabling.js';
import { ROUTERS, isLoop, longIf } from '../topology.js';
import { W, log } from '../world.js';
import { connected6, linkLocal, show6 } from './route6.js';

// =====================================================================
// RIPng (Guía 4, RFC 2080): distance vector for IPv6, UDP 521, multicast FF02::9.
// Enabled per interface ("ipv6 rip <name> enable"); the name is local to the router.
// IOS advertises its connected prefixes with metric 1 and adds 1 on receipt, so a
// neighbour's LAN shows [120/2] and the next one [120/3] (as in the guide's output).
// Synchronous 30 s rounds, split horizon on.
// =====================================================================
export function ripngOn(r, ifn) {
  const c = W.routers[r].running, i = c.ifaces[ifn];
  return !!(c.v6routing && c.ripng && i && i.ripng === c.ripng.name && i.v6 && i.v6.length && ifUp(r, ifn) && !isLoop(ifn));
}
const k6 = (net, len) => net.toString(16) + '/' + len;
function advertise(r, ifn) {
  const out = new Map();
  for (const x of connected6(r)) if (x.code === 'C' && ripngOn(r, x.iface)) out.set(k6(x.net, x.len), { net: x.net, len: x.len, metric: 1 });
  for (const rt of W.ripng.routes[r].values()) {
    if (rt.metric >= 16 || rt.nh.some(h => h.iface === ifn)) continue;           // split horizon
    const k = k6(rt.net, rt.len), o = out.get(k); if (!o || rt.metric < o.metric) out.set(k, { net: rt.net, len: rt.len, metric: rt.metric });
  }
  return [...out.values()];
}
export function ripngRound() {
  const R = W.ripng; R.round++;
  const ads = [];
  for (const r of ROUTERS) {
    const c = W.routers[r].running; if (!c.ripng || !c.v6routing) continue;
    for (const ifn of Object.keys(c.ifaces)) {
      if (!ripngOn(r, ifn)) continue;
      const p = ethPeer(r, ifn); if (!p || !isRouter(p.dev)) continue;
      ads.push({ from: r, fromIf: ifn, fromLL: linkLocal(r, ifn), to: p.dev, toIf: p.port, entries: advertise(r, ifn) });
    }
  }
  let changes = 0; const heard = {};
  for (const ad of ads) {
    W.events.push({ type: 'rip', from: ad.from, port: ad.fromIf });
    if (!ripngOn(ad.to, ad.toIf)) { log('RIPng', 'warn', `${ad.to} descarta la actualización RIPng de ${ad.from} por ${ad.toIf}: esa interfaz no tiene «ipv6 rip <nombre> enable» (o falta ipv6 unicast-routing).`); continue; }
    const routes = R.routes[ad.to], conn = connected6(ad.to);
    const set = heard[ad.to + '|' + ad.fromLL] = new Set();
    for (const e of ad.entries) {
      const k = k6(e.net, e.len), m = Math.min(e.metric + 1, 16); set.add(k);
      if (conn.some(x => x.code === 'C' && x.net === e.net && x.len === e.len)) continue;
      const cur = routes.get(k), hop = { ip: ad.fromLL, iface: ad.toIf, via: ad.from };
      if (!cur) { if (m < 16) { routes.set(k, { net: e.net, len: e.len, metric: m, nh: [hop], t: W.time }); changes++; log('RIPng', 'ok', `${ad.to} aprende ${show6(e.net)}/${e.len} vía ${ad.from} (${show6(ad.fromLL)}), métrica ${m}.`); } continue; }
      const same = cur.nh.find(h => h.ip === ad.fromLL);
      if (same) { if (m !== cur.metric) { cur.metric = m; changes++; } cur.t = W.time; if (m >= 16) { routes.delete(k); changes++; } continue; }
      if (m < cur.metric) { cur.metric = m; cur.nh = [hop]; cur.t = W.time; changes++; }
      else if (m === cur.metric && m < 16) { cur.nh.push(hop); changes++; }
    }
  }
  for (const r of ROUTERS) for (const [k, rt] of [...W.ripng.routes[r]]) {
    const keep = rt.nh.filter(h => ifUp(r, h.iface) && (heard[r + '|' + h.ip] || new Set()).has(k));
    if (keep.length !== rt.nh.length) { changes++; if (!keep.length) { W.ripng.routes[r].delete(k); log('RIPng', 'warn', `${r}: ${show6(rt.net)}/${rt.len} ya no se anuncia → ruta eliminada.`); } else rt.nh = keep; }
  }
  if (ads.length) log('RIPng', changes ? 'info' : 'muted', `── Ronda RIPng ${R.round} (t=${W.time}s): ${ads.length} Response a FF02::9, UDP 521${changes ? `, ${changes} cambio(s)` : ', sin cambios'}.`);
  R.converged = changes === 0;
}
export function ripngPurge() {
  for (const r of ROUTERS) {
    const c = W.routers[r].running;
    if (!c.ripng || !c.v6routing) { W.ripng.routes[r].clear(); continue; }
    for (const [k, rt] of [...W.ripng.routes[r]]) { const keep = rt.nh.filter(h => ripngOn(r, h.iface)); if (!keep.length) W.ripng.routes[r].delete(k); else rt.nh = keep; }
  }
}
export const ripngActive = () => ROUTERS.some(r => W.routers[r].running.ripng && W.routers[r].running.v6routing);
export const ripngIfaces = r => Object.keys(W.routers[r].running.ifaces).filter(n => W.routers[r].running.ifaces[n].ripng && W.routers[r].running.ripng && W.routers[r].running.ifaces[n].ripng === W.routers[r].running.ripng.name).map(longIf);
