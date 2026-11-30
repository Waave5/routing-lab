import { PRIV_OPTS, USER_OPTS } from './cli.js';
import { W } from '../world.js';

// =====================================================================
// Tab completion (IOS completes a unique prefix; otherwise it leaves the line as is)
// =====================================================================
export const MODE_OPTS = { config: ['hostname', 'interface', 'router', 'no', 'ip', 'do', 'end', 'exit'], if: ['ip', 'shutdown', 'no', 'description', 'exit', 'interface'], router: ['network', 'version', 'auto-summary', 'router-id', 'neighbor', 'no', 'exit'] };
export const SHOW_OPTS = ['running-config', 'startup-config', 'ip', 'interfaces', 'version', 'protocols', 'history', 'clock', 'flash:', 'controllers'];
export function complete(r, line) {
  const S = W.routers[r].sess, toks = line.split(/\s+/), last = toks[toks.length - 1].toLowerCase();
  if (!last) return line;
  let opts = null; const prev = toks.slice(0, -1).map(x => x.toLowerCase());
  const base = prev[0] === 'do' ? prev.slice(1) : prev;
  const exec = S.mode === 'user' || S.mode === 'priv' || prev[0] === 'do';
  if (!base.length) opts = exec ? (S.mode === 'user' ? USER_OPTS : PRIV_OPTS) : MODE_OPTS[S.mode];
  else if (base.length === 1 && 'show'.startsWith(base[0])) opts = SHOW_OPTS;
  else if (base.length === 2 && 'show'.startsWith(base[0]) && base[1] === 'ip') opts = ['route', 'interface', 'protocols', 'ospf', 'rip', 'bgp'];
  else if (base.length === 3 && 'show'.startsWith(base[0]) && base[1] === 'ip' && base[2] === 'bgp') opts = ['summary', 'neighbors'];
  else if (base.length === 2 && 'neighbor'.startsWith(base[0]) && base[0].length >= 3) opts = ['remote-as'];
  else if (base.length === 2 && 'network'.startsWith(base[0]) && base[0].length >= 3) opts = ['mask'];
  else if (base.length === 1 && 'configure'.startsWith(base[0]) && base[0].length >= 4) opts = ['terminal'];
  else if (base.length === 1 && 'copy'.startsWith(base[0])) opts = ['running-config', 'startup-config'];
  else if (base.length === 2 && 'copy'.startsWith(base[0])) opts = ['running-config', 'startup-config'];
  else if (base.length === 1 && 'interface'.startsWith(base[0]) && base[0].length >= 3) opts = ['gigabitethernet', 'loopback'];
  if (!opts) return line;
  const m = opts.filter(o => o.startsWith(last));
  if (m.length !== 1) return line;
  const full = m[0] === 'gigabitethernet' ? 'GigabitEthernet' : m[0] === 'loopback' ? 'Loopback' : m[0];
  return toks.slice(0, -1).concat(full).join(' ') + (/ethernet|loopback/i.test(full) ? '' : ' ');
}
