import { snapshot } from '../cabling.js';
import { complete } from './complete.js';
import { showCmd } from './show.js';
import { contextHelp } from './help.js';
import { classfulLen, clone, i2ip, ip2i, lenToMask, majorOf, maskOf, maskToLen, netOf, netStr, validIp } from '../ip.js';
import { ospfOnChange, ridOf } from '../ospf.js';
import { bgpClear } from '../bgp.js';
import { fmt6, isLinkLocal, net6, parse6, parsePrefix6, valid6 } from '../ipv6/addr.js';
import { linkPing6, routerPing6, routerTrace6 } from '../ipv6/packets6.js';
import { rid3 } from '../ipv6/ospf3.js';
import { routerPing, routerTrace } from '../packets.js';
import { lookup } from '../routing.js';
import { PHYS, blankCfg, isLoop, longIf } from '../topology.js';
import { W, emit, log } from '../world.js';

// =====================================================================
// IOS command line
// =====================================================================
export function prompt(r) { const R = W.routers[r], m = R.sess.mode; return R.running.hostname + (m === 'router' && (R.sess.proc === 'ripng' || R.sess.proc === 'ospf3') ? '(config-rtr)#' : { user: '>', priv: '#', config: '(config)#', if: '(config-if)#', router: '(config-router)#' }[m]); }
export const dirty = r => JSON.stringify(W.routers[r].running) !== JSON.stringify(W.routers[r].startup);

export function consoleAttach(r) {
  const R = W.routers[r]; W.visited[r] = true;
  if (!R.booted && !R.startup) { R.sess.pending = 'dialog'; return `\n         --- System Configuration Dialog ---\n\nContinue with configuration dialog? [yes/no]: `; }
  return `\n${prompt(r)}`;
}
export function bootText(r) {
  const R = W.routers[r];
  let t = `\nSystem Bootstrap, Version 15.1(4)M4, RELEASE SOFTWARE (fc1)\nCopyright (c) 1986-2012 by cisco Systems, Inc.\n\nReadonly ROMMON initialized\nprogram load complete, entry point: 0x80803000\n...\nCisco IOS Software, Version 15.1(4)M4, RELEASE SOFTWARE (fc2)\n`;
  if (!R.startup) { R.sess.pending = 'dialog'; R.booted = false; return t + `\n         --- System Configuration Dialog ---\n\nContinue with configuration dialog? [yes/no]: `; }
  R.booted = true; return t + `\nPress RETURN to get started!\n\n${prompt(r)}`;
}
// keyword matcher: returns the option the token abbreviates, or an error object
export function kw(tok, opts) {
  if (tok == null) return { err: 'incomplete' };
  const t = tok.toLowerCase(), exact = opts.find(o => o === t); if (exact) return { v: exact };
  const m = opts.filter(o => o.startsWith(t));
  if (m.length === 1) return { v: m[0] };
  if (m.length > 1) return { err: 'ambiguous' };
  return { err: 'invalid' };
}
export function parseIf(toks) {
  const s = toks.join('').toLowerCase();
  let m = s.match(/^g(?:i(?:g(?:a(?:b(?:i(?:t(?:e(?:t(?:h(?:e(?:r(?:n(?:e(?:t)?)?)?)?)?)?)?)?)?)?)?)?)?)?(\d\/\d)$/);
  if (m) { const n = 'G' + m[1]; return PHYS.includes(n) ? { n } : { err: 'invalid' }; }
  m = s.match(/^lo(?:o(?:p(?:b(?:a(?:c(?:k)?)?)?)?)?)?(\d+)$/);
  if (m) return { n: 'Loopback' + (+m[1]) };
  return { err: 'invalid' };
}
export const NOT_SIM = '% NETLAB: este comando existe en IOS, pero no se simula en este prototipo.';
export function errOut(e, line, tokIdx = 0) {
  if (e === 'incomplete') return '% Incomplete command.';
  if (e === 'ambiguous') return `% Ambiguous command: "${line.trim()}"`;
  return `%%CARET${tokIdx}%%\n% Invalid input detected at '^' marker.`;
}

export function cli(r, raw) {
  const R = W.routers[r], S = R.sess, line = raw.replace(/\s+$/, '');
  const out = [], pb = prompt(r);
  const caret = s => s.replace(/%%CARET(\d+)%%/g, (_, i) => { let pos = 0, k = -1; const re = /\S+/g; let m; while ((m = re.exec(line))) { k++; if (k === +i) { pos = m.index; break; } pos = m.index + m[0].length + 1; } return ' '.repeat(pb.length + pos) + '^'; });
  const done = () => { const s = caret(out.join('\n')); return (s ? s + '\n' : '') + prompt(r); };
  // pending interactive prompts
  if (S.pending) {
    const p = S.pending, a = line.trim().toLowerCase();
    if (p === 'dialog') {
      if (a === 'no' || a === 'n') { S.pending = null; R.booted = true; S.mode = 'user'; return `\n\nPress RETURN to get started!\n\n${prompt(r)}`; }
      if (a === 'yes' || a === 'y') return `% NETLAB: el asistente de configuración no se simula. Responde "no".\nContinue with configuration dialog? [yes/no]: `;
      return `% Please answer 'yes' or 'no'.\nContinue with configuration dialog? [yes/no]: `;
    }
    if (p === 'copy') { S.pending = null; if (a === '' || a === 'startup-config') { R.startup = clone(R.running); log('IOS', 'ok', `${r}: configuración guardada en NVRAM.`); return `Building configuration...\n[OK]\n${prompt(r)}`; } return `%Error opening ${a} (No such file or directory)\n${prompt(r)}`; }
    if (p === 'erase') { S.pending = null; if (a === '' || a === 'y' || a === 'yes' || a === 'confirm') { R.startup = null; log('IOS', 'warn', `${r}: startup-config borrada.`); return `[OK]\nErase of nvram: complete\n%SYS-7-NV_BLOCK_INIT: Initialized the geometry of nvram\n${prompt(r)}`; } return prompt(r); }
    if (p === 'savebeforereload') {
      if (a === 'yes' || a === 'y') { R.startup = clone(R.running); S.pending = 'reload'; return `Building configuration...\n[OK]\nProceed with reload? [confirm]`; }
      if (a === 'no' || a === 'n') { S.pending = 'reload'; return `Proceed with reload? [confirm]`; }
      return `% Please answer 'yes' or 'no'.\nSystem configuration has been modified. Save? [yes/no]: `;
    }
    if (p === 'reload') {
      S.pending = null; if (!(a === '' || a === 'y' || a === 'yes' || a === 'confirm')) return prompt(r);
      R.running = R.startup ? clone(R.startup) : blankCfg(); S.mode = 'user'; S.iface = null; S.proc = null; R.rid = null;
      W.rip.routes[r].clear(); W.arp[r] = {}; delete W.ospf.routes[r]; R.bgpRid = null; bgpClear(r); R.rid3 = null; W.ripng.routes[r].clear(); W.ripng.converged = false; W.ospf3.converged = false;
      log('IOS', 'warn', `${r} reinicia con ${R.startup ? 'la configuración guardada' : 'configuración vacía'}.`);
      snapshot(true); W.consoleOut = W.consoleOut.filter(x => x.r !== r);
      return bootText(r);
    }
    if (p === 'translating') { S.pending = null; return `% Unknown command or computer name, or unable to find computer address\n${prompt(r)}`; }
    if (p === 'pingout') { S.pending = null; const pi = parseIf(line.trim().split(/\s+/)); if (!line.trim() || pi.err || !R.running.ifaces[pi.n]) return `% Invalid interface. Type words, 'n', or 'b'. \n${prompt(r)}`; return linkPing6(r, S.pingDst, pi.n) + '\n' + prompt(r); }
    if (p === 'clearospf3') { S.pending = null; if (a === 'yes' || a === 'y') { R.rid3 = null; W.ospf3.converged = false; for (const k of W.ospf3.full.filter(k => k.split('|').some(x => x.startsWith(r)))) { const [x, y] = k.split('|'), mine = x.startsWith(r) ? x : y, other = x.startsWith(r) ? y : x; emit(r, `%OSPFv3-5-ADJCHG: Process ${R.running.ospf3.pid}, Nbr ${rid3(other.slice(0, 2)) || '0.0.0.0'} on ${longIf(mine.slice(2))} from FULL to DOWN, Neighbor Down: Interface down or detached`); } W.ospf3.full = W.ospf3.full.filter(k => !k.split('|').some(x => x.startsWith(r))); log('OSPFv3', 'info', `${r}: proceso OSPFv3 reiniciado; Router ID = ${rid3(r) || '(ninguno)'}.`); } return prompt(r); }
    if (p === 'clearospf') { S.pending = null; if (a === 'yes' || a === 'y') { R.rid = null; log('OSPF', 'info', `${r}: proceso OSPF reiniciado; Router ID = ${ridOf(r) || '(ninguno)'}.`); W.ospf.fullKeys = []; ospfOnChange(); } return prompt(r); }
  }
  if (!R.booted) return consoleAttach(r);
  const toks = line.trim().split(/\s+/).filter(Boolean);
  if (!toks.length) return prompt(r);
  if (line.endsWith('?')) {
    // IOS prints the help, then shows the prompt again with what was typed before the "?".
    S.refill = line.slice(0, -1);
    out.push(contextHelp(S.mode, S.proc, line, S.mode !== 'user')); return done();
  }
  if ((S.mode === 'user' || S.mode === 'priv') && toks.length === 1 && toks[0].toLowerCase() === '^z') return prompt(r); // Ctrl+Z only ends config modes
  S.hist = S.hist || []; if (toks[0].toLowerCase() !== '^z') S.hist.push(line.trim()); while (S.hist.length > (S.histSize ?? 10)) S.hist.shift();

  const mode = S.mode;
  if (mode === 'user' || mode === 'priv') { const res = execCmd(r, toks, line, out); if (res === 'raw') return caret(out.join('\n')); return done(); }
  // "do" lets exec commands run from config modes
  if (toks[0].toLowerCase() === 'do') { if (toks.length < 2) { out.push('% Incomplete command.'); return done(); } const saved = S.mode; S.mode = 'priv'; execCmd(r, toks.slice(1), line, out, true); S.mode = saved; if (S.pending === 'translating') S.pending = null; return done(); }
  const k0 = toks[0].toLowerCase();
  if (k0 === 'end' || (toks.length === 1 && k0 === '^z')) { S.mode = 'priv'; S.iface = S.proc = null; log('IOS', 'muted', `${r}: %SYS-5-CONFIG_I: Configured from console by console`); out.push('%SYS-5-CONFIG_I: Configured from console by console'); return done(); }
  if (k0 === 'exit') { S.mode = mode === 'config' ? 'priv' : 'config'; S.iface = S.proc = null; return done(); }
  if (mode === 'if' && ifCmd(r, toks, line, out)) return done();
  if (mode === 'router' && routerCmd(r, toks, line, out)) return done();
  configCmd(r, toks, line, out);
  return done();
}
export const USER_OPTS = ['enable', 'exit', 'logout', 'ping', 'show', 'disable', 'traceroute', 'terminal'];
export const PRIV_OPTS = [...USER_OPTS, 'configure', 'copy', 'erase', 'reload', 'write', 'clear', 'debug', 'undebug', 'no'];
export function execCmd(r, toks, line, out, fromDo) {
  const R = W.routers[r], S = R.sess, priv = S.mode === 'priv';
  const c = kw(toks[0], priv ? PRIV_OPTS : USER_OPTS);
  if (c.err === 'invalid' && toks.length === 1 && !fromDo) {
    // IOS treats an unknown single word in EXEC mode as a host name to telnet to.
    if (/^\d+(\.\d+){3}$/.test(toks[0])) { out.push(`Trying ${toks[0]} ...\n% NETLAB: telnet no se simula en este prototipo.`); return; }
    if (R.running.domainLookup === false) { out.push(`Translating "${toks[0]}"\n% Unknown command or computer name, or unable to find computer address`); return; }
    S.pending = 'translating'; out.push(`Translating "${toks[0]}"...domain server (255.255.255.255)`); return 'raw';
  }
  if (c.err) { out.push(errOut(c.err, line)); return; }
  switch (c.v) {
    case 'enable': S.mode = 'priv'; return;
    case 'disable': S.mode = 'user'; return;
    case 'exit': case 'logout': S.mode = 'user'; out.push(`\n${R.running.hostname} con0 is now available\n\nPress RETURN to get started.\n`); return;
    case 'ping': { if (!toks[1]) { out.push('% Incomplete command.'); return; } if (valid6(toks[1])) { if (isLinkLocal(parse6(toks[1]))) { S.pending = 'pingout'; S.pingDst = toks[1]; out.push('Output Interface: '); return 'raw'; } out.push(routerPing6(r, toks[1])); return; } if (!validIp(toks[1])) { out.push('% Unrecognized host or address, or protocol not running.'); return; } out.push(routerPing(r, toks[1])); return; }
    case 'show': {
      const bar = toks.indexOf('|');
      if (bar < 0) { out.push(showCmd(r, toks.slice(1), line, priv)); return; }
      const f = kw(toks[bar + 1], ['include', 'exclude', 'begin', 'section']);
      if (f.err || !toks[bar + 2]) { out.push(f.err && f.err !== 'incomplete' ? errOut(f.err, line, bar + 1) : '% Incomplete command.'); return; }
      const res = showCmd(r, toks.slice(1, bar), line, priv);
      if (/^\s*(%%CARET|%)/.test(res)) { out.push(res); return; }
      let re; try { re = new RegExp(toks.slice(bar + 2).join(' ')); } catch { out.push(errOut('invalid', line, bar + 2)); return; }
      const L = res.split('\n');
      if (f.v === 'include') out.push(L.filter(x => re.test(x)).join('\n'));
      else if (f.v === 'exclude') out.push(L.filter(x => !re.test(x)).join('\n'));
      else if (f.v === 'begin') { const i = L.findIndex(x => re.test(x)); out.push(i < 0 ? '' : L.slice(i).join('\n')); }
      else { const o = []; for (let i = 0; i < L.length; i++) if (!/^\s/.test(L[i]) && re.test(L[i])) { o.push(L[i]); while (i + 1 < L.length && /^\s/.test(L[i + 1])) o.push(L[++i]); } out.push(o.join('\n')); }
      return;
    }
    case 'terminal': {
      const a = kw(toks[1], ['history', 'length', 'width', 'monitor']); if (a.err) { out.push(a.err === 'incomplete' ? '% Incomplete command.' : errOut(a.err, line, 1)); return; }
      if (a.v === 'history') {
        if (!toks[2]) { S.histSize = 10; return; }
        const b = kw(toks[2], ['size']); if (b.err) { out.push(errOut(b.err, line, 2)); return; }
        const nn = toks[3]; if (!nn) { out.push('% Incomplete command.'); return; } if (!/^\d+$/.test(nn) || +nn > 256) { out.push(errOut('invalid', line, 3)); return; }
        S.histSize = +nn; while ((S.hist || []).length > S.histSize) S.hist.shift(); return;
      }
      if (a.v === 'length' || a.v === 'width') { if (!toks[2]) { out.push('% Incomplete command.'); return; } if (!/^\d+$/.test(toks[2])) { out.push(errOut('invalid', line, 2)); return; } return; }
      return;
    }
    case 'configure': { const t = kw(toks[1] || 'terminal', ['terminal', 'memory', 'network']); if (t.v !== 'terminal') { out.push(t.err ? errOut(t.err, line) : NOT_SIM); return; } S.mode = 'config'; out.push('Enter configuration commands, one per line.  End with CNTL/Z.'); return; }
    case 'copy': { const a = kw(toks[1], ['running-config', 'startup-config']), b = kw(toks[2], ['running-config', 'startup-config']); if (a.err || b.err) { out.push(errOut(a.err || b.err, line)); return; } if (a.v === 'running-config' && b.v === 'startup-config') { S.pending = 'copy'; out.push('Destination filename [startup-config]? '); return 'raw'; } out.push(NOT_SIM); return; }
    case 'write': { R.startup = clone(R.running); out.push('Building configuration...\n[OK]'); log('IOS', 'ok', `${r}: configuración guardada en NVRAM.`); return; }
    case 'erase': { const a = kw(toks[1], ['startup-config', 'nvram:']); if (a.err) { out.push(errOut(a.err, line)); return; } S.pending = 'erase'; out.push('Erasing the nvram filesystem will remove all configuration files! Continue? [confirm]'); return 'raw'; }
    case 'reload': { if (dirty(r)) { S.pending = 'savebeforereload'; out.push('\nSystem configuration has been modified. Save? [yes/no]: '); } else { S.pending = 'reload'; out.push('Proceed with reload? [confirm]'); } return 'raw'; }
    case 'traceroute': { if (!toks[1]) { out.push('% Incomplete command.'); return; } if (valid6(toks[1])) { out.push(routerTrace6(r, toks[1])); return; } if (!validIp(toks[1])) { out.push('% Unrecognized host or address, or protocol not running.'); return; } out.push(routerTrace(r, toks[1])); return; }
    case 'debug': case 'undebug': case 'no': {
      const rest = (c.v === 'no' ? toks.slice(1) : toks).map(x => x.toLowerCase());
      const isOff = c.v !== 'debug';
      if (c.v === 'no' && kw(rest[0], ['debug']).err) { out.push(errOut(kw(rest[0], ['debug']).err, line, 1)); return; }
      const args = c.v === 'no' ? rest.slice(1) : rest.slice(1);
      if (isOff && args[0] && !kw(args[0], ['all']).err) { R.debug = {}; out.push('All possible debugging has been turned off'); return; }
      if (!args[0]) { out.push('% Incomplete command.'); return; }
      const a1 = kw(args[0], ['ip', 'all']); if (a1.err) { out.push(errOut(a1.err, line, 1)); return; }
      if (a1.v === 'all') { if (isOff) { R.debug = {}; out.push('All possible debugging has been turned off'); } else out.push(NOT_SIM); return; }
      const a2 = kw(args[1], ['rip', 'ospf', 'icmp', 'packet', 'routing']); if (a2.err) { out.push(a2.err === 'incomplete' ? '% Incomplete command.' : errOut(a2.err, line, 2)); return; }
      if (a2.v !== 'rip') { out.push(NOT_SIM + ' (solo debug ip rip)'); return; }
      R.debug = R.debug || {}; R.debug.rip = !isOff;
      out.push(`RIP protocol debugging is ${isOff ? 'off' : 'on'}`); return;
    }
    case 'clear': {
      const rest = toks.slice(1).join(' ').toLowerCase().replace(/\s+/g, ' ');
      if (rest.match(/^ip ospf( \d+)? process$/)) { S.pending = 'clearospf'; out.push('Reset ALL OSPF processes? [no]: '); return 'raw'; }
      if (rest.match(/^ipv6 ospf( \d+)? process$/)) { if (!R.running.ospf3) { out.push('% OSPFv3: no process running'); return; } S.pending = 'clearospf3'; out.push('Reset OSPF process? [no]: '); return 'raw'; }
      if (rest.match(/^ip bgp \*$/)) { if (!R.running.bgp) { out.push('% BGP not active'); return; } bgpClear(r); log('BGP', 'warn', `${r}: clear ip bgp * (todas las sesiones se reinician)`); return; }
      out.push(NOT_SIM); return;
    }
  }
}
export function configCmd(r, toks, line, out) {
  const R = W.routers[r], S = R.sess, c = R.running;
  const k = kw(toks[0], ['hostname', 'interface', 'router', 'no', 'ip', 'line', 'enable', 'banner', 'service', 'username', 'ipv6', 'access-list', 'do', 'end', 'exit']);
  if (k.err) { out.push(errOut(k.err, line)); return; }
  switch (k.v) {
    case 'hostname': { if (!toks[1]) { out.push('% Incomplete command.'); return; } c.hostname = toks[1]; log('IOS', 'muted', `${r}: hostname ${toks[1]}`); return; }
    case 'interface': {
      const p = parseIf(toks.slice(1)); if (p.err) { out.push(toks.length < 2 ? '% Incomplete command.' : errOut('invalid', line)); return; }
      if (!c.ifaces[p.n]) { c.ifaces[p.n] = { ip: null, len: null, shut: false }; snapshot(true); }
      S.mode = 'if'; S.iface = p.n; return;
    }
    case 'router': {
      const pr = kw(toks[1], ['rip', 'ospf', 'eigrp', 'bgp']); if (pr.err) { out.push(errOut(pr.err, line)); return; }
      if (pr.v === 'rip') { if (!c.rip) { c.rip = { version: null, nets: [], autoSummary: true }; W.rip.converged = false; log('IOS', 'info', `${r}: router rip`); } S.mode = 'router'; S.proc = 'rip'; return; }
      if (pr.v === 'ospf') {
        const pid = +toks[2]; if (!toks[2] || !(pid >= 1 && pid <= 65535)) { out.push(toks[2] ? errOut('invalid', line) : '% Incomplete command.'); return; }
        if (c.ospf && c.ospf.pid !== pid) { out.push(NOT_SIM + ' (un solo proceso OSPF por router)'); return; }
        if (!c.ospf) { c.ospf = { pid, rid: null, nets: [] }; R.rid = null; log('IOS', 'info', `${r}: router ospf ${pid}`); if (!ridOf(r)) { out.push(`%OSPF-4-NORTRID: OSPF process ${pid} failed to allocate unique router-id and cannot start`); R.nortridSaid = true; } ospfOnChange(); }
        S.mode = 'router'; S.proc = 'ospf'; return;
      }
      if (pr.v === 'bgp') {
        const asn = +toks[2]; if (!toks[2]) { out.push('% Incomplete command.'); return; }
        if (!/^\d+$/.test(toks[2]) || !(asn >= 1 && asn <= 65535)) { out.push(errOut('invalid', line, 2)); return; }
        if (c.bgp && c.bgp.asn !== asn) { out.push(`% BGP is already running; AS is ${c.bgp.asn}`); return; }
        if (!c.bgp) { c.bgp = { asn, rid: null, nbrs: [], nets: [] }; R.bgpRid = null; W.bgp.converged = false; log('IOS', 'info', `${r}: router bgp ${asn}`); }
        S.mode = 'router'; S.proc = 'bgp'; return;
      }
      out.push(NOT_SIM); return;
    }
    case 'no': {
      const k2 = kw(toks[1], ['router', 'hostname', 'interface', 'ip', 'ipv6']); if (k2.err) { out.push(errOut(k2.err, line)); return; }
      if (k2.v === 'ipv6') { v6Global(r, toks.slice(2), true, line, out); return; }
      if (k2.v === 'router') {
        const pr = kw(toks[2], ['rip', 'ospf', 'bgp']); if (pr.err) { out.push(errOut(pr.err, line)); return; }
        if (pr.v === 'bgp') { if (c.bgp && toks[3] && +toks[3] !== c.bgp.asn) { out.push(errOut('invalid', line, 3)); return; } bgpClear(r); c.bgp = null; R.bgpRid = null; W.bgp.converged = false; log('IOS', 'warn', `${r}: no router bgp`); return; }
        if (pr.v === 'rip') { c.rip = null; W.rip.routes[r].clear(); log('IOS', 'warn', `${r}: no router rip`); }
        else { c.ospf = null; R.rid = null; R.nortridSaid = false; delete W.ospf.routes[r]; log('IOS', 'warn', `${r}: no router ospf`); ospfOnChange(); }
        return;
      }
      if (k2.v === 'hostname') { c.hostname = 'Router'; return; }
      if (k2.v === 'interface') { const p = parseIf(toks.slice(2)); if (p.err || !isLoop(p.n || '')) { out.push(errOut('invalid', line)); return; } delete c.ifaces[p.n]; snapshot(true); return; }
      if (k2.v === 'ip') {
        const k3 = kw(toks[2], ['domain-lookup', 'domain', 'route', 'routing']); if (k3.err) { out.push(errOut(k3.err, line, 2)); return; }
        if (k3.v === 'domain-lookup' || (k3.v === 'domain' && (toks[3] || '').toLowerCase().startsWith('look'))) { c.domainLookup = false; log('IOS', 'muted', `${r}: no ip domain-lookup`); return; }
      }
      out.push(NOT_SIM); return;
    }
    case 'ip': {
      const k2 = kw(toks[1], ['domain-lookup', 'domain', 'route', 'routing', 'classless']); if (k2.err) { out.push(errOut(k2.err, line, 1)); return; }
      if (k2.v === 'domain-lookup' || (k2.v === 'domain' && (toks[2] || '').toLowerCase().startsWith('look'))) { c.domainLookup = true; return; }
      if (k2.v === 'route') { out.push(NOT_SIM + ' (rutas estáticas: Guía 3)'); return; }
      if (k2.v === 'routing' || k2.v === 'classless') return;
      out.push(NOT_SIM); return;
    }
    case 'ipv6': v6Global(r, toks.slice(1), false, line, out); return;
    default: out.push(NOT_SIM);
  }
}
export function ifCmd(r, toks, line, out) {
  const R = W.routers[r], S = R.sess, ifn = S.iface, i = R.running.ifaces[ifn];
  const neg = toks[0].toLowerCase() === 'no', t = neg ? toks.slice(1) : toks;
  const k = kw(t[0], ['ip', 'shutdown', 'description', 'duplex', 'speed', 'interface', 'clock', 'ipv6', 'bandwidth']);
  if (k.err) return false;
  switch (k.v) {
    case 'ipv6': { const g = kw(t[1], ['unicast-routing', 'router', 'route', 'address', 'enable', 'rip', 'ospf', 'nd']); if (!g.err && ['unicast-routing', 'router', 'route'].includes(g.v)) { S.mode = 'config'; S.iface = null; v6Global(r, t.slice(1), neg, line, out); return true; } v6If(r, ifn, i, t.slice(1), neg, line, out); return true; }
    case 'shutdown': i.shut = !neg; log('IOS', 'info', `${r} ${ifn}: ${neg ? 'no ' : ''}shutdown`); snapshot(true); return true;
    case 'ip': {
      const a = kw(t[1], ['address', 'ospf', 'proxy-arp']); if (a.err) { out.push(errOut(a.err, line, (neg ? 1 : 0) + 1)); return true; }
      if (a.v === 'ospf') { out.push(NOT_SIM); return true; }
      if (a.v === 'proxy-arp') { i.noProxy = neg; W.arp[r] = {}; log('IOS', 'info', `${r} ${ifn}: ${neg ? 'no ' : ''}ip proxy-arp`); return true; }
      if (neg) { i.ip = null; i.len = null; W.arp[r] = {}; W.rip.converged = false; snapshot(true); return true; }
      if (!t[2] || !t[3]) { out.push('% Incomplete command.'); return true; }
      if (!validIp(t[2]) || !validIp(t[3])) { out.push(errOut('invalid', line)); return true; }
      const len = maskToLen(t[3]);
      if (len == null || (len < 31 && !isLoop(ifn) && (netOf(t[2], len) === ip2i(t[2]) || ((ip2i(t[2]) | ~maskOf(len)) >>> 0) === ip2i(t[2])))) { out.push(`Bad mask /${len == null ? '?' : len} for address ${t[2]}`); return true; }
      if (len < 31 && isLoop(ifn) && netOf(t[2], len) === ip2i(t[2])) { out.push(`Bad mask /${len} for address ${t[2]}`); return true; }
      for (const [n, o] of Object.entries(R.running.ifaces)) {
        if (n === ifn || !o.ip) continue;
        const l = Math.min(len, o.len);
        if (netOf(t[2], l) === netOf(o.ip, l)) { out.push(`% ${netStr(t[2], len)} overlaps with ${longIf(n)}`); return true; }
      }
      i.ip = t[2]; i.len = len; W.arp[r] = {}; W.rip.converged = false; for (const d of Object.keys(W.arp)) for (const key of Object.keys(W.arp[d])) if (key.endsWith('|' + t[2])) delete W.arp[d][key];
      log('IOS', 'info', `${r} ${ifn}: ip address ${t[2]} ${t[3]}`);
      snapshot(true); return true;
    }
    case 'interface': return false; // let config-mode handler switch interface
    case 'clock': out.push(errOut('invalid', line)); return true;
    case 'description': case 'duplex': case 'speed': return true;
    default: out.push(NOT_SIM); return true;
  }
}
export function routerCmd(r, toks, line, out) {
  const R = W.routers[r], S = R.sess, c = R.running, neg = toks[0].toLowerCase() === 'no', t = neg ? toks.slice(1) : toks;
  if (S.proc === 'rip') {
    const k = kw(t[0], ['network', 'version', 'auto-summary', 'passive-interface', 'redistribute', 'default-information']);
    if (k.err) return false;
    W.rip.converged = false;
    if (k.v === 'network') {
      if (!t[1]) { out.push('% Incomplete command.'); return true; }
      if (!validIp(t[1])) { out.push(errOut('invalid', line, (neg ? 1 : 0) + 1)); return true; }
      // RIP "network" takes only the classful network number: a mask after it is invalid input.
      if (t[2]) { out.push(errOut('invalid', line, (neg ? 1 : 0) + 2)); return true; }
      const maj = majorOf(t[1]);
      if (neg) c.rip.nets = c.rip.nets.filter(n => n !== maj); else if (!c.rip.nets.includes(maj)) c.rip.nets.push(maj);
      log('IOS', 'info', `${r}(config-router)# ${neg ? 'no ' : ''}network ${t[1]}${maj !== t[1] ? `  → IOS la guarda como la red con clase ${maj}` : ''}`);
      return true;
    }
    if (k.v === 'version') { if (neg) { c.rip.version = null; return true; } if (t[1] !== '1' && t[1] !== '2') { out.push(t[1] ? errOut('invalid', line) : '% Incomplete command.'); return true; } c.rip.version = +t[1]; log('IOS', 'info', `${r}: RIP version ${t[1]}`); return true; }
    if (k.v === 'auto-summary') { c.rip.autoSummary = !neg; return true; }
    out.push(NOT_SIM); return true;
  }
  if (S.proc === 'ripng') {
    const k = kw(t[0], ['maximum-paths', 'redistribute', 'split-horizon', 'poison-reverse', 'timers', 'distance', 'port']); if (k.err) return false;
    out.push(NOT_SIM); return true;
  }
  if (S.proc === 'ospf3') {
    const k = kw(t[0], ['router-id', 'log-adjacency-changes', 'area', 'passive-interface', 'auto-cost', 'redistribute']); if (k.err) return false;
    if (k.v === 'log-adjacency-changes') return true;
    if (k.v !== 'router-id') { out.push(NOT_SIM); return true; }
    if (neg) { c.ospf3.rid = null; return true; }
    if (!validIp(t[1])) { out.push(t[1] ? errOut('invalid', line, 1) : '% Incomplete command.'); return true; }
    c.ospf3.rid = t[1];
    if (R.rid3 && R.rid3 !== t[1]) out.push('% OSPFv3: Reload or use "clear ipv6 ospf process" command, for this to take effect');
    else R.rid3 = t[1];
    W.ospf3.converged = false; log('IOS', 'info', `${r}: OSPFv3 router-id ${t[1]}`); return true;
  }
  if (S.proc === 'bgp') {
    const k = kw(t[0], ['neighbor', 'network', 'bgp', 'synchronization', 'auto-summary', 'redistribute', 'timers', 'address-family']);
    if (k.err) return false;
    const b = c.bgp, off = neg ? 1 : 0; W.bgp.converged = false;
    if (k.v === 'neighbor') {
      if (!t[1]) { out.push('% Incomplete command.'); return true; }
      if (!validIp(t[1])) { out.push(errOut('invalid', line, off + 1)); return true; }
      if (neg && !t[2]) { if (!b.nbrs.some(n => n.ip === t[1])) { out.push(`% Specified neighbor does not exist`); return true; } b.nbrs = b.nbrs.filter(n => n.ip !== t[1]); log('IOS', 'warn', `${r}: no neighbor ${t[1]}`); return true; }
      const a2 = kw(t[2], ['remote-as', 'description', 'shutdown', 'update-source', 'ebgp-multihop', 'password', 'next-hop-self']);
      if (a2.err) { out.push(a2.err === 'incomplete' ? '% Incomplete command.' : errOut(a2.err, line, off + 2)); return true; }
      if (a2.v !== 'remote-as') { if (a2.v === 'description') return true; out.push(NOT_SIM); return true; }
      if (neg) { b.nbrs = b.nbrs.filter(n => n.ip !== t[1]); return true; }
      if (!t[3]) { out.push('% Incomplete command.'); return true; }
      const as = +t[3]; if (!/^\d+$/.test(t[3]) || !(as >= 1 && as <= 65535)) { out.push(errOut('invalid', line, 3)); return true; }
      if (Object.values(c.ifaces).some(i => i.ip === t[1])) { out.push('% Cannot configure the local system as neighbor'); return true; }
      const old = b.nbrs.find(n => n.ip === t[1]);
      if (old) old.as = as; else b.nbrs.push({ ip: t[1], as });
      log('IOS', 'info', `${r}(config-router)# neighbor ${t[1]} remote-as ${as} (${as === b.asn ? 'iBGP: mismo AS' : 'eBGP'})`);
      return true;
    }
    if (k.v === 'network') {
      if (!t[1]) { out.push('% Incomplete command.'); return true; }
      if (!validIp(t[1])) { out.push(errOut('invalid', line, off + 1)); return true; }
      let len;
      if (t[2]) {
        if (kw(t[2], ['mask']).err) { out.push(errOut('invalid', line, off + 2)); return true; }
        if (!t[3]) { out.push('% Incomplete command.'); return true; }
        len = maskToLen(t[3]); if (len == null) { out.push(errOut('invalid', line, off + 3)); return true; }
      } else len = classfulLen(t[1]);
      // IOS keeps exactly what was typed; it is only advertised if that exact prefix is in the routing table.
      const same = n => n.net === t[1] && n.len === len;
      if (neg) b.nets = b.nets.filter(n => !same(n)); else if (!b.nets.some(same)) b.nets.push({ net: t[1], len });
      log('IOS', 'info', `${r}(config-router)# ${neg ? 'no ' : ''}network ${t[1]} mask ${lenToMask(len)}`);
      return true;
    }
    if (k.v === 'bgp') {
      const a2 = kw(t[1], ['router-id', 'log-neighbor-changes']); if (a2.err) { out.push(a2.err === 'incomplete' ? '% Incomplete command.' : errOut(a2.err, line, off + 1)); return true; }
      if (a2.v === 'router-id') { if (neg) { b.rid = null; return true; } if (!validIp(t[2])) { out.push(t[2] ? errOut('invalid', line, off + 2) : '% Incomplete command.'); return true; } b.rid = t[2]; bgpClear(r); return true; }
      return true;
    }
    if (k.v === 'synchronization' || k.v === 'auto-summary') return true;   // defaults in IOS 15: no synchronization, no auto-summary
    out.push(NOT_SIM); return true;
  }
  if (S.proc === 'ospf') {
    const k = kw(t[0], ['network', 'router-id', 'passive-interface', 'log-adjacency-changes', 'auto-cost', 'default-information']);
    if (k.err) return false;
    if (k.v === 'network') {
      if (!t[1] || !t[2] || !t[3] || !t[4]) { out.push('% Incomplete command.'); return true; }
      if (!validIp(t[1]) || !validIp(t[2]) || kw(t[3], ['area']).err) { out.push(errOut('invalid', line)); return true; }
      const area = /^\d+$/.test(t[4]) ? String(+t[4]) : validIp(t[4]) ? (ip2i(t[4]) + '') : null;
      if (area == null) { out.push(errOut('invalid', line)); return true; }
      const w = ip2i(t[2]), net = i2ip((ip2i(t[1]) & ~w) >>> 0);
      const key = net + ' ' + t[2];
      if (neg) c.ospf.nets = c.ospf.nets.filter(n => n.net + ' ' + n.wild !== key);
      else { c.ospf.nets = c.ospf.nets.filter(n => n.net + ' ' + n.wild !== key); c.ospf.nets.push({ net, wild: t[2], area }); }
      log('IOS', 'info', `${r}(config-router)# ${neg ? 'no ' : ''}network ${net} ${t[2]} area ${area}`);
      ospfOnChange(); return true;
    }
    if (k.v === 'router-id') {
      if (neg) { c.ospf.rid = null; return true; }
      if (!validIp(t[1])) { out.push(t[1] ? errOut('invalid', line) : '% Incomplete command.'); return true; }
      c.ospf.rid = t[1];
      if (R.rid && R.rid !== t[1]) out.push('% OSPF: Reload or use "clear ip ospf process" command, for this to take effect');
      else { R.rid = t[1]; ospfOnChange(); }
      return true;
    }
    if (k.v === 'log-adjacency-changes') return true;
    out.push(NOT_SIM); return true;
  }
  return false;
}

// ---------------- IPv6 (Guía 4) ----------------
const NO_V6 = '% IPv6 routing not enabled';
const NORTRID3 = pid => `%OSPFv3-4-NORTRID: OSPFv3 process ${pid} could not pick a router-id,\nplease configure manually`;
function ensureOspf3(r, pid, out) {
  const R = W.routers[r], c = R.running;
  if (c.ospf3 && c.ospf3.pid !== pid) { out.push(NOT_SIM + ' (un solo proceso OSPFv3 por router)'); return false; }
  if (!c.ospf3) { c.ospf3 = { pid, rid: null }; R.rid3 = null; W.ospf3.converged = false; log('IOS', 'info', `${r}: ipv6 router ospf ${pid}`); if (!rid3(r)) out.push(NORTRID3(pid)); }
  return true;
}
// global config: ipv6 unicast-routing · ipv6 router rip <name> · ipv6 router ospf <pid> · ipv6 route (not simulated)
function v6Global(r, t, neg, line, out) {
  const R = W.routers[r], S = R.sess, c = R.running, off = neg ? 2 : 1;
  const k = kw(t[0], ['unicast-routing', 'router', 'route', 'host', 'cef']); if (k.err) { out.push(k.err === 'incomplete' ? '% Incomplete command.' : errOut(k.err, line, off)); return; }
  if (k.v === 'unicast-routing') { c.v6routing = !neg; W.ripng.converged = false; W.ospf3.converged = false; log('IOS', 'info', `${r}: ${neg ? 'no ' : ''}ipv6 unicast-routing`); snapshot(true); return; }
  if (k.v === 'route') { out.push(NOT_SIM + ' (rutas estáticas IPv6: Guía 4)'); return; }
  if (k.v !== 'router') { out.push(NOT_SIM); return; }
  const p = kw(t[1], ['rip', 'ospf', 'eigrp']); if (p.err) { out.push(p.err === 'incomplete' ? '% Incomplete command.' : errOut(p.err, line, off + 1)); return; }
  if (p.v === 'rip') {
    if (!t[2]) { out.push('% Incomplete command.'); return; }
    if (neg) { if (c.ripng && c.ripng.name === t[2]) { c.ripng = null; W.ripng.routes[r].clear(); W.ripng.converged = false; } return; }
    if (!c.v6routing) { out.push(NO_V6); return; }
    if (c.ripng && c.ripng.name !== t[2]) { out.push(NOT_SIM + ' (un solo proceso RIPng por router)'); return; }
    if (!c.ripng) { c.ripng = { name: t[2] }; W.ripng.converged = false; log('IOS', 'info', `${r}: ipv6 router rip ${t[2]}`); }
    S.mode = 'router'; S.proc = 'ripng'; return;
  }
  if (p.v === 'ospf') {
    const pid = +t[2]; if (!t[2]) { out.push('% Incomplete command.'); return; } if (!/^\d+$/.test(t[2]) || !(pid >= 1 && pid <= 65535)) { out.push(errOut('invalid', line, off + 2)); return; }
    if (neg) { if (c.ospf3 && c.ospf3.pid === pid) { c.ospf3 = null; R.rid3 = null; W.ospf3.converged = false; } return; }
    if (!c.v6routing) { out.push(NO_V6); return; }
    if (!ensureOspf3(r, pid, out)) return;
    S.mode = 'router'; S.proc = 'ospf3'; return;
  }
  out.push(NOT_SIM);
}
// interface: ipv6 address X/len · ipv6 enable · ipv6 rip <name> enable · ipv6 ospf <pid> area <a>
function v6If(r, ifn, i, t, neg, line, out) {
  const R = W.routers[r], c = R.running, off = neg ? 2 : 1;
  const k = kw(t[0], ['address', 'enable', 'rip', 'ospf', 'nd']); if (k.err) { out.push(k.err === 'incomplete' ? '% Incomplete command.' : errOut(k.err, line, off)); return; }
  const changed = () => { W.ripng.converged = false; W.ospf3.converged = false; snapshot(true); };
  if (k.v === 'address') {
    if (neg && !t[1]) { i.v6 = []; changed(); return; }
    if (!t[1]) { out.push('% Incomplete command.'); return; }
    const p = parsePrefix6(t[1]);
    if (!p) { out.push(valid6(t[1]) ? (t[2] ? errOut('invalid', line, off + 2) : '% Incomplete command.') : errOut('invalid', line, off + 1)); return; }
    if (t[2]) { const x = kw(t[2], ['link-local', 'eui-64', 'anycast']); out.push(x.err ? errOut('invalid', line, off + 2) : NOT_SIM); return; }
    if (isLinkLocal(p.addr)) { out.push(NOT_SIM + ' (direcciones link-local manuales)'); return; }
    const txt = fmt6(p.addr, true);
    i.v6 = i.v6 || [];
    if (neg) { i.v6 = i.v6.filter(x => !(x.addr === txt && x.len === p.len)); changed(); return; }
    for (const [n, o] of Object.entries(c.ifaces)) {
      if (!o.v6) continue;
      if (n === ifn) continue;
      for (const x of o.v6) { const l = Math.min(p.len, x.len), other = parse6(x.addr); if (net6(p.addr, l) === net6(other, l)) { out.push(`% ${fmt6(net6(p.addr, p.len), true)}/${p.len} is overlapping with ${fmt6(net6(other, x.len), true)}/${x.len} on ${longIf(n)}`); return; } }
    }
    // the same address typed again with another prefix length replaces the old one
    i.v6 = i.v6.filter(x => x.addr !== txt); i.v6.push({ addr: txt, len: p.len });
    log('IOS', 'info', `${r} ${ifn}: ipv6 address ${txt}/${p.len}`); changed(); return;
  }
  if (k.v === 'enable') { i.v6on = !neg; changed(); return; }
  if (k.v === 'rip') {
    if (!t[1]) { out.push('% Incomplete command.'); return; }
    if (neg) { delete i.ripng; changed(); return; }
    const e = kw(t[2], ['enable', 'default-information', 'metric-offset', 'summary-address']); if (e.err) { out.push(e.err === 'incomplete' ? '% Incomplete command.' : errOut(e.err, line, off + 2)); return; }
    if (e.v !== 'enable') { out.push(NOT_SIM); return; }
    if (!c.v6routing) { out.push(NO_V6); return; }
    if (!c.ripng) { c.ripng = { name: t[1] }; log('IOS', 'info', `${r}: el proceso RIPng «${t[1]}» se crea al habilitarlo en ${ifn}.`); }
    i.ripng = t[1]; log('IOS', 'info', `${r} ${ifn}: ipv6 rip ${t[1]} enable`); changed(); return;
  }
  if (k.v === 'ospf') {
    if (neg) { delete i.ospf3; changed(); return; }
    const pid = +t[1]; if (!t[1]) { out.push('% Incomplete command.'); return; } if (!/^\d+$/.test(t[1]) || !(pid >= 1 && pid <= 65535)) { out.push(errOut('invalid', line, off + 1)); return; }
    if (kw(t[2], ['area']).err) { out.push(t[2] ? errOut('invalid', line, off + 2) : '% Incomplete command.'); return; }
    const area = /^\d+$/.test(t[3] || '') ? String(+t[3]) : validIp(t[3] || '') ? String(ip2i(t[3])) : null;
    if (area == null) { out.push(t[3] ? errOut('invalid', line, off + 3) : '% Incomplete command.'); return; }
    if (!c.v6routing) { out.push(NO_V6); return; }
    if (!ensureOspf3(r, pid, out)) return;
    i.ospf3 = { pid, area }; log('IOS', 'info', `${r} ${ifn}: ipv6 ospf ${pid} area ${area}`); changed(); return;
  }
  out.push(NOT_SIM);
}
