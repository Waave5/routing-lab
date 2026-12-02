/* NETLAB · La Jaula — simulation engine (public API).
   Pure JS, no DOM. Single source of truth for cabling, link state, IOS config,
   routing (RIP / OSPF), ARP and packet forwarding. The 3D scene and every panel
   only read from here. Import it as a namespace: `import * as NET from './engine/index.js'`. */
import { ip2i, i2ip, netStr, majorOf, classfulLen, validIp, maskToLen, lenToMask, wildOf, sameNet, hms } from './ip.js';
import { longIf, isLoop } from './topology.js';

export { W, init } from './world.js';
export { ROUTERS, PHYS, PATCH_PORTS, ROWS, COLS, PCS, SW, SW_PORTS, vlanOf, vlanRange, expected, pcName, pcsOf, topoOf } from './topology.js';
export { bgpTable, bgpRid, nbrIface } from './bgp.js';
export { addCable, cableName, removeCable, cableAt, otherEnd, label, ifStatus, ifUp, linkLed, hostLinkUp, hostDup, ethPeer, ethPeers, lanMembers, hostPeer, hostPeers, consoleRouterOf, l2Path, cablingCheck, cablingDone, cablingExport, isSwitch, stpState } from './cabling.js';
export { routingTable, learnedCount } from './routing.js';
export { ripOn } from './rip.js';
export { ospfOn, ridOf, OSPF_PHASES } from './ospf.js';
export { tick, busy } from './clock.js';
export { setHost, hostPing, hostTrace, hostArp } from './packets.js';
export { cli, consoleAttach, prompt, dirty } from './ios/cli.js';
export { showRoute } from './ios/show.js';
export { complete } from './ios/complete.js';
export { buildBroken, challengeStatus, CAUSES, FAULT_KINDS } from './challenge.js';
export const util = { ip2i, i2ip, netStr, majorOf, classfulLen, validIp, maskToLen, lenToMask, wildOf, sameNet, longIf, isLoop, hms };
export { parse6, fmt6, valid6, sameNet6 } from './ipv6/addr.js';
export { routingTable6, learned6, linkLocal } from './ipv6/route6.js';
export { setHost6, hostPing6, hostTrace6, hostLL, effV6, stripZone, linkPing6 } from './ipv6/packets6.js';
export { rid3, ospf3On } from './ipv6/ospf3.js';
export { ripngOn } from './ipv6/ripng.js';
