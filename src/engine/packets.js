import { dupScan, ethPeers, hostDup, hostLinkUp, hostPeers, ifUp, isRouter, macOfHost, macOfIf } from './cabling.js';
import { i2ip, ip2i, maskOf, maskToLen, netOf, netStr, sameNet, validIp } from './ip.js';
import { lookup } from './routing.js';
import { pcName } from './topology.js';
import { W, log } from './world.js';

// =====================================================================
// Packets: IPv4 + ICMP + ARP behaviour of IOS and Windows
// =====================================================================
export function ifacesOf(dev) {
  if (isRouter(dev)) return Object.entries(W.routers[dev].running.ifaces).filter(([, i]) => i.ip).map(([n, i]) => ({ n, ip: i.ip, len: i.len }));
  const h = W.hosts[dev]; return h.ip ? [{ n: 'NIC', ip: h.ip, len: h.len }] : [];
}
export function arpResolve(dev, ifn, nextHop) {
  // returns {ok, peer, learnedNow, proxied}. The ARP Request is a broadcast: it reaches every live
  // device of the LAN (through the switch, only the ports of the same VLAN).
  let peers;
  if (isRouter(dev)) { if (!ifUp(dev, ifn)) return { ok: false }; peers = ethPeers(dev, ifn); }
  else { if (!hostLinkUp(dev)) return { ok: false }; peers = hostPeers(dev); }
  const myIp = isRouter(dev) ? W.routers[dev].running.ifaces[ifn].ip : W.hosts[dev].ip;
  const ifOf = p => isRouter(p.dev) ? W.routers[p.dev].running.ifaces[p.port] : W.hosts[p.dev];
  // IOS ignores an ARP request whose sender address is not on the receiving interface's subnet.
  const iosHears = pIf => !!myIp && !!pIf.ip && sameNet(myIp, pIf.ip, pIf.len) && myIp !== pIf.ip;
  let peer = peers.find(p => { const pIf = ifOf(p); return pIf && pIf.ip === nextHop && (isRouter(p.dev) ? iosHears(pIf) : !hostDup(p.dev)); });
  let proxied = false;
  if (!peer) {
    // Proxy ARP (on by default in IOS): a router answers with its own MAC when it has a route
    // to the requested address through a different interface.
    peer = peers.find(p => {
      if (!isRouter(p.dev)) return false;
      const pIf = ifOf(p); if (!pIf || !iosHears(pIf) || pIf.noProxy || pIf.ip === nextHop) return false;
      const rt = lookup(p.dev, nextHop); if (!rt) return false;
      const out = rt.code === 'C' || rt.code === 'L' ? rt.iface : rt.nh[0].iface;
      return out !== p.port;
    });
    if (!peer) return { ok: false };
    proxied = true;
  }
  const key = ifn + '|' + nextHop, known = !!W.arp[dev][key];
  // the cache keeps the MAC that answered (with proxy ARP, the router's own MAC)
  W.arp[dev][key] = isRouter(peer.dev) ? macOfIf(peer.dev, peer.port) : macOfHost(peer.dev);
  (W.arpAt = W.arpAt || {})[dev + '|' + key] = W.time; W.arpAt[peer.dev + '|' + peer.port + '|' + myIp] = W.time;
  W.arp[peer.dev][peer.port + '|' + myIp] = isRouter(dev) ? macOfIf(dev, ifn) : macOfHost(dev); // the target learns the sender from the ARP request
  return { ok: true, peer, learnedNow: !known, proxied };
}
export function probe(src, dstIp, ttl, seq) {
  const ev = [];
  const mk = o => ({ id: (W.ipId++) & 0xffff, ...o });
  const srcIfs = ifacesOf(src);
  let srcIp;
  if (isRouter(src)) { const rt = lookup(src, dstIp); if (!rt) return { ev: [{ kind: 'drop', at: src, note: `${src} no tiene ruta hacia ${dstIp}.` }], result: null, local: true }; srcIp = W.routers[src].running.ifaces[rt.code === 'C' || rt.code === 'L' ? rt.iface : rt.nh[0].iface].ip; }
  else srcIp = srcIfs[0].ip;
  let pkt = mk({ src: srcIp, dst: dstIp, ttl, type: 8, code: 0, seq, role: 'request' });
  if (isRouter(src) && srcIfs.some(i => i.ip === dstIp)) {
    const rep = mk({ src: dstIp, dst: srcIp, ttl: 255, type: 0, code: 0, seq, role: 'reply' });
    return { ev: [{ kind: 'deliver', at: src, pkt: { ...pkt }, note: `${dstIp} es una dirección del propio ${src}: responde él mismo, el paquete no sale al cable.` }], result: rep };
  }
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
      // A reply or ICMP error only counts if it comes back to whoever sent the probe.
      // With asymmetric routing it can end up at another host: for the sender it is simply lost.
      if (at !== src) { ev.push({ kind: 'drop', at, pkt: { ...pkt }, note: `${at} recibe un ${pkt.type === 0 ? 'Echo Reply' : 'mensaje ICMP de error'} que no esperaba (no fue quien envió el ping): para ${src} el paquete se perdió.` }); return { ev, result: null }; }
      return { ev, result: pkt };
    }
    if (inIf !== null && !isRouter(at)) { ev.push({ kind: 'drop', at, pkt: { ...pkt }, note: `${at} descarta: no es para él y un PC no reenvía.` }); return { ev, result: null }; }
    let outIf, nextHop, note;
    if (!isRouter(at)) {
      const h = W.hosts[at]; outIf = 'NIC';
      if (sameNet(pkt.dst, h.ip, h.len)) { nextHop = pkt.dst; note = `${at}: ${pkt.dst} está en su propia red → entrega directa.`; }
      else {
        if (!h.gw) { ev.push({ kind: 'drop', at, pkt: { ...pkt }, note: `${at} no tiene puerta de enlace: no puede enviar fuera de ${netStr(h.ip, h.len)}/${h.len}.` }); return { ev, result: null, hostFail: at === src && pkt.role === 'request' ? 'nogw' : null }; }
        nextHop = h.gw; note = `${at}: ${pkt.dst} está fuera de ${netStr(h.ip, h.len)}/${h.len} → al gateway ${h.gw}${sameNet(h.gw, h.ip, h.len) ? '' : ' (que ni siquiera está en su red: Windows igual hace ARP por él en el enlace)'}.`;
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
      const how = rt.code === 'C' ? 'conectada' : rt.code === 'R' ? `RIP [120/${rt.metric}]` : rt.code === 'B' ? `BGP [${rt.ad}/${rt.metric}]` : `OSPF [110/${rt.metric}]`;
      note = `${at}: coincidencia más larga ${rt.net}/${rt.len} (${how}) → sale por ${outIf}${rt.code === 'C' ? '' : ' hacia ' + nextHop}${inIf !== null ? `, TTL ${ttlIn}→${pkt.ttl}` : ''}.`;
    }
    const arp = arpResolve(at, outIf, nextHop);
    if (!arp.ok) {
      ev.push({ kind: 'drop', at, pkt: { ...pkt }, note: `${at}: ARP sin respuesta para ${nextHop} por ${outIf} (cable, puerto o dirección equivocada) → descarta.` });
      // With the MAC still in its ARP cache the sender doesn't ARP again: it sends the frame, nobody gets it,
      // and Windows says «Tiempo de espera agotado». Windows keeps an entry ~30 s (IOS 4 h); after that it
      // asks again, gets no answer, and says «Host de destino inaccesible».
      const ck = outIf + '|' + nextHop, cached = !!W.arp[at][ck] && (isRouter(at) || W.time - ((W.arpAt || {})[at + '|' + ck] ?? -1e9) < 30);
      if (!cached) delete W.arp[at][ck];
      return { ev, result: null, hostFail: !cached && !isRouter(at) && at === src && pkt.role === 'request' ? 'arp' : null, arpFailAt: at };
    }
    if (arp.learnedNow && isRouter(at)) {
      ev.push({ kind: 'drop', at, pkt: { ...pkt }, note: `${at} no tenía la MAC de ${nextHop}: envía ARP Request, aprende la respuesta y descarta ESTE paquete (así lo hace IOS). El siguiente sí pasa.` });
      return { ev, result: null };
    }
    if (arp.proxied) note += ` ${arp.peer.dev} contesta el ARP por ${nextHop} con su propia MAC (proxy ARP), así que el paquete le llega a él.`;
    ev.push({ kind: 'hop', from: at, fromPort: outIf, to: arp.peer.dev, toPort: arp.peer.port, pkt: { ...pkt }, note });
    at = arp.peer.dev; inIf = arp.peer.port;
  }
  return { ev, result: null };
}
export function hostPing(h, dst) {
  const host = W.hosts[h], name = pcName(h);
  const out = [`C:\\Users\\lab> ping ${dst}`, ''];
  if (!validIp(dst)) { out.push(`La solicitud de ping no pudo encontrar el host ${dst}. Compruebe el nombre y vuelva a intentarlo.`); return { text: out.join('\n'), trace: null, ok: 0 }; }
  const stats = (sent, got, times) => {
    out.push('', `Estadísticas de ping para ${dst}:`, `    Paquetes: enviados = ${sent}, recibidos = ${got}, perdidos = ${sent - got}`, `    (${Math.round((sent - got) * 100 / sent)}% perdidos),`);
    if (times != null) out.push('Tiempos aproximados de ida y vuelta en milisegundos:', `    Mínimo = ${times}ms, Máximo = ${times}ms, Media = ${times}ms`);
  };
  // the loopback and the PC's own address never leave the PC
  const self = dst.startsWith('127.') || (host.ip && dst === host.ip && hostLinkUp(h) && !hostDup(h));
  if (self) {
    out.push(`Haciendo ping a ${dst} con 32 bytes de datos:`);
    for (let s = 0; s < 4; s++) out.push(`Respuesta desde ${dst}: bytes=32 tiempo<1m TTL=128`);
    stats(4, 4, 0); log('ICMP', 'ok', `ping ${name} → ${dst}: 4/4 (la respuesta no sale del PC)`);
    return { text: out.join('\n'), trace: null, ok: 4, self: true };
  }
  const general = why => { out.push(`Haciendo ping a ${dst} con 32 bytes de datos:`); for (let s = 0; s < 4; s++) out.push('PING: error en la transmisión. Error general.'); stats(4, 0); out.push('', why); log('ICMP', 'err', `ping ${name} → ${dst}: error general`); return { text: out.join('\n'), trace: null, ok: 0, general: true }; };
  if (!host.ip) return general(`(${name} no tiene dirección IPv4 configurada.)`);
  if (!hostLinkUp(h)) return general('(La tarjeta de red no tiene enlace: medios desconectados.)');
  if (hostDup(h)) return general(`(Windows detectó un conflicto de direcciones: otro equipo de la red ya usa ${host.ip}, así que el PC no usa esa dirección. Mira ipconfig.)`);
  if (!sameNet(dst, host.ip, host.len) && !host.gw) return general(`(${name} no tiene puerta de enlace: no sabe cómo llegar fuera de ${netStr(host.ip, host.len)}/${host.len}.)`);
  out.push(`Haciendo ping a ${dst} con 32 bytes de datos:`);
  let ok = 0, got = 0, first = null, unreach = false; const all = [];
  for (let s = 1; s <= 4; s++) {
    const r = probe(h, dst, 128, s); all.push(r); if (!first) first = r; const x = r.result;
    // Windows counts "destination unreachable" and "TTL expired" answers as received.
    if (x && x.type === 0) { ok++; got++; out.push(`Respuesta desde ${x.src}: bytes=32 tiempo=1ms TTL=${x.ttl}`); }
    else if (x && x.type === 3) { got++; out.push(`Respuesta desde ${x.src}: Host de destino inaccesible.`); unreach = true; }
    else if (x && x.type === 11) { got++; out.push(`Respuesta desde ${x.src}: TTL expirado en tránsito.`); }
    else if (r.hostFail === 'arp') { got++; out.push(`Respuesta desde ${host.ip}: Host de destino inaccesible.`); unreach = true; }
    else out.push('Tiempo de espera agotado para esta solicitud.');
  }
  stats(4, got, ok ? 1 : null);
  const shown = all.find(r => r.result && r.result.type === 0) || first;
  W.lastTrace = { src: h, dst, ev: shown.ev, all: all.map(r => r.ev) };
  log('ICMP', ok ? 'ok' : 'err', `ping ${name} → ${dst}: ${ok}/4 respuestas de eco`);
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
  if (!host.ip || !hostLinkUp(h) || hostDup(h) || (!sameNet(dst, host.ip, host.len) && !host.gw)) { out.push(`Traza a ${dst} sobre caminos de 30 saltos como máximo`, '', '  1     Error de transmisión: error general.', '', 'Traza completa.'); return out.join('\n'); }
  if (dst.startsWith('127.') || dst === host.ip) { out.push(`Traza a ${dst} sobre caminos de 30 saltos como máximo`, '', `  1    <1 ms    <1 ms    <1 ms  ${dst}`, '', 'Traza completa.'); return out.join('\n'); }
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
  log('ICMP', 'info', `tracert ${pcName(h)} → ${dst}: ${hops.length} salto(s)`);
  return out.join('\n');
}
export function setHost(h, ip, mask, gw) {
  const host = W.hosts[h];
  if (!validIp(ip)) return { ok: false, msg: 'La dirección IPv4 no es válida.' };
  const len = maskToLen(mask); if (len == null || len === 0) return { ok: false, msg: 'La máscara de subred no es válida.' };
  if (len < 31 && (netOf(ip, len) === ip2i(ip) || ((ip2i(ip) | ~maskOf(len)) >>> 0) === ip2i(ip))) return { ok: false, msg: 'Esa dirección es la de red o la de broadcast de su subred: no se puede asignar a un equipo.' };
  if (gw && !validIp(gw)) return { ok: false, msg: 'La puerta de enlace no es una IPv4 válida.' };
  host.ip = ip; host.len = len; host.gw = gw || null; W.arp[h] = {};
  for (const d of Object.keys(W.arp)) for (const k of Object.keys(W.arp[d])) if (k.endsWith('|' + ip)) delete W.arp[d][k];
  log('PC', 'info', `${pcName(h)}: IP ${ip}/${len}, gateway ${gw || '(ninguno)'}`);
  dupScan(true);
  if (hostDup(h)) return { ok: true, msg: `Windows detectó un conflicto de direcciones IP: otro equipo de esta red ya usa ${ip}.`, dup: true };
  return { ok: true, msg: gw && !sameNet(gw, ip, len) ? 'Guardado. Aviso de Windows: la puerta de enlace predeterminada no está en la misma red definida por la dirección IP y la máscara de subred.' : 'Configuración guardada.' };
}

// Windows «arp -a»: the PC's ARP cache, plus the static broadcast / multicast entries Windows always lists.
export function hostArp(h) {
  const H = W.hosts[h];
  if (!H.ip || !hostLinkUp(h)) return 'No se encontraron entradas ARP.';
  const dash = m => m.replace(/\./g, '').match(/../g).join('-');
  const bc = (ip2i(H.ip) | (~maskOf(H.len) >>> 0)) >>> 0;
  const rows = Object.entries(W.arp[h] || {}).map(([k, mac]) => [k.split('|')[1], dash(mac), 'dinámico']).sort((a, b) => ip2i(a[0]) - ip2i(b[0]));
  rows.push([i2ip(bc), 'ff-ff-ff-ff-ff-ff', 'estático'], ['224.0.0.22', '01-00-5e-00-00-16', 'estático'], ['255.255.255.255', 'ff-ff-ff-ff-ff-ff', 'estático']);
  return `\nInterfaz: ${H.ip} --- 0xb\n  Dirección de Internet          Dirección física      Tipo\n` + rows.map(([ip, m, t]) => `  ${ip.padEnd(22)}${m.padEnd(22)}${t}`).join('\n');
}
