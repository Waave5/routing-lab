import { ethPeer, hostLinkUp, hostPeer, ifUp, isRouter } from './cabling.js';
import { ip2i, maskOf, maskToLen, netOf, netStr, sameNet, validIp } from './ip.js';
import { lookup } from './routing.js';
import { W, log } from './world.js';

// =====================================================================
// Packets: IPv4 + ICMP + ARP behaviour of IOS and Windows
// =====================================================================
export function ifacesOf(dev) {
  if (isRouter(dev)) return Object.entries(W.routers[dev].running.ifaces).filter(([, i]) => i.ip).map(([n, i]) => ({ n, ip: i.ip, len: i.len }));
  const h = W.hosts[dev]; return h.ip ? [{ n: 'NIC', ip: h.ip, len: h.len }] : [];
}
export function arpResolve(dev, ifn, nextHop) {
  // returns {ok, peer, learnedNow}
  let peer;
  if (isRouter(dev)) { if (!ifUp(dev, ifn)) return { ok: false }; peer = ethPeer(dev, ifn); }
  else { if (!hostLinkUp(dev)) return { ok: false }; peer = hostPeer(dev); }
  if (!peer) return { ok: false };
  const pIf = isRouter(peer.dev) ? W.routers[peer.dev].running.ifaces[peer.port] : W.hosts[peer.dev];
  if (!pIf || pIf.ip !== nextHop) return { ok: false };
  const key = ifn + '|' + nextHop, known = !!W.arp[dev][key];
  W.arp[dev][key] = true;
  const myIp = isRouter(dev) ? W.routers[dev].running.ifaces[ifn].ip : W.hosts[dev].ip;
  W.arp[peer.dev][peer.port + '|' + myIp] = true; // the target learns the sender from the ARP request
  return { ok: true, peer, learnedNow: !known };
}
export function probe(src, dstIp, ttl, seq) {
  const ev = [];
  const mk = o => ({ id: (W.ipId++) & 0xffff, ...o });
  const srcIfs = ifacesOf(src);
  let srcIp;
  if (isRouter(src)) { const rt = lookup(src, dstIp); if (!rt) return { ev: [{ kind: 'drop', at: src, note: `${src} no tiene ruta hacia ${dstIp}.` }], result: null, local: true }; srcIp = W.routers[src].running.ifaces[rt.code === 'C' || rt.code === 'L' ? rt.iface : rt.nh[0].iface].ip; }
  else srcIp = srcIfs[0].ip;
  let pkt = mk({ src: srcIp, dst: dstIp, ttl, type: 8, code: 0, seq, role: 'request' });
  let at = src, inIf = null;
  for (let g = 0; g < 64; g++) {
    const own = ifacesOf(at).some(i => i.ip === pkt.dst);
    if (inIf !== null && own) {
      ev.push({ kind: 'deliver', at, pkt: { ...pkt }, note: `${at} recibe el paquete: ${pkt.dst} es una de sus direcciones.` });
      if (pkt.type === 8) {
        const rep = mk({ src: pkt.dst, dst: pkt.src, ttl: isRouter(at) ? 255 : 128, type: 0, code: 0, seq: pkt.seq, role: 'reply' });
        ev.push({ kind: 'gen', at, pkt: { ...rep }, note: `${at} responde con ICMP Echo Reply (TTL inicial ${rep.ttl}).` });
        pkt = rep; inIf = null; continue;
      }
      return { ev, result: pkt };
    }
    if (inIf !== null && !isRouter(at)) { ev.push({ kind: 'drop', at, pkt: { ...pkt }, note: `${at} descarta: no es para él y un PC no reenvía.` }); return { ev, result: null }; }
    let outIf, nextHop, note;
    if (!isRouter(at)) {
      const h = W.hosts[at]; outIf = 'NIC';
      if (sameNet(pkt.dst, h.ip, h.len)) { nextHop = pkt.dst; note = `${at}: ${pkt.dst} está en su propia red → entrega directa.`; }
      else {
        if (!h.gw) { ev.push({ kind: 'drop', at, pkt: { ...pkt }, note: `${at} no tiene puerta de enlace: no puede enviar fuera de ${netStr(h.ip, h.len)}/${h.len}.` }); return { ev, result: null, hostFail: at === src && pkt.role === 'request' ? 'nogw' : null }; }
        if (!sameNet(h.gw, h.ip, h.len)) { ev.push({ kind: 'drop', at, pkt: { ...pkt }, note: `${at}: la puerta de enlace ${h.gw} no está en su red ${netStr(h.ip, h.len)}/${h.len}.` }); return { ev, result: null, hostFail: at === src && pkt.role === 'request' ? 'arp' : null }; }
        nextHop = h.gw; note = `${at}: ${pkt.dst} está fuera de ${netStr(h.ip, h.len)}/${h.len} → al gateway ${h.gw}.`;
      }
    } else {
      const ttlIn = pkt.ttl;
      if (inIf !== null) {
        if (pkt.ttl <= 1) {
          ev.push({ kind: 'drop', at, pkt: { ...pkt }, note: `${at}: TTL ${ttlIn} → 0, descarta.` });
          if (pkt.type === 3 || pkt.type === 11) return { ev, result: null };
          const er = mk({ src: W.routers[at].running.ifaces[inIf].ip, dst: pkt.src, ttl: 255, type: 11, code: 0, role: 'error' });
          ev.push({ kind: 'gen', at, pkt: { ...er }, note: `${at} envía ICMP Time Exceeded (11/0).` }); pkt = er; inIf = null; continue;
        }
        pkt = { ...pkt, ttl: pkt.ttl - 1 };
      }
      const rt = lookup(at, pkt.dst);
      if (!rt) {
        ev.push({ kind: 'drop', at, pkt: { ...pkt }, note: `${at} busca ${pkt.dst} en su tabla: ninguna ruta coincide → descarta.` });
        if (inIf === null || pkt.type === 3 || pkt.type === 11) return { ev, result: null };
        const er = mk({ src: W.routers[at].running.ifaces[inIf].ip, dst: pkt.src, ttl: 255, type: 3, code: 1, role: 'error' });
        ev.push({ kind: 'gen', at, pkt: { ...er }, note: `${at} envía ICMP Destination Unreachable (3/1) a ${er.dst}.` }); pkt = er; inIf = null; continue;
      }
      outIf = rt.code === 'C' ? rt.iface : rt.nh[0].iface; nextHop = rt.code === 'C' ? pkt.dst : rt.nh[0].ip;
      const how = rt.code === 'C' ? 'conectada' : rt.code === 'R' ? `RIP [120/${rt.metric}]` : `OSPF [110/${rt.metric}]`;
      note = `${at}: coincidencia más larga ${rt.net}/${rt.len} (${how}) → sale por ${outIf}${rt.code === 'C' ? '' : ' hacia ' + nextHop}${inIf !== null ? `, TTL ${ttlIn}→${pkt.ttl}` : ''}.`;
    }
    const arp = arpResolve(at, outIf, nextHop);
    if (!arp.ok) {
      ev.push({ kind: 'drop', at, pkt: { ...pkt }, note: `${at}: ARP sin respuesta para ${nextHop} por ${outIf} (cable, puerto o dirección equivocada) → descarta.` });
      return { ev, result: null, hostFail: !isRouter(at) && at === src && pkt.role === 'request' ? 'arp' : null, arpFailAt: at };
    }
    if (arp.learnedNow && isRouter(at)) {
      ev.push({ kind: 'drop', at, pkt: { ...pkt }, note: `${at} no tenía la MAC de ${nextHop}: envía ARP Request, aprende la respuesta y descarta ESTE paquete (así lo hace IOS). El siguiente sí pasa.` });
      return { ev, result: null };
    }
    ev.push({ kind: 'hop', from: at, fromPort: outIf, to: arp.peer.dev, toPort: arp.peer.port, pkt: { ...pkt }, note });
    at = arp.peer.dev; inIf = arp.peer.port;
  }
  return { ev, result: null };
}
export function hostPing(h, dst) {
  const host = W.hosts[h], name = h === 'PC1' ? 'PC-1' : 'PC-2';
  const out = [`C:\\Users\\lab> ping ${dst}`, ''];
  if (!validIp(dst)) { out.push(`La solicitud de ping no pudo encontrar el host ${dst}. Compruebe el nombre y vuelva a intentarlo.`); return { text: out.join('\n'), trace: null, ok: 0 }; }
  if (!host.ip) { out.push('PING: error en la transmisión. Error general.', '', `(${name} no tiene dirección IPv4 configurada.)`); return { text: out.join('\n'), trace: null, ok: 0 }; }
  if (!hostLinkUp(h)) { out.push('PING: error en la transmisión. Error general.', '', '(La tarjeta de red no tiene enlace: medios desconectados.)'); return { text: out.join('\n'), trace: null, ok: 0 }; }
  out.push(`Haciendo ping a ${dst} con 32 bytes de datos:`);
  let ok = 0, first = null, unreach = false; const all = [];
  for (let s = 1; s <= 4; s++) {
    const r = probe(h, dst, 128, s); all.push(r); if (!first) first = r; const x = r.result;
    if (x && x.type === 0) { ok++; out.push(`Respuesta desde ${x.src}: bytes=32 TTL=${x.ttl}`); }
    else if (x && x.type === 3) { out.push(`Respuesta desde ${x.src}: Host de destino inaccesible.`); unreach = true; }
    else if (x && x.type === 11) out.push(`Respuesta desde ${x.src}: TTL expirado en tránsito.`);
    else if (r.hostFail === 'arp') { out.push(`Respuesta desde ${host.ip}: Host de destino inaccesible.`); unreach = true; }
    else out.push('Tiempo de espera agotado para esta solicitud.');
  }
  out.push('', `Estadísticas de ping para ${dst}:`, `    Paquetes: enviados = 4, Echo Reply recibidos = ${ok}, perdidos = ${4 - ok} (${(4 - ok) * 25}% perdidos)`);
  const shown = all.find(r => r.result && r.result.type === 0) || first;
  W.lastTrace = { src: h, dst, ev: shown.ev, all: all.map(r => r.ev) };
  log('ICMP', ok ? 'ok' : 'err', `ping ${name} → ${dst}: ${ok}/4 respuestas`);
  return { text: out.join('\n'), trace: W.lastTrace, ok, unreach };
}
export function routerPing(r, dst) {
  const out = ['Type escape sequence to abort.', `Sending 5, 100-byte ICMP Echos to ${dst}, timeout is 2 seconds:`];
  let line = '', ok = 0; const all = [];
  for (let s = 1; s <= 5; s++) {
    const p = probe(r, dst, 255, s); all.push(p.ev);
    if (p.result && p.result.type === 0) { line += '!'; ok++; } else if (p.result && p.result.type === 3) line += 'U'; else line += '.';
  }
  out.push(line, `Success rate is ${ok * 20} percent (${ok}/5)`);
  W.lastTrace = { src: r, dst, ev: all.find((e, i) => line[i] === '!') || all[0], all };
  log('ICMP', ok ? 'ok' : 'err', `${r}# ping ${dst}: ${line}`);
  return out.join('\n');
}
// traceroute / tracert: probes with TTL 1, 2, 3… (3 per hop) and read who answers.
export function traceHops(src, dst) {
  const hops = [];
  for (let ttl = 1; ttl <= 30; ttl++) {
    const ps = [];
    for (let k = 0; k < 3; k++) { const p = probe(src, dst, ttl, ttl * 3 + k); ps.push(p); }
    hops.push(ps);
    if (ps.some(p => p.result && (p.result.type === 0 || p.result.type === 3)) || ps.some(p => p.hostFail) || ps.every(p => p.local)) break;
  }
  return hops;
}
export function routerTrace(r, dst) {
  const L = ['Type escape sequence to abort.', `Tracing the route to ${dst}`, ''];
  const hops = traceHops(r, dst);
  hops.forEach((ps, i) => {
    let ip = null, parts = [];
    for (const p of ps) { const x = p.result; if (x) { if (!ip) ip = x.src; parts.push(x.type === 3 ? '!H' : `${(i % 3)} msec`); } else parts.push('*'); }
    L.push(`  ${String(i + 1).padStart(2)} ${ip ? ip + ' ' : ''}${parts.join(' ')}`);
  });
  if (hops.length >= 30 && !hops[29].some(p => p.result)) L.push('% NETLAB: 30 saltos sin respuesta (en IOS se interrumpe con Ctrl+Shift+6).');
  log('ICMP', 'info', `${r}# traceroute ${dst}: ${hops.length} salto(s)`);
  return L.join('\n');
}
export function hostTrace(h, dst) {
  const host = W.hosts[h];
  const out = [`C:\\Users\\lab> tracert ${dst}`, ''];
  if (!validIp(dst)) { out.push(`No se puede resolver el nombre de destino ${dst}.`); return out.join('\n'); }
  if (!host.ip || !hostLinkUp(h)) { out.push('Error de transmisión: error general.'); return out.join('\n'); }
  out.push(`Traza a ${dst} sobre caminos de 30 saltos como máximo`, '');
  const hops = traceHops(h, dst);
  for (let i = 0; i < hops.length; i++) {
    const ps = hops[i], n = String(i + 1).padStart(3);
    if (ps.some(p => p.hostFail)) { out.push(`${n}  ${host.ip}  informes: Host de destino inaccesible.`); break; }
    const un = ps.find(p => p.result && p.result.type === 3);
    if (un) { out.push(`${n}  ${un.result.src}  informes: Host de destino inaccesible.`); break; }
    const ans = ps.find(p => p.result);
    const cols = ps.map(p => (p.result ? '<1 ms' : '*').padStart(6)).join('  ');
    out.push(`${n}  ${cols}  ${ans ? ans.result.src : 'Tiempo de espera agotado para esta solicitud.'}`);
  }
  out.push('', 'Traza completa.');
  log('ICMP', 'info', `tracert ${h === 'PC1' ? 'PC-1' : 'PC-2'} → ${dst}: ${hops.length} salto(s)`);
  return out.join('\n');
}
export function setHost(h, ip, mask, gw) {
  const host = W.hosts[h];
  if (!validIp(ip)) return { ok: false, msg: 'La dirección IPv4 no es válida.' };
  const len = maskToLen(mask); if (len == null || len === 0) return { ok: false, msg: 'La máscara de subred no es válida.' };
  if (len < 31 && (netOf(ip, len) === ip2i(ip) || ((ip2i(ip) | ~maskOf(len)) >>> 0) === ip2i(ip))) return { ok: false, msg: 'Esa dirección es la de red o la de broadcast de su subred: no se puede asignar a un equipo.' };
  if (gw && !validIp(gw)) return { ok: false, msg: 'La puerta de enlace no es una IPv4 válida.' };
  host.ip = ip; host.len = len; host.gw = gw || null; W.arp[h] = {};
  log('PC', 'info', `${h === 'PC1' ? 'PC-1' : 'PC-2'}: IP ${ip}/${len}, gateway ${gw || '(ninguno)'}`);
  return { ok: true, msg: gw && !sameNet(gw, ip, len) ? 'Guardado, pero la puerta de enlace no está en la misma red que el PC.' : 'Configuración guardada.' };
}
