// =====================================================================
// IOS context-sensitive help ("?").
//   "show ?"      → options that can follow "show"
//   "sh?"         → keywords that start with "sh"
//   "show ip ro?" → keywords after "show ip" that start with "ro"
// Each node: d = description, k = keyword children, a = [argName, argDesc, nextNode] for a value, cr = can run here.
// =====================================================================
import { errOut } from './cli.js';

const CR = { cr: true };
const n = (d, k, extra) => ({ d, k: k || null, ...extra });
const leaf = d => n(d, null, CR);
const arg = (d, name, desc, next = CR) => n(d, null, { a: [name, desc, next] });
const IP = ['A.B.C.D', 'IP address'];

const SHOW = {
  arp: leaf('ARP table'),
  clock: leaf('Display the system clock'),
  'flash:': leaf('display information about flash: file system'),
  history: leaf('Display the session command history'),
  interfaces: n('Interface status and configuration', { GigabitEthernet: arg('GigabitEthernet IEEE 802.3z', '<0-0>', 'GigabitEthernet interface number'), Loopback: arg('Loopback interface', '<0-2147483647>', 'Loopback interface number') }, CR),
  ip: n('IP information', {
    arp: leaf('IP ARP table'),
    bgp: n('BGP information', { summary: leaf('Summary of BGP neighbor status'), neighbors: leaf('Detailed information on TCP and BGP neighbor connections') }, CR),
    interface: n('IP interface status and configuration', { brief: leaf('Brief summary of IP status and configuration') }),
    ospf: n('OSPF information', {
      database: leaf('Database summary'),
      interface: n('Interface information', { brief: leaf('Brief summary of OSPF interface information') }, CR),
      neighbor: leaf('Neighbor list'),
    }, CR),
    protocols: leaf('IP routing protocol process parameters and statistics'),
    rip: n('IP RIP show commands', { database: leaf('IPv4 RIP database') }),
    route: leaf('IP routing table'),
  }),
  ipv6: n('IPv6 information', {
    interface: n('IPv6 interface status and configuration', { brief: leaf('Brief summary') }),
    ospf: n('OSPF information', { interface: n('Interface information', { brief: leaf('Brief summary of OSPF interface information') }, CR), neighbor: leaf('Neighbor list') }, CR),
    protocols: leaf('IPv6 Routing Protocols'),
    rip: n('RIP routing protocol status', { database: leaf('RIP private database') }, CR),
    route: leaf('Show IPv6 route table entries'),
  }),
  protocols: leaf('Active network routing protocols'),
  'running-config': n('Current operating configuration', null, { cr: true, priv: true }),
  'startup-config': n('Contents of startup configuration', null, { cr: true, priv: true }),
  version: leaf('System hardware and software status'),
};
const TERMINAL = n('Set terminal line parameters', {
  history: n('Enable and control the command history function', { size: arg('Set history buffer size', '<0-256>', 'Size of history buffer') }, CR),
  length: arg('Set number of lines on a screen', '<0-512>', 'Number of lines on screen (0 for no pausing)'),
});
const EXEC_USER = {
  enable: leaf('Turn on privileged commands'),
  exit: leaf('Exit from the EXEC'),
  logout: leaf('Exit from the EXEC'),
  ping: arg('Send echo messages', 'WORD', 'Ping destination address or hostname'),
  show: n('Show running system information', SHOW),
  terminal: TERMINAL,
  traceroute: arg('Trace route to destination', 'WORD', 'Trace route to destination address or hostname'),
};
const EXEC_PRIV = {
  ...EXEC_USER,
  clear: n('Reset functions', { ipv6: n('IPv6', { ospf: n('OSPF clear commands', { process: leaf('Reset OSPF process') }) }), ip: n('IP', { bgp: n('Clear BGP connections', { '*': leaf('Clear all peers') }), ospf: n('OSPF clear commands', { process: leaf('Reset OSPF process') }) }) }),
  configure: n('Enter configuration mode', { terminal: leaf('Configure from the terminal') }, CR),
  copy: n('Copy from one file to another', { 'running-config': n('Copy from current system configuration', { 'startup-config': leaf('Copy to startup configuration') }), 'startup-config': n('Copy from startup configuration', { 'running-config': leaf('Update (merge with) current system configuration') }) }),
  debug: n('Debugging functions (see also \'undebug\')', { ip: n('IP information', { rip: leaf('RIP protocol transactions') }), all: leaf('Enable all debugging') }),
  disable: leaf('Turn off privileged commands'),
  erase: n('Erase a filesystem', { 'startup-config': leaf('Erase contents of configuration memory') }),
  no: n('Disable debugging functions', { debug: n('Disable debugging functions', { all: leaf('Disable all debugging'), ip: n('IP information', { rip: leaf('RIP protocol transactions') }) }) }),
  reload: leaf('Halt and perform a cold restart'),
  undebug: n('Disable debugging functions (see also \'debug\')', { all: leaf('Disable all debugging'), ip: n('IP information', { rip: leaf('RIP protocol transactions') }) }),
  write: n('Write running configuration to memory', { memory: leaf('Write to NV memory') }, CR),
};
const IFNAME = { GigabitEthernet: arg('GigabitEthernet IEEE 802.3z', '<0-0>', 'GigabitEthernet interface number'), Loopback: arg('Loopback interface', '<0-2147483647>', 'Loopback interface number') };
const CONFIG = {
  do: n('To run exec commands in config mode', EXEC_PRIV),
  end: leaf('Exit from configure mode'),
  exit: leaf('Exit from configure mode'),
  hostname: arg('Set system\'s network name', 'WORD', 'This system\'s network name'),
  interface: n('Select an interface to configure', IFNAME),
  ipv6: n('Global IPv6 configuration commands', { route: leaf('Configure static routes'), router: n('Enable an IPV6 routing process', { ospf: arg('Open Shortest Path First (OSPF)', '<1-65535>', 'Process ID'), rip: arg('IPv6 Routing Information Protocol', 'WORD', 'User selected string identifying this process') }), 'unicast-routing': leaf('Enable unicast routing') }),
  ip: n('Global IP configuration subcommands', { 'domain-lookup': leaf('Enable IP Domain Name System hostname translation'), route: leaf('Establish static routes'), routing: leaf('Enable IP routing') }),
  no: n('Negate a command or set its defaults', { hostname: leaf('Set system\'s network name'), interface: n('Select an interface to configure', IFNAME), ip: n('Global IP configuration subcommands', { 'domain-lookup': leaf('Enable IP Domain Name System hostname translation') }), router: n('Enable a routing process', { bgp: arg('Border Gateway Protocol (BGP)', '<1-65535>', 'Autonomous system number'), rip: leaf('Routing Information Protocol (RIP)'), ospf: arg('Open Shortest Path First (OSPF)', '<1-65535>', 'Process ID') }) }),
  router: n('Enable a routing process', { bgp: arg('Border Gateway Protocol (BGP)', '<1-65535>', 'Autonomous system number'), eigrp: leaf('Enhanced Interior Gateway Routing Protocol (EIGRP)'), ospf: arg('Open Shortest Path First (OSPF)', '<1-65535>', 'Process ID'), rip: leaf('Routing Information Protocol (RIP)') }),
};
const IFMODE = {
  ipv6: n('IPv6 interface subcommands', { address: arg('Configure IPv6 address on interface', 'X:X:X:X::X/<0-128>', 'IPv6 prefix'), enable: leaf('Enable IPv6 on interface'), ospf: arg('OSPF interface commands', '<1-65535>', 'Process ID', n(null, { area: arg('Set the OSPF area ID', '<0-4294967295>', 'OSPF area ID as a decimal value') })), rip: arg('Configure RIP routing protocol', 'WORD', 'User selected string identifying this process', n(null, { enable: leaf('Enable/disable RIP routing') })) }),
  description: arg('Interface specific description', 'LINE', 'Up to 240 characters describing this interface'),
  exit: leaf('Exit from interface configuration mode'),
  ip: n('Interface Internet Protocol config commands', { address: arg('Set the IP address of an interface', ...IP, arg(null, 'A.B.C.D', 'IP subnet mask')), 'proxy-arp': leaf('Enable proxy ARP') }),
  no: n('Negate a command or set its defaults', { ip: n('Interface Internet Protocol config commands', { address: leaf('Set the IP address of an interface'), 'proxy-arp': leaf('Enable proxy ARP') }), shutdown: leaf('Shutdown the selected interface') }),
  shutdown: leaf('Shutdown the selected interface'),
};
const RIPMODE = {
  'auto-summary': leaf('Enable automatic network number summarization'),
  exit: leaf('Exit from routing protocol configuration mode'),
  network: arg('Enable routing on an IP network', 'A.B.C.D', 'Network number'),
  no: n('Negate a command or set its defaults', { 'auto-summary': leaf('Enable automatic network number summarization'), network: arg('Enable routing on an IP network', 'A.B.C.D', 'Network number'), version: leaf('Set routing protocol version') }),
  version: arg('Set routing protocol version', '<1-2>', 'version'),
};
const OSPF_AREA = arg('Set the OSPF area ID', '<0-4294967295>', 'OSPF area ID as a decimal value');
const OSPFMODE = {
  exit: leaf('Exit from routing protocol configuration mode'),
  'log-adjacency-changes': leaf('Log changes in adjacency state'),
  network: arg('Enable routing on an IP network', 'A.B.C.D', 'Network number', arg(null, 'A.B.C.D', 'OSPF wild card bits', n(null, { area: OSPF_AREA }))),
  no: n('Negate a command or set its defaults', { network: arg('Enable routing on an IP network', 'A.B.C.D', 'Network number', arg(null, 'A.B.C.D', 'OSPF wild card bits', n(null, { area: OSPF_AREA }))), 'router-id': leaf('router-id for this OSPF process') }),
  'router-id': arg('router-id for this OSPF process', 'A.B.C.D', 'OSPF router-id in IP address format'),
};

const BGP_NBR = arg('Specify a neighbor router', 'A.B.C.D', 'Neighbor address', n(null, { 'remote-as': arg('Specify a BGP neighbor', '<1-65535>', 'AS of remote neighbor'), description: arg('Neighbor specific description', 'LINE', 'Up to 80 characters describing this neighbor') }, CR));
const BGP_NET = arg('Specify a network to announce via BGP', 'A.B.C.D', 'Network number', n(null, { mask: arg('Network mask', 'A.B.C.D', 'Network mask') }, CR));
const BGPMODE = {
  bgp: n('BGP specific commands', { 'log-neighbor-changes': leaf('Log neighbor up/down and reset reason'), 'router-id': arg('Override configured router identifier (peers will reset)', 'A.B.C.D', 'Manually configured router identifier') }),
  exit: leaf('Exit from routing protocol configuration mode'),
  neighbor: BGP_NBR,
  network: BGP_NET,
  no: n('Negate a command or set its defaults', { neighbor: BGP_NBR, network: BGP_NET, synchronization: leaf('Perform IGP synchronization'), 'auto-summary': leaf('Enable automatic network number summarization') }),
};
const RIPNGMODE = { exit: leaf('Exit from IPv6 RIP configuration mode'), 'maximum-paths': arg('Forward packets over multiple paths', '<1-64>', 'Number of paths'), no: n('Negate a command or set its defaults', {}) };
const OSPF3MODE = { exit: leaf('Exit from OSPF configuration mode'), 'log-adjacency-changes': leaf('Log changes in adjacency state'), 'router-id': arg('router-id for this OSPF process', 'A.B.C.D', 'OSPF router-id in IP address format'), no: n('Negate a command or set its defaults', { 'router-id': leaf('router-id for this OSPF process') }) };
const MODEOF = proc => proc === 'ospf' ? OSPFMODE : proc === 'bgp' ? BGPMODE : proc === 'ripng' ? RIPNGMODE : proc === 'ospf3' ? OSPF3MODE : RIPMODE;
function rootFor(mode, proc) {
  if (mode === 'user') return EXEC_USER;
  if (mode === 'priv') return EXEC_PRIV;
  if (mode === 'config') return CONFIG;
  if (mode === 'if') return { ...CONFIG, ...IFMODE };
  if (mode === 'router') return { ...CONFIG, ...MODEOF(proc) };
  return EXEC_USER;
}
const visible = (k, priv) => Object.entries(k || {}).filter(([, v]) => !v.priv || priv);
function list(node, priv) {
  const rows = visible(node.k, priv).map(([w, v]) => [w, v.d || '']);
  if (node.a) rows.push([node.a[0], node.a[1]]);
  if (node.cr) rows.push(['<cr>', '']);
  const w = Math.max(...rows.map(r => r[0].length), 4) + 2;
  return rows.map(([a, b]) => ('  ' + a.padEnd(w) + b).trimEnd()).join('\n');
}

// line: the full text including the trailing "?"; returns the help text.
export function contextHelp(mode, proc, line, priv) {
  const body = line.slice(0, line.lastIndexOf('?'));
  const partial = !/\s$/.test(body) && body.trim() !== '';           // "sh?" → complete a word
  const words = body.trim().split(/\s+/).filter(Boolean);
  const done = partial ? words.slice(0, -1) : words, pre = partial ? words[words.length - 1].toLowerCase() : '';
  // In a config submode "?" lists only that mode's commands, but global commands still work there.
  const own = mode === 'if' ? IFMODE : mode === 'router' ? MODEOF(proc) : null;
  let node = { k: own && !done.length ? { ...own, exit: own.exit } : rootFor(mode, proc) }, p = priv || mode !== 'user';
  for (let i = 0; i < done.length; i++) {
    const w = done[i].toLowerCase();
    if (i === 0 && w === 'do' && mode !== 'user' && mode !== 'priv') { node = { k: EXEC_PRIV }; p = true; continue; }
    const keys = visible(node.k, p).map(([x]) => x), hit = keys.filter(x => x.toLowerCase().startsWith(w)), exact = keys.find(x => x.toLowerCase() === w);
    if (exact || hit.length === 1) { node = node.k[exact || hit[0]]; continue; }
    if (hit.length > 1) return `% Ambiguous command: "${done.slice(0, i + 1).join(' ')}"`;
    if (node.a) { node = node.a[2]; continue; }                         // a value (IP, name, number)
    if (i === 0) return '% Unrecognized command';
    return errOut('invalid', body, i);
  }
  if (partial) {
    const m = visible(node.k, p).map(([x]) => x).filter(x => x.toLowerCase().startsWith(pre));
    if (m.length) return m.join('  ');
    if (node.a) return node.a[0];
    return done.length ? errOut('invalid', body, done.length) : '% Unrecognized command';
  }
  if (!node.k && !node.a) return '  <cr>';
  return list(node, p);
}
