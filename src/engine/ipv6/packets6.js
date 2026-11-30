import { ethPeers, hostLinkUp, hostPeers, ifUp, isRouter, macOfHost } from '../cabling.js';
import { pcName } from '../topology.js';
import { W, log } from '../world.js';
import { eui64LinkLocal, fmt6, isLinkLocal, net6, parse6, sameNet6 } from './addr.js';
import { addrs6, lookup6 } from './route6.js';

// =====================================================================
// IPv6 forwarding + ICMPv6 + Neighbor Discovery (Guía 4, Topología 2).
// A PC: host.v6 = { addr, len, gw } (strings). Routers forward IPv6 only with "ipv6 unicast-routing".
// =====================================================================
// Router Advertisements: a router with "ipv6 unicast-routing" advertises itself (link-local) and
// the /64 prefixes of the LAN interface. Windows uses it as default gateway when none is typed,
// and builds an address from the prefix (SLAAC) when it has no static one.
export function raOf(h) {
  if (!hostLinkUp(h)) return null;
  const p = hostPeers(h).find(q => { const c = W.routers[q.dev] && W.routers[q.dev].running, i = c && c.ifaces[q.port]; return c && c.v6routing && i && i.v6 && i.v6.length; });
  if (!p) return null;
  const i = W.routers[p.dev].running.ifaces[p.port];
  const ll = addrs6(p.dev, p.port).find(x => x.ll);
  return { gw: ll.a, prefixes: i.v6.filter(x => x.len === 64).map(x => net6(parse6(x.addr), 64)), router: p.dev };
}
const slaacIid = h => { let x = 0x9a3c5e71n; for (const ch of h + macOfHost(h)) x = (x * 1103515245n + BigInt(ch.charCodeAt(0))) & 0xffffffffffffffffn; return x | 0x0200000000000000n; };
// What Windows actually uses: what was typed, completed by what the router advertises.
export function effV6(h) {
  const v = W.hosts[h].v6 || {}, ra = raOf(h);
  const addr = v.addr ? parse6(v.addr) : ra && ra.prefixes.length ? ra.prefixes[0] | (slaacIid(h) & ((1n << 64n) - 1n)) : null;
  const gw = v.gw ? parse6(v.gw) : ra ? ra.gw : null;
  return { addr, len: v.addr ? v.len : 64, gw, auto: !v.addr && addr != null, raGw: !v.gw && gw != null };
}
const hostAddrs = h => { const e = effV6(h); const out = [{ a: eui64LinkLocal(macOfHost(h)), len: 64, ll: true }]; if (e.addr != null) out.push({ a: e.addr, len: e.len }); return out; };
const owns = (dev, port, a) => (isRouter(dev) ? (port ? addrs6(dev, port) : Object.keys(W.routers[dev].running.ifaces).flatMap(n => addrs6(dev, n).filter(x => !x.ll || n === port))) : hostAddrs(dev)).some(x => x.a === a);
const ownsAny = (dev, a) => isRouter(dev) ? Object.keys(W.routers[dev].running.ifaces).some(n => addrs6(dev, n).some(x => x.a === a)) : hostAddrs(dev).some(x => x.a === a);
const s6 = a => fmt6(a, true);

// Neighbor Discovery: who answers a Neighbor Solicitation for `target` on this link?
function nd(dev, ifn, target) {
  let peers;
  if (isRouter(dev)) { if (!ifUp(dev, ifn)) return null; peers = ethPeers(dev, ifn); }
  else { if (!hostLinkUp(dev)) return null; peers = hostPeers(dev); }
  return peers.find(p => owns(p.dev, isRouter(p.dev) ? p.port : null, target)) || null;
}
function srcAddr(dev, dst) {
  if (!isRouter(dev)) { if (isLinkLocal(dst)) return eui64LinkLocal(macOfHost(dev)); return effV6(dev).addr; }
  const rt = lookup6(dev, dst); if (!rt) return null;
  const ifn = rt.code === 'C' || rt.code === 'L' ? rt.iface : rt.nh[0].iface;
  const g = addrs6(dev, ifn).find(x => !x.ll); return g ? g.a : null;
}
export function probe6(src, dst, hops) {
  const ev = [], sa = srcAddr(src, dst);
  if (sa == null) return { ev: [{ kind: 'drop', at: src, note: `${src} no tiene ruta IPv6 hacia ${s6(dst)}.` }], result: null, noRoute: true };
  if (ownsAny(src, dst)) return { ev: [{ kind: 'deliver', at: src, note: `${s6(dst)} es una dirección del propio ${src}.` }], result: { type: 129, src: dst } };
  let pkt = { src: sa, dst, hl: hops, type: 128, role: 'request' }, at = src, inIf = null, lastIn = null;
  for (let g = 0; g < 64; g++) {
    if (inIf !== null && ownsAny(at, pkt.dst)) {
      ev.push({ kind: 'deliver', at, pkt: { ...pkt }, note: `${at} recibe el paquete: ${s6(pkt.dst)} es una de sus direcciones.` });
      if (pkt.type === 128) { lastIn = inIf; pkt = { src: pkt.dst, dst: pkt.src, hl: isRouter(at) ? 64 : 128, type: 129, role: 'reply' }; ev.push({ kind: 'gen', at, pkt: { ...pkt }, note: `${at} responde con ICMPv6 Echo Reply (tipo 129).` }); inIf = null; continue; }
      if (at !== src) { ev.push({ kind: 'drop', at, note: `${at} recibe una respuesta que no esperaba: para ${src} el paquete se perdió.` }); return { ev, result: null }; }
      return { ev, result: pkt };
    }
    if (inIf !== null && !isRouter(at)) { ev.push({ kind: 'drop', at, note: `${at} descarta: no es para él y un PC no reenvía.` }); return { ev, result: null }; }
    let outIf, nh, note;
    if (!isRouter(at)) {
      const v = effV6(at); outIf = 'NIC';
      if (isLinkLocal(pkt.dst) || sameNet6(pkt.dst, v.addr, v.len)) { nh = pkt.dst; note = `${at}: ${s6(pkt.dst)} está en su enlace → entrega directa.`; }
      else {
        if (v.gw == null) { ev.push({ kind: 'drop', at, note: `${at} no tiene puerta de enlace IPv6 (ni escrita, ni aprendida por Router Advertisement).` }); return { ev, result: null, hostFail: at === src && pkt.role === 'request' ? 'nogw' : null }; }
        nh = v.gw; note = `${at}: ${s6(pkt.dst)} está fuera de su prefijo → a la puerta de enlace ${s6(nh)}${v.raGw ? ' (aprendida por Router Advertisement)' : ''}.`;
      }
    } else {
      const c = W.routers[at].running;
      if (inIf !== null) {
        if (!c.v6routing) { ev.push({ kind: 'drop', at, pkt: { ...pkt }, note: `${at} descarta: sin «ipv6 unicast-routing» un router Cisco no reenvía paquetes IPv6 (se comporta como un host).` }); return { ev, result: null }; }
        if (pkt.hl <= 1) {
          ev.push({ kind: 'drop', at, note: `${at}: Hop Limit llega a 0, descarta.` });
          if (pkt.type !== 128) return { ev, result: null };
          const back = addrs6(at, inIf).find(x => !x.ll); if (!back) return { ev, result: null };
          pkt = { src: back.a, dst: pkt.src, hl: 64, type: 3, role: 'error' }; ev.push({ kind: 'gen', at, note: `${at} envía ICMPv6 Time Exceeded (tipo 3).` }); inIf = null; continue;
        }
        pkt = { ...pkt, hl: pkt.hl - 1 };
      }
      // link-local traffic never leaves its link: answer out of the interface the request came in on
      const rt = isLinkLocal(pkt.dst) && lastIn ? { code: 'C', iface: lastIn, net: pkt.dst, len: 128 } : lookup6(at, pkt.dst);
      if (!rt) {
        ev.push({ kind: 'drop', at, pkt: { ...pkt }, note: `${at} busca ${s6(pkt.dst)} en su tabla IPv6: ninguna ruta coincide → descarta.` });
        if (inIf === null || pkt.type !== 128) return { ev, result: null, noRoute: inIf === null };
        const back = addrs6(at, inIf).find(x => !x.ll); if (!back) return { ev, result: null };
        pkt = { src: back.a, dst: pkt.src, hl: 64, type: 1, role: 'error' }; ev.push({ kind: 'gen', at, note: `${at} envía ICMPv6 Destination Unreachable (tipo 1, código 0: no hay ruta).` }); inIf = null; continue;
      }
      outIf = rt.code === 'C' || rt.code === 'L' ? rt.iface : rt.nh[0].iface; nh = rt.code === 'C' ? pkt.dst : rt.nh[0].ip;
      note = `${at}: coincidencia más larga ${s6(rt.net)}/${rt.len} (${rt.code === 'C' ? 'conectada' : rt.code === 'R' ? `RIPng [120/${rt.metric}]` : `OSPFv3 [110/${rt.metric}]`}) → sale por ${outIf}${rt.code === 'C' ? '' : ' hacia ' + s6(nh)}.`;
    }
    const peer = nd(at, outIf, nh);
    if (!peer) {
      ev.push({ kind: 'drop', at, note: `${at}: nadie responde al Neighbor Solicitation por ${s6(nh)} en ${outIf} (cable, puerto o dirección equivocada) → descarta.` });
      return { ev, result: null, hostFail: !isRouter(at) && at === src && pkt.role === 'request' ? 'nd' : null };
    }
    ev.push({ kind: 'hop', from: at, fromPort: outIf, to: peer.dev, toPort: peer.port, pkt: { ...pkt }, note });
    at = peer.dev; inIf = peer.port;
  }
  return { ev, result: null };
}
// Windows accepts a zone index after a link-local address: fe80::1%11
export const stripZone = s => String(s || '').replace(/%\d+$/, '');
export function hostPing6(h, dstText) {
  const host = W.hosts[h], name = pcName(h), dst = parse6(stripZone(dstText)), lc = a => fmt6(a, false);
  const out = [`C:\\Users\\lab> ping ${dstText}`, ''];
  const stats = (got, t) => { out.push('', `Estadísticas de ping para ${lc(dst)}:`, `    Paquetes: enviados = 4, recibidos = ${got}, perdidos = ${4 - got}`, `    (${(4 - got) * 25}% perdidos),`); if (t != null) out.push('Tiempos aproximados de ida y vuelta en milisegundos:', `    Mínimo = ${t}ms, Máximo = ${t}ms, Media = ${t}ms`); };
  const ev6 = effV6(h);
  if (dst === 1n || (ev6.addr != null && dst === ev6.addr && hostLinkUp(h))) {   // ::1 and the PC's own address never leave the PC
    out.push(`Haciendo ping a ${lc(dst)} con 32 bytes de datos:`); for (let i = 0; i < 4; i++) out.push(`Respuesta desde ${lc(dst)}: tiempo<1m`); stats(4, 0);
    return { text: out.join('\n'), ok: 4, trace: null };
  }
  if (ev6.addr == null || !hostLinkUp(h)) {
    out.push(`Haciendo ping a ${lc(dst)} con 32 bytes de datos:`); for (let i = 0; i < 4; i++) out.push('PING: error en la transmisión. Error general.'); stats(0);
    out.push('', !hostLinkUp(h) ? '(La tarjeta de red no tiene enlace: medios desconectados.)' : `(${name} no tiene dirección IPv6 configurada.)`);
    return { text: out.join('\n'), ok: 0, trace: null };
  }
  out.push(`Haciendo ping a ${lc(dst)} con 32 bytes de datos:`);
  if (!sameNet6(dst, ev6.addr, ev6.len) && ev6.gw == null && !isLinkLocal(dst)) { for (let i = 0; i < 4; i++) out.push('PING: error en la transmisión. Error general.'); stats(0); out.push('', `(${name} no tiene puerta de enlace IPv6.)`); return { text: out.join('\n'), ok: 0, trace: null }; }
  let ok = 0, got = 0; const all = [];
  for (let s = 0; s < 4; s++) {
    const r = probe6(h, dst, 128); all.push(r); const x = r.result;
    if (x && x.type === 129) { ok++; got++; out.push(`Respuesta desde ${lc(dst)}: tiempo${r.ev.length <= 1 ? '<1m' : '=1ms'}`); }
    else if (x && x.type === 1) { got++; out.push(`Respuesta desde ${lc(x.src)}: Red de destino inaccesible.`); }
    else if (x && x.type === 3) { got++; out.push(`Respuesta desde ${lc(x.src)}: TTL expirado en tránsito.`); }
    else if (r.hostFail === 'nd') { got++; out.push(`Respuesta desde ${lc(ev6.addr)}: Host de destino inaccesible.`); }
    else out.push('Tiempo de espera agotado para esta solicitud.');
  }
  stats(got, ok ? (all[0].ev.length <= 1 ? 0 : 1) : null);
  const shown = all.find(r => r.result && r.result.type === 129) || all[0];
  W.lastTrace = { src: h, dst: lc(dst), ev: shown.ev, all: all.map(r => r.ev) };
  log('ICMPv6', ok ? 'ok' : 'err', `ping ${name} → ${lc(dst)}: ${ok}/4 respuestas de eco`);
  return { text: out.join('\n'), ok, trace: W.lastTrace };
}
export function routerPing6(r, dstText) {
  const dst = parse6(dstText), out = ['Type escape sequence to abort.', `Sending 5, 100-byte ICMP Echos to ${s6(dst)}, timeout is 2 seconds:`];
  const first = probe6(r, dst, 64);
  if (first.noRoute) { out.push('% No valid route for destination', 'Success rate is 0 percent (0/1)'); log('ICMPv6', 'err', `${r}# ping ${s6(dst)}: sin ruta`); return out.join('\n'); }
  let line = '', ok = 0; const all = [first];
  for (let s = 0; s < 5; s++) { const p = s ? probe6(r, dst, 64) : first; if (s) all.push(p); if (p.result && p.result.type === 129) { line += '!'; ok++; } else if (p.result && p.result.type === 1) line += 'U'; else line += '.'; }
  out.push(line, `Success rate is ${ok * 20} percent (${ok}/5)${ok ? ', round-trip min/avg/max = 0/0/1 ms' : ''}`);
  W.lastTrace = { src: r, dst: s6(dst), ev: (all.find(p => p.result && p.result.type === 129) || all[0]).ev, all: all.map(p => p.ev) };
  log('ICMPv6', ok ? 'ok' : 'err', `${r}# ping ${s6(dst)}: ${line}`);
  return out.join('\n');
}
function hops6(src, dst) {
  const hops = [];
  for (let hl = 1; hl <= 30; hl++) {
    const ps = [0, 1, 2].map(() => probe6(src, dst, hl)); hops.push(ps);
    if (ps.some(p => p.result && (p.result.type === 129 || p.result.type === 1)) || ps.some(p => p.hostFail || p.noRoute)) break;
  }
  return hops;
}
export function routerTrace6(r, dstText) {
  const dst = parse6(dstText), L = ['Type escape sequence to abort.', `Tracing the route to ${s6(dst)}`, ''];
  hops6(r, dst).forEach((ps, i) => { const x = ps.find(p => p.result); L.push(`  ${String(i + 1).padStart(2)} ${x ? s6(x.result.src) + ' ' : ''}${ps.map(p => p.result ? (p.result.type === 1 ? '!N' : '0 msec') : '*').join(' ')}`); });
  return L.join('\n');
}
export function hostTrace6(h, dstText) {
  const dst = parse6(stripZone(dstText)), host = W.hosts[h], lc = a => fmt6(a, false);
  const out = [`C:\\Users\\lab> tracert ${dstText}`, '', `Traza a ${lc(dst)} sobre caminos de 30 saltos como máximo`, ''];
  const ev6 = effV6(h);
  if (ev6.addr == null || !hostLinkUp(h) || (ev6.gw == null && !sameNet6(dst, ev6.addr, ev6.len) && !isLinkLocal(dst))) { out.push('  1     Error de transmisión: error general.', '', 'Traza completa.'); return out.join('\n'); }
  for (const [i, ps] of hops6(h, dst).entries()) {
    const n = String(i + 1).padStart(3);
    if (ps.some(p => p.hostFail)) { out.push(`${n}  ${lc(ev6.addr)}  informes: Host de destino inaccesible.`); break; }
    const un = ps.find(p => p.result && p.result.type === 1); if (un) { out.push(`${n}  ${lc(un.result.src)}  informes: Red de destino inaccesible.`); break; }
    const ans = ps.find(p => p.result);
    out.push(`${n}  ${ps.map(p => (p.result ? '<1 ms' : '*').padStart(6)).join('  ')}  ${ans ? lc(ans.result.src) : 'Tiempo de espera agotado para esta solicitud.'}`);
  }
  out.push('', 'Traza completa.');
  return out.join('\n');
}
export function setHost6(h, addrText, lenText, gwText) {
  const host = W.hosts[h], a = parse6(addrText || ''), len = +lenText;
  if (!addrText && !gwText) { host.v6 = null; log('PC', 'info', `${pcName(h)}: IPv6 automática (se configura con el Router Advertisement)`); return { ok: true, msg: 'IPv6 automática: la dirección y la puerta de enlace se toman del Router Advertisement del router, si lo hay.' }; }
  if (a == null) return { ok: false, msg: 'La dirección IPv6 no es válida (déjala vacía para configuración automática).' };
  if (!(len >= 1 && len <= 128)) return { ok: false, msg: 'La longitud del prefijo de subred debe estar entre 1 y 128.' };
  let gw = null; if (gwText) { gw = parse6(gwText); if (gw == null) return { ok: false, msg: 'La puerta de enlace IPv6 no es válida.' }; }
  host.v6 = { addr: fmt6(a, true), len, gw: gw == null ? null : fmt6(gw, true) };
  log('PC', 'info', `${pcName(h)}: IPv6 ${fmt6(a, false)}/${len}, puerta de enlace ${gw == null ? '(ninguna)' : fmt6(gw, false)}`);
  return { ok: true, msg: gw != null && !isLinkLocal(gw) && !sameNet6(gw, a, len) ? 'Guardado. Aviso: la puerta de enlace no está en el mismo prefijo que la dirección.' : 'Configuración guardada.' };
}
export const hostLL = h => eui64LinkLocal(macOfHost(h));
export { net6 };

// Router ping to a link-local address: IOS asks for the output interface, then only that link is tried.
export function linkPing6(r, dstText, ifn) {
  const dst = parse6(dstText), out = ['Type escape sequence to abort.', `Sending 5, 100-byte ICMP Echos to ${s6(dst)}, timeout is 2 seconds:`];
  const peer = nd(r, ifn, dst), ok = !!peer;
  out.push(ok ? '!!!!!' : '.....', `Success rate is ${ok ? 100 : 0} percent (${ok ? 5 : 0}/5)${ok ? ', round-trip min/avg/max = 0/0/1 ms' : ''}`);
  log('ICMPv6', ok ? 'ok' : 'err', `${r}# ping ${s6(dst)} por ${ifn}: ${ok ? '!!!!!' : '.....'}`);
  return out.join('\n');
}
