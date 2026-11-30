import { ifUp } from '../cabling.js';
import { W } from '../world.js';
import { isLoop } from '../topology.js';
import { macOfIf } from '../cabling.js';
import { eui64LinkLocal, fmt6, net6, parse6 } from './addr.js';

// =====================================================================
// IPv6 on the routers: interface addresses, link-local, routing table (show ipv6 route).
// Interface config: iface.v6 = [{ addr: 'canonical text', len }], iface.v6on (ipv6 enable),
// iface.ripng = 'name', iface.ospf3 = { pid, area }. Global: running.v6routing (ipv6 unicast-routing).
// =====================================================================
export const has6 = i => !!(i && ((i.v6 && i.v6.length) || i.v6on));
export function linkLocal(r, ifn) { return has6(W.routers[r].running.ifaces[ifn]) && !isLoop(ifn) ? eui64LinkLocal(macOfIf(r, ifn)) : null; }
export function addrs6(r, ifn) {
  const i = W.routers[r].running.ifaces[ifn]; if (!has6(i)) return [];
  const out = (i.v6 || []).map(x => ({ a: parse6(x.addr), len: x.len }));
  const ll = linkLocal(r, ifn); if (ll != null) out.push({ a: ll, len: 64, ll: true });
  return out;
}
export function connected6(r) {
  const rows = [];
  for (const [n, i] of Object.entries(W.routers[r].running.ifaces)) {
    if (!i.v6 || !i.v6.length || !ifUp(r, n)) continue;
    for (const x of i.v6) { const a = parse6(x.addr); rows.push({ code: 'C', net: net6(a, x.len), len: x.len, iface: n, ad: 0, metric: 0 }); rows.push({ code: 'L', net: a, len: 128, iface: n, ad: 0, metric: 0 }); }
  }
  return rows;
}
const keyOf = (net, len) => net.toString(16) + '/' + len;
export function routingTable6(r) {
  const rows = connected6(r), have = new Set(rows.map(x => keyOf(x.net, x.len))), cand = new Map();
  const c = W.routers[r].running;
  if (c.v6routing && c.ripng) for (const rt of (W.ripng.routes[r] || new Map()).values()) if (rt.metric < 16) cand.set(keyOf(rt.net, rt.len), { ...rt, code: 'R', ad: 120 });
  if (c.v6routing && c.ospf3) for (const rt of (W.ospf3.routes[r] || [])) { const k = keyOf(rt.net, rt.len), o = cand.get(k); if (!o || o.ad > 110) cand.set(k, { ...rt, ad: 110 }); }
  for (const [k, rt] of cand) { if (have.has(k)) continue; const nh = rt.nh.filter(h => ifUp(r, h.iface)); if (nh.length) rows.push({ ...rt, nh }); }
  rows.sort((a, b) => (a.net < b.net ? -1 : a.net > b.net ? 1 : a.len - b.len));
  return rows;
}
export function lookup6(r, dst) {
  let best = null;
  for (const rt of routingTable6(r)) if (net6(dst, rt.len) === rt.net && (!best || rt.len > best.len)) best = rt;
  return best;
}
export const learned6 = r => routingTable6(r).filter(x => x.code !== 'C' && x.code !== 'L').length;
export const show6 = a => fmt6(a, true);
