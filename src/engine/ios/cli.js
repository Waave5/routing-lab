import { snapshot } from '../cabling.js';
import { complete } from './complete.js';
import { showCmd } from './show.js';
import { clone, i2ip, ip2i, majorOf, maskOf, maskToLen, netOf, netStr, validIp } from '../ip.js';
import { ospfOnChange, ridOf } from '../ospf.js';
import { routerPing, routerTrace } from '../packets.js';
import { lookup } from '../routing.js';
import { PHYS, blankCfg, isLoop, longIf } from '../topology.js';
import { W, log } from '../world.js';

// =====================================================================
// IOS command line
// =====================================================================
export function prompt(r) { const R = W.routers[r], m = R.sess.mode; return R.running.hostname + ({ user: '>', priv: '#', config: '(config)#', if: '(config-if)#', router: '(config-router)#' }[m]); }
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
      W.rip.routes[r].clear(); W.arp[r] = {}; delete W.ospf.routes[r];
      log('IOS', 'warn', `${r} reinicia con ${R.startup ? 'la configuración guardada' : 'configuración vacía'}.`);
      snapshot(true); W.consoleOut = W.consoleOut.filter(x => x.r !== r);
      return bootText(r);
    }
    if (p === 'translating') { S.pending = null; return `% Unknown command or computer name, or unable to find computer address\n${prompt(r)}`; }
    if (p === 'clearospf') { S.pending = null; if (a === 'yes' || a === 'y') { R.rid = null; log('OSPF', 'info', `${r}: proceso OSPF reiniciado; Router ID = ${ridOf(r) || '(ninguno)'}.`); W.ospf.fullKeys = []; ospfOnChange(); } return prompt(r); }
  }
  if (!R.booted) return consoleAttach(r);
  const toks = line.trim().split(/\s+/).filter(Boolean);
  if (!toks.length) return prompt(r);
  S.hist = S.hist || []; S.hist.push(line.trim()); if (S.hist.length > 10) S.hist.shift();
  if (toks[toks.length - 1] === '?' || line.endsWith('?')) { out.push(helpFor(S.mode)); return done(); }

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
export function helpFor(mode) {
  return {
    user: '  enable      Turn on privileged commands\n  exit        Exit from the EXEC\n  ping        Send echo messages\n  show        Show running system information\n  traceroute  Trace route to destination',
    priv: '  clear       Reset functions\n  configure   Enter configuration mode\n  copy        Copy from one file to another\n  debug       Debugging functions (see also \'undebug\')\n  disable     Turn off privileged commands\n  erase       Erase a filesystem\n  exit        Exit from the EXEC\n  no          Disable debugging functions\n  ping        Send echo messages\n  reload      Halt and perform a cold restart\n  show        Show running system information\n  traceroute  Trace route to destination\n  undebug     Disable debugging functions (see also \'debug\')\n  write       Write running configuration to memory',
    config: '  do          To run exec commands in config mode\n  end         Exit from configure mode\n  exit        Exit from configure mode\n  hostname    Set system\'s network name\n  interface   Select an interface to configure\n  ip          Global IP configuration subcommands\n  no          Negate a command or set its defaults\n  router      Enable a routing process',
    if: '  description Interface specific description\n  exit        Exit from interface configuration mode\n  ip          Interface Internet Protocol config commands\n  no          Negate a command or set its defaults\n  shutdown    Shutdown the selected interface',
    router: '  auto-summary Enable automatic network number summarization\n  exit        Exit from routing protocol configuration mode\n  network     Enable routing on an IP network\n  no          Negate a command or set its defaults\n  router-id   router-id for this OSPF process (OSPF)\n  version     Set routing protocol version (RIP)',
  }[mode];
}
export const USER_OPTS = ['enable', 'exit', 'logout', 'ping', 'show', 'disable', 'traceroute'];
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
    case 'ping': { if (!toks[1]) { out.push('% Incomplete command.'); return; } if (!validIp(toks[1])) { out.push('% Unrecognized host or address, or protocol not running.'); return; } out.push(routerPing(r, toks[1])); return; }
    case 'show': out.push(showCmd(r, toks.slice(1), line, priv)); return;
    case 'configure': { const t = kw(toks[1] || 'terminal', ['terminal', 'memory', 'network']); if (t.v !== 'terminal') { out.push(t.err ? errOut(t.err, line) : NOT_SIM); return; } S.mode = 'config'; out.push('Enter configuration commands, one per line.  End with CNTL/Z.'); return; }
    case 'copy': { const a = kw(toks[1], ['running-config', 'startup-config']), b = kw(toks[2], ['running-config', 'startup-config']); if (a.err || b.err) { out.push(errOut(a.err || b.err, line)); return; } if (a.v === 'running-config' && b.v === 'startup-config') { S.pending = 'copy'; out.push('Destination filename [startup-config]? '); return 'raw'; } out.push(NOT_SIM); return; }
    case 'write': { R.startup = clone(R.running); out.push('Building configuration...\n[OK]'); log('IOS', 'ok', `${r}: configuración guardada en NVRAM.`); return; }
    case 'erase': { const a = kw(toks[1], ['startup-config', 'nvram:']); if (a.err) { out.push(errOut(a.err, line)); return; } S.pending = 'erase'; out.push('Erasing the nvram filesystem will remove all configuration files! Continue? [confirm]'); return 'raw'; }
    case 'reload': { if (dirty(r)) { S.pending = 'savebeforereload'; out.push('\nSystem configuration has been modified. Save? [yes/no]: '); } else { S.pending = 'reload'; out.push('Proceed with reload? [confirm]'); } return 'raw'; }
    case 'traceroute': { if (!toks[1]) { out.push('% Incomplete command.'); return; } if (!validIp(toks[1])) { out.push('% Unrecognized host or address, or protocol not running.'); return; } out.push(routerTrace(r, toks[1])); return; }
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
    case 'clear': { if (toks.slice(1).join(' ').toLowerCase().replace(/\s+/g, ' ').match(/^ip ospf( \d+)? process$/)) { S.pending = 'clearospf'; out.push('Reset ALL OSPF processes? [no]: '); return 'raw'; } out.push(NOT_SIM); return; }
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
        if (!c.ospf) { c.ospf = { pid, rid: null, nets: [] }; R.rid = null; log('IOS', 'info', `${r}: router ospf ${pid}`); if (!ridOf(r)) out.push('%OSPF-4-NORTRID: OSPF process ' + pid + ' failed to allocate unique router-id and cannot start'); ospfOnChange(); }
        S.mode = 'router'; S.proc = 'ospf'; return;
      }
      out.push(NOT_SIM); return;
    }
    case 'no': {
      const k2 = kw(toks[1], ['router', 'hostname', 'interface', 'ip']); if (k2.err) { out.push(errOut(k2.err, line)); return; }
      if (k2.v === 'router') {
        const pr = kw(toks[2], ['rip', 'ospf']); if (pr.err) { out.push(errOut(pr.err, line)); return; }
        if (pr.v === 'rip') { c.rip = null; W.rip.routes[r].clear(); log('IOS', 'warn', `${r}: no router rip`); }
        else { c.ospf = null; R.rid = null; delete W.ospf.routes[r]; log('IOS', 'warn', `${r}: no router ospf`); ospfOnChange(); }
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
    default: out.push(NOT_SIM);
  }
}
export function ifCmd(r, toks, line, out) {
  const R = W.routers[r], S = R.sess, ifn = S.iface, i = R.running.ifaces[ifn];
  const neg = toks[0].toLowerCase() === 'no', t = neg ? toks.slice(1) : toks;
  const k = kw(t[0], ['ip', 'shutdown', 'description', 'duplex', 'speed', 'interface', 'clock', 'ipv6', 'bandwidth']);
  if (k.err) return false;
  switch (k.v) {
    case 'shutdown': i.shut = !neg; log('IOS', 'info', `${r} ${ifn}: ${neg ? 'no ' : ''}shutdown`); snapshot(true); return true;
    case 'ip': {
      const a = kw(t[1], ['address', 'ospf']); if (a.err) { out.push(errOut(a.err, line)); return true; }
      if (a.v === 'ospf') { out.push(NOT_SIM); return true; }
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
      if (!validIp(t[1])) { out.push(errOut('invalid', line)); return true; }
      const maj = majorOf(t[1]);
      if (neg) c.rip.nets = c.rip.nets.filter(n => n !== maj); else if (!c.rip.nets.includes(maj)) c.rip.nets.push(maj);
      log('IOS', 'info', `${r}(config-router)# ${neg ? 'no ' : ''}network ${t[1]}${maj !== t[1] ? `  → IOS la guarda como la red con clase ${maj}` : ''}`);
      return true;
    }
    if (k.v === 'version') { if (neg) { c.rip.version = null; return true; } if (t[1] !== '1' && t[1] !== '2') { out.push(t[1] ? errOut('invalid', line) : '% Incomplete command.'); return true; } c.rip.version = +t[1]; log('IOS', 'info', `${r}: RIP version ${t[1]}`); return true; }
    if (k.v === 'auto-summary') { c.rip.autoSummary = !neg; return true; }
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
