import { snapshot } from './cabling.js';
import { clone } from './ip.js';
import { PATCH_PORTS, ROUTERS, blankCfg, pcsOf } from './topology.js';

export let W;
export function log(cat, level, msg) { W.log.push({ t: W.time, cat, level, msg }); if (W.log.length > 800) W.log.shift(); }
export function emit(r, text) { W.consoleOut.push({ r, text }); }

export function init(X, Y, topo = 't1') {
  W = {
    X, Y, topo, pcs: pcsOf(topo), time: 0, routers: {}, hosts: {}, patch: {}, cables: [], log: [], consoleOut: [], events: [],
    arp: {}, status: {}, cableSeq: 1, ipId: 0x1a00,
    rip: { routes: {}, lastAds: {}, round: 0, converged: false, delta: {} },
    ospf: { phase: 0, adjs: [], fullKeys: [], lsas: {}, netLsas: {}, seq: {}, lsdb: {}, spf: {}, routes: {}, installedAt: 0 },
    bgp: { sess: {}, adjIn: {}, loc: {}, version: {}, converged: true, notified: {} },
    ripng: { routes: {}, round: 0, converged: true }, ospf3: { full: [], adjs: [], routes: {}, since: {}, warned: {}, converged: true },
    progress: {}, visited: {}, stp: {}, lastTrace: null, speedTicks: 0,
  };
  for (const r of ROUTERS) {
    W.routers[r] = { id: r, running: blankCfg(), startup: null, booted: false, sess: { mode: 'user', iface: null, proc: null, pending: null }, rid: null };
    W.rip.routes[r] = new Map(); W.ripng.routes[r] = new Map(); W.arp[r] = {};
  }
  // R1 still has the previous group's configuration saved in NVRAM.
  const Yo = Y === 9 ? 4 : 9;
  const old = W.routers.R1;
  old.running.hostname = 'R1';
  old.running.ifaces['G0/0'] = { ip: '192.168.10.' + Yo, len: 24, shut: false };
  old.running.ifaces['G0/1'] = { ip: '192.168.20.' + Yo, len: 24, shut: true };
  old.running.ifaces['G0/2'] = { ip: '10.10.10.1', len: 24, shut: false };
  old.running.rip = { version: 2, nets: ['10.0.0.0', '192.168.10.0'], autoSummary: true };
  old.startup = clone(old.running); old.booted = true;

  // Lab stations. PC-0's jack and COM port are an assumption (the guides don't say): confirm with the lab staff.
  W.hosts.PC0 = { id: 'PC0', ip: null, len: null, gw: null, com: 'COM5', jack: 'D05', real: true, station: 'D' };
  W.hosts.PC1 = { id: 'PC1', ip: null, len: null, gw: null, com: 'COM4', jack: 'B05', real: true, station: 'B' };
  W.hosts.PC2 = { id: 'PC2', ip: null, len: null, gw: null, com: 'COM3', jack: 'F05', real: true, station: 'F' };
  W.arp.PC0 = {}; W.arp.PC1 = {}; W.arp.PC2 = {};
  PATCH_PORTS.forEach((p, i) => {
    const st = { D05: 'PC0', B05: 'PC1', F05: 'PC2' }[p];
    if (st) { W.patch[p] = st; return; }
    const id = 'H-' + p;
    // Other stations: Windows PCs without static config (APIPA 169.254.0.0/16). Link comes up, nobody useful answers.
    W.hosts[id] = { id, ip: `169.254.${(i * 37) % 250 + 1}.${(i * 91) % 250 + 2}`, len: 16, gw: null, jack: p, real: false, station: p[0] };
    W.patch[p] = id; W.arp[id] = {};
  });
  snapshot(false);
  log('SIM', 'info', `Jaula lista. Sección ${X}, grupo ${Y}. R1 conserva la configuración guardada por el grupo anterior.`);
}
