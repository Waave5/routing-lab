/* NETLAB · La Jaula — simulation engine (public API).
   Pure JS, no DOM. Single source of truth for cabling, link state, IOS config,
   routing (RIP / OSPF), ARP and packet forwarding. The 3D scene and every panel
   only read from here. Import it as a namespace: `import * as NET from './engine/index.js'`. */
import { ip2i, i2ip, netStr, majorOf, classfulLen, validIp, maskToLen, lenToMask, wildOf, sameNet, hms } from './ip.js';
import { longIf, isLoop } from './topology.js';

export { W, init } from './world.js';
export { ROUTERS, PHYS, PATCH_PORTS, ROWS, COLS, expected } from './topology.js';
export { addCable, removeCable, cableAt, otherEnd, label, ifStatus, ifUp, linkLed, hostLinkUp, ethPeer, hostPeer, consoleRouterOf } from './cabling.js';
export { routingTable, learnedCount } from './routing.js';
export { ripOn } from './rip.js';
export { ospfOn, ridOf, OSPF_PHASES } from './ospf.js';
export { tick, busy } from './clock.js';
export { setHost, hostPing, hostTrace } from './packets.js';
export { cli, consoleAttach, prompt, dirty } from './ios/cli.js';
export { showRoute } from './ios/show.js';
export { complete } from './ios/complete.js';
export { buildBroken, challengeStatus, CAUSES, FAULT_KINDS } from './challenge.js';
export const util = { ip2i, i2ip, netStr, majorOf, classfulLen, validIp, maskToLen, lenToMask, wildOf, sameNet, longIf, isLoop, hms };
