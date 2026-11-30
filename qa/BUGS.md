# NETLAB · La Jaula: bugs and conceptual errors

QA pass on 2026-11-29 against the Vite dev server (`npx vite --port 5180`), headless Chrome (swiftshader), puppeteer-core. All findings were reproduced through real clicks and key presses unless noted otherwise. `npm test` passes (11/11). None of the issues below is covered by those tests.

Severity scale: **blocker** (the student cannot continue), **major** (wrong behaviour or a dead end that a typical student will hit), **minor** (cosmetic or rare), **conceptual-error** (the app teaches something that differs from real Cisco IOS or Windows, or from the guides; this matters for the all-or-nothing "no conceptual errors" bonus).

File:line references point to the current files under `netlab/src`.

## Round 14 · final switch pass — 2026-11-30, dev server :5199

Fresh pages, one headless Chrome at a time, 1366×800, real clicks and keys. Module URLs were resolved with their `?t=` query, as in round 13.

### Re-checks of round 13

| Bug | Status | Evidence |
|---|---|---|
| BUG-76 cable between two VLAN groups | **FIXED** | Fa0/7 (VLAN 10) ↔ Fa0/15 (VLAN 20): both ends go through listening, then both forward. PC-1's broadcast domain now holds R2 G0/1, R3 G0/1 and PC-2. Pings are unaffected (routed, TTL 253/125), and the Red log shows R2 and R3 ignoring each other's RIP updates (wrong subnet), as IOS does ([r14-cross-group](screenshots/r14-cross-group.png)). Fa0/5↔Fa0/6 (same group) still ends forwarding/blocking. «Qué simula» and the Referencia now speak of «dos puertos del mismo grupo» and explain the merge. |
| BUG-77 ARP cache follows the link | **FIXED** | (A) Unplugging PC-1's jack empties its cache: `arp -a` gives «No se encontraron entradas ARP.». After re-plugging, while the port is amber, only the static entries remain and ping says «Host de destino inaccesible». After «Paso», the port forwards, the ping works and the gateway shows as dynamic again ([r14-replug-amber](screenshots/r14-replug-amber.png)). (B) `shutdown` on R2 G0/1 removes its G0/1 entries from `show ip arp`. After `no shutdown` only the router's own address returns. PC-1 still has the gateway cached, so its ping during listening gives «Tiempo de espera agotado» ×4, and R2's ping to PC-1 gives «.....», all as on real gear. (V) With the student's own VLAN mistake (B05 → Fa0/19), ping says «Host de destino inaccesible», `arp -a` shows no gateway, and the Guía «Revisa:» names both groups. |
| BUG-78 paused clock | **FIXED** | The local-test hint, the Referencia «LED del switch en ámbar» row, onboarding page 3 and «Qué simula» all say the clock must run (or press «Paso»). |
| Unverified note (2911 wording) | **Done** | `show interfaces`: «Full Duplex, 100Mbps» towards SW5, «Full Duplex, 1Gbps» router to router, «Auto Duplex, Auto Speed» on the unused G0/2. BW and DLY are as in round 13. |

### Regression pass
- **Topology 1 / RIPv1 at 1366:** **8/8.** Gateway pings work, PC-1→PC-2 gives 2 timeouts then replies (ARP at each hop), and tracert shows 4 hops ([r14-t1-done](screenshots/r14-t1-done.png)).
- **Jaula rota (RIP, 1 fault): three loads, three 100/100, SW5 accepted for the cable faults:**
  - VLAN fault (RIP-1-81948): PC-2's `arp -a` has no gateway, which pins down the diagnosis.
  - Wrong jack (RIP-1-15148): PC-1 gives «medios desconectados» and «No se encontraron entradas ARP».
  - `shutdown` (RIP-1-66957): R2 G0/0, reported on R2.
  - Every challenge loads with all ports forwarding. The re-plugged port goes through STP after the fix, and the challenge still completes.
- **Errors:** zero console or page errors.

### BUG-79 · A stray cable that bridges two VLAN groups is not flagged by the Guía
- **Severity:** minor (UX)
- **Steps:** finished Topology 1 → cable SW5 Fa0/7 ↔ Fa0/15.
- **Actual:** the cabling step stays ✓, although the two LANs now share one broadcast domain. That is the same situation the Guía flags as «la LAN de R2 y la de R3 están en el mismo grupo» when both are plugged into one group. In IPv4 nothing breaks. In IPv6, R2 and R3 would become RIPng/OSPFv3 neighbours over the LAN.
- **Expected:** «Revisa: el cable SW5 Fa0/7 ↔ Fa0/15 une los grupos VLAN 10 y 20: las dos LAN quedan en un solo dominio de broadcast».
- **Where:** `src/engine/cabling.js` `cablingCheck` (it doesn't look at SW5↔SW5 cables).

**Round 14 verdict: ready to publish: yes.** All round-13 findings are fixed and verified, the regression pass is clean, and I found no conceptual errors. The only open item is BUG-79 (minor UX).

## Round 13 · switch SW5 fixes — 2026-11-30, dev server :5199

Same student approach as round 12: fresh pages, real clicks and keys, mostly at 1366×800, plus 1920, 1024 and 390 for the switch view.

**Test-harness note:** after the dev's HMR updates, Vite serves the app's modules with a `?t=` query on fresh pages too. So `import('/src/scene/index.js')` returned a separate, uninitialised copy. I resolved the module URLs from `performance.getEntriesByType('resource')` before reading the scene or engine. A student never sees this, but other test scripts can be fooled by it.

### Re-checks of round 12

| Bug | Status | Evidence |
|---|---|---|
| BUG-65 ports behind the faceplate | **FIXED** | Plugs and port LEDs now sit on SW5's drawn holes (green, and amber visible) ([r13-sw-zoom](screenshots/r13-sw-zoom.png), [r13-stp-amber](screenshots/r13-stp-amber.png)). All 24 ports hover with their own tooltip at 1920, 1366, 1024 and 390. Every cable I placed by clicking a port went into the port I clicked. |
| BUG-66 1000 Mb/s towards the 2960 | **FIXED** | R2 G0/1 → SW5: «BW 100000 Kbit/sec, DLY 100 usec … Full-duplex, 100Mb/s». R2 G0/0 → R1 stays at 1000 Mb/s, BW 1000000, DLY 10 ([r13-show-int](screenshots/r13-show-int.png)). |
| BUG-67 no STP | **FIXED** (see BUG-76 to BUG-78) | Re-plugging B05 with the clock paused: the Fa0/2 tooltip says «STP escuchando (LED ámbar, aún no reenvía)», the LED is amber, and ping gives «Host de destino inaccesible». One «Paso» later it is forwarding and the ping works. `shutdown`/`no shutdown` on R2 G0/1 puts Fa0/1 back in listening while R2 says up/up (as on real gear), and R2's `ping` to PC-1 gives «.....». A Fa0/5↔Fa0/6 cable keeps Fa0/6 «bloqueado por STP: bucle (LED ámbar)» ([r13-loop](screenshots/r13-loop.png)). «Qué simula», Referencia («LED del switch en ámbar») and the local-test hint explain it. |
| BUG-68 VLAN groups shown as fact | **FIXED** | «supuesto» now appears in onboarding pages 1 and 3, the cabling hints, the Guía «Switch» row («grupos supuestos»), the SW5 and port tooltips, the Referencia row and the VLAN-fault explanation. «Qué simula» now states what would happen on a flat switch: in IPv4 any port works, and in IPv6 R2 and R3 become RIPng/OSPFv3 neighbours. That matches what I saw in round 12. |
| BUG-69 `show ip arp` / `arp -a` | **FIXED** (see BUG-77) | R2 `show ip arp` and `show arp` list its own addresses with age «-» and learned ones with age «0», in correct IOS format, and `show ip ?` lists «arp». On the PC, `arp -a` prints the Windows layout («Interfaz: … --- 0xb», dynamic gateway plus the static .255, 224.0.0.22 and 255.255.255.255 entries). In the VLAN fault, PC-2's table has no gateway entry, and without link it says «No se encontraron entradas ARP.». `arp` and `arp -d` print the usage plus «% NETLAB: solo se simula «arp -a»», which is honest. |
| BUG-70 wrong jack | **FIXED** | Moving the Fa0/2 cable to B06 gives «Revisa: SW5 Fa0/2 llega a la toma B06, no a B05 (PC-1).» The same happens from Fa0/3. A cable from the other LAN's group (Fa0/12→B06) still gives no line, which is acceptable. |
| BUG-71 Auto-MDIX | **FIXED** | The cabling hint gives the classic rule and says the 2911 and 2960 have Auto-MDIX. A crossover to SW5 is still accepted. The «Cruzado» button tooltip doesn't mention it; that is fine as it is. |
| BUG-72 diagram labels | **FIXED** | No «· SW5» suffixes. Caption: «Las LAN (router ↔ PC) pasan por el switch SW5, que no se dibuja: es capa 2.» |
| BUG-73 SW5 location | **FIXED** | «rack de switches, el segundo desde abajo, sobre SW6». |
| BUG-74 narrow screens | **FIXED** | Port pitch is 57.8×46.4 px at 1920, 34.9×28.0 at 1366, 26.0×20.9 at 1024 and 17.8×14.3 at 390 ([r13-w390-switches](screenshots/r13-w390-switches.png)). The VLAN labels at 390 are small but readable. |
| BUG-75 stale text | **FIXED** | Onboarding page 1 lists RIP, OSPF, RIPng, OSPFv3 and BGP. «Qué simula» covers IPv6 (ND, RA, SLAAC) and eBGP. |

### Regression checks
- **Topology 1 / RIPv1 at 1366, demo-like flow:**
  - Every step passes. I skipped PC-2's gateway ping on purpose, so the counter read 7/8 ([r13-t1-rip-done](screenshots/r13-t1-rip-done.png)).
  - First end-to-end ping: «agotado» ×3, then a reply. That matches IOS dropping the packet that triggers ARP at each of the 3 hops.
  - While the clock runs, each typing pause lets STP settle, so in practice a student who cables and then configures never sees amber.
- **Topology 3 / BGP:** 8/8. Both sessions are Established, and all three PC pairs ping.
- **Jaula rota:** loads already settled (all LEDs green and forwarding).
  - VLAN fault (code RIP-1-55429): `arp -a` on PC-2 shows no gateway, which is the new, correct evidence. SW5 was accepted as the device. 100/100.
  - Wrong-jack fault (code RIP-1-23148): PC-2 shows «medios desconectados». SW5 was accepted. 100/100.
  - After fixing either fault, the re-plugged port goes through STP, and the first ping after the fix is 1/4. This is realistic and still completes the challenge.
- **Errors:** zero console or page errors in every run.

### BUG-76 · A cable between two SW5 ports of different VLAN groups is "blocked by STP"
- **Severity:** conceptual-error (minor, edge case)
- **Steps:** cable SW5 Fa0/7 (VLAN 10) ↔ Fa0/20 (VLAN 30).
- **Actual:** Fa0/20 is «bloqueado por STP: bucle (LED ámbar)», and the two groups stay separate. «Qué simula» and the Referencia say any cable between two ports of the same switch is blocked.
- **Expected:** with PVST+ (one spanning tree per VLAN), access ports in different VLANs form no loop in either VLAN's tree.
  - Each port sends the BPDU of its own VLAN. Fa0/20 even sees VLAN 10's lower bridge ID as root.
  - Both ports forward, and the cable **bridges VLAN 10 and VLAN 30 into one broadcast domain**.
  - Only a cable inside one group (like Fa0/5↔Fa0/6, which the app gets right) is a loop that STP blocks.
  - Either model the merge, or limit the blocking to same-VLAN cables and change the texts accordingly.
- **Where:** `src/engine/cabling.js:62` (blocks whenever both ends are SW5), `src/ui/guide.js:93`, `src/ui/reference.js` («LED del switch en ámbar» row).

### BUG-77 · The PC's ARP cache survives a link-down, and ping ignores it
- **Severity:** conceptual-error (minor)
- **Steps:** PC-1 working, so `arp -a` shows 192.168.30.1 as dynamic. Pause the clock, unplug the SW5 Fa0/2↔B05 cable and plug it back (PC-1's NIC loses link), then run `arp -a` and `ping 192.168.30.1` while Fa0/2 is still amber.
- **Actual:** `arp -a` still lists «192.168.30.1  00-01-64-03-a8-12  dinámico», while ping answers «Host de destino inaccesible» (the ARP-failure message). Router ARP entries also come back after a `shutdown`/`no shutdown`: `showArp` only hides entries while the interface is down.
- **Expected:**
  - Windows flushes the neighbour cache of an interface when its media disconnects, so the table should be empty after a re-plug, which matches «inaccesible».
  - When an entry *is* cached and the frames are dropped further on (link up, switch port still listening, or after `no shutdown`), Windows sends to the cached MAC and prints «Tiempo de espera agotado para esta solicitud» until the entry expires.
  - IOS removes an interface's ARP entries when it goes down.
  - Today a student comparing `arp -a` with the ping output gets contradictory evidence.
- **Where:** `src/engine/packets.js:14-43` (`arpResolve` always re-resolves; the cache is display-only) and the link-down path in `src/engine/cabling.js` `snapshot`.

### BUG-78 · With the clock paused, an amber port stays amber forever, and the hints only say «espera»
- **Severity:** minor (UX)
- **Steps:** pause («El reloj de la simulación avanza solo; pausa para mirar con calma»), re-cable a LAN, ping.
- **Actual:** the port stays «STP escuchando» indefinitely. The local-test hint and the Referencia say «Espera a que se ponga verde», which never happens while paused.
- **Expected:** add «(con el reloj en marcha, o pulsa Paso)» to the hint and the amber tooltip, or show «en pausa» in the tooltip.
- **Where:** `src/ui/tasks.js:14/22/30`, `src/scene/index.js:320`.

**Note to verify, not counted:** the app prints «Full-duplex, 1000Mb/s» / «100Mb/s», the classic IOS wording. Captures I remember from ISR G2 2911 routers on IOS 15 read «Full Duplex, 1Gbps / 100Mbps, media type is RJ45». The previous rounds already used the current wording, so please check it against a real 2911 output before the pitch.

**Round 13 verdict: ready to publish: no.** It is close. All eleven round-12 findings are fixed and verified, with no regressions in RIP, BGP or Jaula rota. But two new conceptual errors remain open, and the bonus is all-or-nothing:
- BUG-76: a cable between two VLAN groups is blocked by STP, when on a real 2960 it bridges the two VLANs.
- BUG-77: the ARP cache that `arp -a` shows contradicts the ping output.

Both appear only in edge cases and are small to fix or to disclose in «Qué simula». Once they are, the verdict becomes yes. BUG-78 is UX polish.

## Round 12 · switch SW5 — 2026-11-30, dev server :5199

Same new student, headless Chrome (swiftshader), real clicks and keys, at 1366×800 plus 1920, 1024 and 390 for the switch view. Port positions came from `Scene.portScreen()`. I confirmed every target with the hover tooltip before clicking, and I read engine state only to verify outcomes. The walkthrough was left unset on the first run, so it opened.

### What works (checked through the UI)

| Area | Result |
|---|---|
| Topology 1 / RIPv1, full journey | **8/8.** I filled the plan table, cabled through SW5 (R2 G0/1→Fa0/1, Fa0/2→B05, R3 G0/1→Fa0/9, Fa0/10→F05), consoled into all 3 routers, then did the IOS config, the PCs, local pings, RIP, PC-1→PC-2 ping and tracert (4 hops, TTL 125) ([r12-t1-rip-done](screenshots/r12-t1-rip-done.png)). |
| Topology 2 / RIPng | **8/8.** SLAAC from the RA before any static address (`2002:abcd:1435:c1:…`, gateway `fe80::…%11`). Next hops are FE80::, and tracert takes 4 hops ([r12-ripng-done](screenshots/r12-ripng-done.png)). |
| Topology 3 / BGP | **8/8.** Three LANs in VLAN 10/20/30 (D05, B05, F05). Both sessions are Established with 2 prefixes each, and all three PC pairs ping ([r12-bgp-done](screenshots/r12-bgp-done.png)). |
| 2a PC-1 in another VLAN group (Fa0/19, and Fa0/12 = R3's group) | Switch LEDs green, `ipconfig` shows the IP (no «medios desconectados»), R2 G0/1 up/up. `ping` gives «Respuesta desde 192.168.30.123: Host de destino inaccesible» ×4 with «recibidos = 4», as real Windows does. The Guía says «Revisa: R2 G0/1 está en SW5 Fa0/1 (VLAN 10) y PC-1 en Fa0/19 (VLAN 30): grupos distintos del switch, no se ven.» ✔ |
| 2b both LANs in VLAN 10 | Layer 3 still works (gateway pings and PC-1→PC-2), which is right. RIPv1 updates between R2 and R3 on the shared LAN are ignored («el origen no está en la subred de su interfaz G0/1»), as IOS `validate-update-source` does. In IPv6 (RIPng), R2 learns D1::/64 from R3's link-local across the shared LAN: that is also real behaviour. Guía: «Revisa: la LAN de R2 y la de R3 están en el mismo grupo (VLAN 10)…» ✔ |
| 2c R2 G0/1 straight to B05 | Works at layer 3 and is flagged: «Revisa: R2 G0/1 va directo a la toma B05: en la topología la LAN pasa por el switch (SW5).» ✔ |
| 2d router→switch cable missing | R2 G0/1 down/down with its LED off. PC-1 stays «conectada» (Fa0/2 green). Ping gives «Host de destino inaccesible». No «Revisa:», as the spec says for a missing cable. ✔ |
| 2f `shutdown` on R2 G0/1 | R2 G0/1 is «administratively down», the SW5 Fa0/1 LED goes off, the PC keeps its IP and «conectada», and ping gives «Host de destino inaccesible». After `no shutdown`, everything is back. ✔ |
| Router in the wrong group (R2 G0/1 → Fa0/17, PC in Fa0/2) | «Revisa: R2 G0/1 está en SW5 Fa0/17 (VLAN 30) y PC-1 en Fa0/2 (VLAN 10)…» ✔ |
| Jaula rota · VLAN fault (code RIP-1-79136) | PC-2 was in Fa0/21 (VLAN 30). I diagnosed it with ipconfig, ping and port tooltips. **SW5 was accepted** as the device. After the fix: 100/100, and the explanation is correct ([r12-broken-vlan](screenshots/r12-broken-vlan.png)). |
| Jaula rota · wrong-jack fault (code RIP-1-43015) | Fa0/2 went to C05: PC-1 «medios desconectados», «PING: error en la transmisión. Error general.» SW5 was accepted. 100/100, and the explanation matches the engine (C05 has another station's PC, so the LED is lit). ✔ |
| SW5 tooltips, «Switches» preset | All 24 ports return their own «SW5 · FastEthernet0/n / VLAN x (puertos …)» at 1920, 1366, 1024 and 390 (but see BUG-65). Odd ports are on top, even below, Fa naming: correct for a 2960-24TT. |
| Errors | Zero console or page errors in every run. |

### BUG-65 · SW5's ports, plugs and LEDs are 36 cm behind the drawn faceplate: clicking a drawn port does nothing or picks another port
- **Severity:** major
- **Steps:** «Switches» preset at 1366×800. Hover the holes drawn on SW5's faceplate (first column x≈252, pitch ≈27.6 px, rows y≈440 / 463). Then pick R2 G0/1 with Directo and click the drawn Fa0/1 hole.
- **Actual:**
  - Drawn top-row column 2 says «FastEthernet0/2», column 3 says «0/4», column 6 says «0/12». Every drawn bottom-row hole shows only the switch body tooltip.
  - Clicking the drawn Fa0/1 connects nothing: no toast, no cable.
  - Cables that are plugged into SW5 disappear into the chassis: no plug head is visible, and **no port LED is ever visible** ([r12-sw-plugs-zoom](screenshots/r12-sw-plugs-zoom.png), [r12-s2-base](screenshots/r12-s2-base.png); compare SW6, whose decorative plug is visible).
  - The real pick targets are ~20 px up and to the right of the holes, smaller (22 px pitch), and work only because picking goes through the box.
  - A student who clicks what they see either fails or plugs into the wrong VLAN group, and can't use the LED to check.
- **Expected:** the port meshes, plugs and LEDs sit on the faceplate, under the drawn holes.
- **Where:** `src/scene/index.js:118-120`. The `face` group is at z = 0.002, and `addPort()` uses only `v.x, v.y` (the `RACK_Z + 0.004` in `swPort()` is dropped). `RACK_Z = 0.36` (`:41`) is where SW5's front is.

### BUG-66 · A 2911 port cabled to the 2960 reports 1000 Mb/s
- **Severity:** conceptual-error
- **Steps:** Topology 1 cabled through SW5 → R3# `show interfaces g0/1`.
- **Actual:** «BW 1000000 Kbit/sec … Full-duplex, 1000Mb/s, media type is RJ45» on a link whose other end is a FastEthernet port.
- **Expected:** a GigabitEthernet port on a Fast Ethernet switch port negotiates **100 Mb/s**: «BW 100000 Kbit/sec», «Full-duplex, 100Mb/s». Router-to-router links stay at 1000. The OSPF cost with reference bandwidth 100 is 1 either way, so only the output is wrong.
- **Where:** `src/engine/ios/show.js:132` (hard-coded speed and BW).

### BUG-67 · No spanning tree: SW5 ports forward and light green at once (a loop cable too)
- **Severity:** conceptual-error (undisclosed simplification)
- **Steps:** cable R2 G0/1 → SW5 Fa0/1 (or do `no shutdown`), then ping right away. Also try a cable from SW5 Fa0/5 to Fa0/6.
- **Actual:**
  - The port LED is green at once, and the very first ping works.
  - The loop cable is accepted with both LEDs green and no effect ([r12-loop-cable](screenshots/r12-loop-cable.png)).
  - «Qué simula» does not mention STP.
- **Expected:** on a Catalyst 2960 with the default PVST+, an access port without PortFast goes through listening and learning (~30 s, port LED **amber**) before forwarding. Pings in those first seconds fail, which students see in the real cage. On a self-loop, one of the two ports stays blocking (amber). Either model this or disclose it, e.g. in «Simplificaciones»: «el switch reenvía de inmediato; en el real, STP tarda ~30 s (LED ámbar) antes de pasar tráfico».
- **Where:** `src/engine/cabling.js:137` (`linkLed` for SW) and `src/ui/guide.js:92-93`.

### BUG-68 · The one-switch-with-VLAN-groups assumption is stated as fact everywhere except one collapsed note
- **Severity:** conceptual-error (honesty of the model)
- **Steps:** read, as a student does:
  1. onboarding page 3 («Sus puertos están en tres grupos (VLAN 10, 20 y 30)…»);
  2. the cabling hint;
  3. the Guía «Switch» row («SW5 · Catalyst 2960 … VLAN 10: Fa0/1–8 …»);
  4. the SW5 tooltip («el switch de tu grupo · VLAN 10: …»);
  5. the Referencia row «Todos los LED verdes, pero el PC no llega a su gateway → grupos (VLAN) distintos»;
  6. the Jaula rota VLAN fault and its explanation.
- **Actual:**
  - Only the collapsed «Qué simula este prototipo y qué no» says «Esa separación es un supuesto: confirma con el monitor».
  - Onboarding page 1 says «Los errores se comportan como en la jaula real: si algo no funciona aquí, tampoco funcionaría allá.»
  - If the lab's 2960 has its factory configuration (every port in VLAN 1), two of the app's rules don't match the real cage: the graded Jaula rota fault «PC en un grupo equivocado» would ping fine there, and the «mismo grupo» rule would not apply.
  - Wording such as «el switch de tu grupo» with fixed VLAN numbers also reads as if the VLANs were part of the course content.
- **Expected:** a short qualifier wherever the groups are presented: «(supuesto del simulador: así separamos las LAN con un solo switch; confirma con el monitor cómo está el switch real)». It belongs at least in onboarding page 3, the cabling hint, the Guía «Switch» row and the SW5 tooltip. Also add one sentence to the Jaula rota VLAN explanation (e.g. «si el switch real tiene todos los puertos en la VLAN 1, esta falla no existiría allá»). The onboarding page 1 promise also needs softening for this point.
- **Where:** `src/ui/onboarding.js:22`, `src/ui/tasks.js:10/20/26`, `src/scene/index.js:117`, `src/ui/reference.js:61`, `src/ui/broken.js:65`, `src/ui/guide.js:93`.

### BUG-69 · `show ip arp` and `arp -a` are reported as non-existent commands
- **Severity:** conceptual-error
- **Steps:** R2# `show ip arp`; on PC-1 `arp -a`.
- **Actual:** IOS answers «% Invalid input detected at '^' marker.» Windows answers «"arp" no se reconoce como un comando interno o externo, programa o archivo por lotes ejecutable.» ([r12-s2-a-vlan30](screenshots/r12-s2-a-vlan30.png))
- **Expected:** both commands exist on the real gear, so the app should not say they don't. They are also the natural evidence for the new VLAN fault: no ARP entry for the gateway on the PC, and nothing from the PC in R2's ARP table. Implement them, or at least answer with the app's own «este comando existe … pero no se simula» (`NOT_SIM`), as other unsimulated IOS commands already do.
- **Where:** `src/engine/ios/show.js:195` (`show ip` subcommand list has no `arp`); `src/ui/terminal.js:194` (unknown Windows command fallback).

### BUG-70 · Wrong jack gives no «Revisa:» line
- **Severity:** minor
- **Steps:** correct Topology 1, then move the SW5 Fa0/2 cable from B05 to B06.
- **Actual:** the Guía shows only «3 de 4 listos». The check classifies it as «la toma B05 no tiene cable», a "missing cable" case, so no hint is shown, although the student did lay the cable (into the wrong jack). Fa0/2's LED stays green, because B06 has another station's PC.
- **Expected:** «Revisa: SW5 Fa0/2 llega a la toma B06, no a B05 (PC-1)». This is the most typical patch-panel mistake, and the LED does not reveal it.
- **Where:** `src/engine/cabling.js:186-187` (the jack-missing branch doesn't look at where the switch-side cable went).

### BUG-71 · A crossover cable to the switch is accepted with no word about Auto-MDIX
- **Severity:** minor (teaching)
- **Steps:** cable R2 G0/1 → SW5 Fa0/1 with «Cruzado».
- **Actual:** toast «Conectado», LEDs green, step ✓. The only text on cables is the hint «Por convención: router–switch y toma–switch con cable directo; router–router con cable cruzado.» There is no "Auto-MDIX" anywhere in the app. A student either concludes the cable type never matters, or gets confused that the "wrong" cable is accepted.
- **Expected:** accepting it is correct (the 2911 Gi ports and the 2960 Fa ports have Auto-MDIX on by default). Add one sentence to the hint and the Cruzado tooltip, e.g. «Con Auto-MDIX (2911 y 2960) el otro tipo también funciona, pero en la guía se usa la convención».
- **Where:** `src/ui/tasks.js:10/20/26`, `index.html:43`.

### BUG-72 · Red diagram: the «· SW5» suffix makes LAN labels collide in Topology 3
- **Severity:** minor (cosmetic)
- **Steps:** BGP lab cabled → Red tab.
- **Actual:** «192.168.10.0/24 · SW5» runs under R1's circle, and «192.168.40.0/24» runs into «192.168.50.0/24 · SW5» ([r12-bgp-red](screenshots/r12-bgp-red.png)).
- **Where:** `src/ui/network.js:30-33`.

### BUG-73 · «SW5 … (rack de switches, abajo)», but SW6 (also a Catalyst 2960, with a cable in it) is below it
- **Severity:** minor
- **Steps:** Guía «Switch» row → «Switches» preset.
- **Actual:** the bottom switch is SW6, another «Catalyst 2960» with another course's cable plugged in. SW5 is the second from the bottom ([r12-w1366-switches](screenshots/r12-w1366-switches.png)). Its tooltip does say «no lo uses».
- **Expected:** «penúltimo de abajo, encima de SW6».
- **Where:** `src/ui/guide.js:79` and `src/scene/index.js:96`.

### BUG-74 · «Switches» preset is not a close-up on narrow screens
- **Severity:** minor
- **Steps:** «Switches» at 1024×768 and 390×844.
- **Actual:**
  - The pick-target pitch is 17×14 px at 1024 and 12×10 px at 390.
  - At 390 the VLAN band labels are unreadable ([r12-w390-switches](screenshots/r12-w390-switches.png)).
  - Combined with BUG-65, the switch is hard to cable on a phone.
- **Expected:** a closer framing of SW5 alone on narrow 3D areas.

### BUG-75 · Onboarding and «Qué simula» still describe only RIP/OSPF
- **Severity:** minor (stale text)
- **Actual:**
  - Onboarding page 1: «configurar RIP u OSPF en tres routers Cisco».
  - «Qué simula»: «RIPv1/v2, OSPF de un área con DR/BDR, ARP e ICMP».
  - Neither mentions IPv6 (RIPng/OSPFv3, RA/SLAAC) or BGP, though both are in the app.
- **Where:** `src/ui/onboarding.js`, `src/ui/guide.js:92`.

**Round 12 verdict: ready to publish: no.** BUG-65 makes the new switch hard to use as drawn: clicking the drawn ports fails or picks the wrong port, and no plug or LED is visible. Four conceptual errors also put the "no conceptual errors" bonus at risk: BUG-66 (1000 Mb/s), BUG-67 (no STP, undisclosed), BUG-68 (VLAN assumption presented as fact) and BUG-69 (real commands reported as non-existent). BUG-67 and BUG-68 can be closed with text. The engine itself (VLAN isolation, ARP, RIP/RIPng/OSPF/BGP over the switch, all six cabling mistakes) behaved correctly in every case I tried.

## Round 11 · rediseño (fixes) — 2026-11-30, fresh dev server :5193

| Item | Status | Evidence |
|---|---|---|
| BUG-58 the cable card covered lab ports at 1366×800 | **FIXED** | **Full labs at 1366×800 through the UI:** RIPv1 **8/8** (R3 CONSOLE clicked from the «Routers» preset: «Conectado: PC-2 COM ↔ R3 CONSOLE»), BGP **8/8** (D05 cabled from «Patch panel»: «Conectado: R1 G0/0 ↔ patch panel D05»), RIPng **8/8**. **Hit test:** I projected every lab port (R1–R3 CON and G0/0–G0/2; B05, D05, F05; PC-0, PC-1, PC-2 COM) at each preset, checked `elementFromPoint`, then hovered. Every port returns the canvas and its own tooltip ([r11-w1366-routers](screenshots/r11-w1366-routers.png)). |
| BUG-59 «Puestos» covered at 390 px | **FIXED** | «Puestos» is the topmost element at its centre and switches the view. All three PC COM ports, and every router and patch port, pass the same hit test at 390×844 ([r11-w390-desk](screenshots/r11-w390-desk.png)). |
| BUG-60 overlays crowding the 3D view at 1024 px | **FIXED** | One compact top bar plus a full-width hint bar. All lab ports pass the hit test at 1024×768 ([r11-w1024](screenshots/r11-w1024.png)). |
| BUG-61 «Jaula rota» from the dropdown | **FIXED** | From the Red tab it switches to Guía, and the header reads «Jaula rota». |
| BUG-62 focus after Esc | **FIXED** | Focus returns to `#topoBtn`; a click outside still closes the menu. |
| BUG-63 placeholder contrast | **FIXED** | The search and terminal placeholders are `rgb(139,144,152)`, the same grey as the notes that pass (≥4.79:1). |

**Re-checks:** the dropdown (Enter, Esc, outside click), the search (filtering steps while the clock ticks) and the RIPng lab at 1366 all still work. Zero console or page errors.

### BUG-64 · Port tooltips near the right edge of the 3D view are clipped
- **Severity:** minor (cosmetic)
- **Steps:** at 390 px, «Puestos» view → hover PC-2's COM port.
- **Actual:** the tooltip box is cut off at the stage edge («PC-2 / pue… / seri…»), so it can't be read ([r11-w390-desk](screenshots/r11-w390-desk.png)).
- **Expected:** the tooltip flips to the left of the cursor or is clamped inside the stage. At 1366 it just fits.

**Round 11 verdict:** **ready to publish: yes.** The only open item is cosmetic (BUG-64).

## Round 10 · rediseño — 2026-11-30, dev server :5181, `npm test` 34/34 passing

I checked the visual redesign as the same new student, with real clicks and keys at 1920, 1440, 1366, 1024, 768 and 390 px.

### Features that still work in the new design
- **Onboarding and header:** onboarding opens on the first visit and «¿Cómo se usa?» reopens it. The square Pausar / Paso / Reiniciar buttons keep their tooltips, and the play icon and aria-label toggle.
- **Topology dropdown:**
  - Lists the 3 topologies with their activities, plus «Jaula rota».
  - Closes on Esc and on a click outside.
  - Keyboard: Enter opens it, Tab moves into it.
  - All 5 activities switch correctly. Changing topology asks for confirmation once work exists; dismissing keeps everything, accepting resets.
- **Cabling:** the cable card works for Directo, Cruzado and Consola (tooltips explain each), toasts confirm each cable, port hover tooltips work, and selecting then unplugging a cable works.
- **Terminal:** PuTTY, Símbolo del sistema and Configuración IP (IPv4 and IPv6) all work, as do the busy bar and its «Ctrl+Shift+6» button, the real key chord, and the «Pedir pista» step buttons.
- **Full journeys at 1920×1080** (scenario screenshots `r10-j-*`):

  | Journey | Result | Red tab sections checked |
  |---|---|---|
  | RIPv1 | **8/8** | distance vectors, hop-by-hop ping, event log |
  | OSPF | all routing steps ✓ (7/8; the table step was not filled) | OSPF state, Dijkstra step-through |
  | BGP | **8/8** | «BGP · vector de rutas» |
  | RIPng | **8/8** | «IPv6 · tabla de R2» |
  | Jaula rota RIP-2-1 / RIP-2-54 | 92/100 and 100/100 | — |

  In Jaula rota the empty-report message, the success toast, staying on the Terminal tab, and the «Para la sustentación» explanations are all present.
- **Referencia:** renders, and search works in it.
- **Errors:** zero console or page errors.

### New search box
- Filters Guía steps and table rows, Referencia rows and Red log lines.
- Shows «Nada en esta pestaña coincide con «zzzz».» when nothing matches.
- Hidden on Terminal; the query is kept per tab.
- Survives clock ticks (the filter is re-applied after each re-render).
- Typing into an address-table input while a query is active keeps focus, and doesn't hide the row under the cursor.
- By design, a query in Guía also hides the X/Y and activity block. That's acceptable, because the query stays visible in the box.

### Lost functionality
- **None at 1920/1440.**
- **At 1366×800** (a typical student laptop), two ports needed by the labs can't be clicked from the camera presets, so you have to orbit or zoom to reach them (BUG-58).
- **At 390 px**, the «Puestos» camera button can't be clicked (BUG-59).

### BUG-58 · The cable card covers ports needed by the labs at 1366×800
- **Severity:** major. A student following the guided RIPv1 lab at 1366×800 gets stuck at «Entra por consola a R3».
- **Steps:**
  - «Routers» view: R3 CONSOLE sits under the card ([r10-06](screenshots/r10-06-card-covers-R3-console.png)).
  - «Patch panel» view: jack D05 (PC-0, Topology 3) sits under the card ([r10-07](screenshots/r10-07-card-covers-D05.png)).
- **Actual:** `elementFromPoint` returns the card's `SPAN.cap`, so the click selects nothing. The pending cable end stays, and the student's next click creates a wrong cable. My scripted RIPv1 lab got 3/8 at 1366×800 for exactly this reason, and 8/8 at 1920×1080.
- **Fix:** make the card collapsible or narrower, or move the Routers and Patch panel presets so those ports sit outside the bottom-left 300×240 px. Let clicks on empty parts of the card pass through to the 3D view.

### BUG-59 · At 390 px the cable bar covers the second row of camera buttons
- **Severity:** major on phones
- **Actual:** «Puestos» (`[data-cam="desk"]`) is under `.cables`. A tap at its centre hits the cable bar and nothing happens, so the PCs' COM ports can't be reached through the preset ([r10-w390](screenshots/r10-w390.png)).

### BUG-60 · At 1024 px the overlays crowd the 3D view
- **Severity:** minor
- **Actual:** the hint bar is squeezed into a 138-px-wide, 228-px-tall column beside the cable card, and the camera bar, cable card and hint bar together cover about 41 % of the stage ([r10-w1024](screenshots/r10-w1024.png)).
- **For comparison:** 24 % at 1366, 19 % at 1440, 11 % at 1920.

### BUG-61 · «Jaula rota» in the dropdown does nothing visible unless the Guía tab is open
- **Severity:** minor (UX)
- **Steps:** Red (or Terminal / Referencia) tab → topology dropdown → «Jaula rota (reto de diagnóstico)».
- **Actual:** the menu closes, the header still says «Topología 1 · 6.1 RIPv1», and the tab doesn't change. The challenge controls appear only if the student opens Guía ([r10-12](screenshots/r10-12-broken-from-menu-on-red.png)).
- **Fix:** switch to Guía, and/or show «Jaula rota» in the header.

### BUG-62 · After Esc closes the topology menu, focus isn't returned to `#topoBtn`
- **Severity:** minor (accessibility). Focus falls to `<body>`, so keyboard users lose their place.

### BUG-63 · The search placeholder is below 4.5:1 contrast
- **Severity:** minor (contrast). `rgb(111,117,125)` on the input background is about 3.7:1.

### Layout and contrast summary
- **Widths:** there is no horizontal page scroll and no clipped tab at any width. At 768/390 the page scrolls to the panel when Terminal opens.
- **Overlaps:** the cable card overlaps the hint bar at no width; it overlaps the camera bar only at 390 (BUG-59).
- **Small grey text:** every sample I measured passes WCAG 4.5:1:
  - `.note` on a card: 4.79:1
  - tab labels: 4.87:1
  - eyebrows, `small` and `th`: 5.49–5.65:1
- **Exception:** the search placeholder (BUG-63).

**Round 10 verdict:**
- **Ready to publish:** **not yet.** Fix BUG-58: at 1366×800, the most common laptop size, a student can't click R3's console port or PC-0's jack from the camera presets. Fix BUG-59 for phones too. The rest is polish.
- **Lost functionality:** nothing beyond the reach problems above. Every feature still works at large widths.

## Round 9 · IPv6 fixes (2) — 2026-11-29, dev server :5181, `npm test` 34/34 passing

| Item | Status | Evidence |
|---|---|---|
| BUG-49 link-local destinations | **FIXED** | PC-1 `ping fe80::201:64ff:fe03:a812` (R2 G0/1, same link) and `ping fe80::201:64ff:fe03:a812%11` both get 4/4 «Respuesta desde fe80::201:64ff:fe03:a812: tiempo=1ms». `tracert fe80::…%11` gives 1 hop. The link-local of R2's *other* interface (…a811%11) correctly gets «Host de destino inaccesible» (no Neighbor Discovery answer on this link). |
| BUG-55 global `ipv6` commands in interface mode | **FIXED** | `(config-if)# ipv6 unicast-routing` → `(config)#`; `(config-if)# ipv6 router ospf 1` → `(config-rtr)#`. `show run \| include unicast\|router-id` confirms both. |
| BUG-56 router ping to a link-local address | **FIXED** | `ping FE80::2E0:F7FF:FE1A:2B01` asks «Output Interface:». `g0/1` → `!!!!!`; `g0/0` (wrong link) → `.....`; `g9/9` → «% Invalid interface. Type words, 'n', or 'b'.»; the full name `gigabitEthernet0/0` is accepted. |
| BUG-57 ADJCHG lines on `clear ipv6 ospf process` | **FIXED** | Changing the router ID to 4.4.4.4 → `FULL to DOWN` for Nbr 2.2.2.2 on G0/0 and Nbr 3.3.3.3 on G0/1, then `LOADING to FULL` with the same correct IDs. Duplicate (2.2.2.2) → both DOWN, `DUP_RTRID_NBR … FE80::201:64FF:FE03:A811 on GigabitEthernet0/0`, `DUP_RTRID_AREA`, and only 3.3.3.3 comes back FULL. No line names a wrong neighbour. Back to 1.1.1.1 → both neighbours FULL/DR (correct: 1.1.1.1 is the lowest RID). |
| Back to automatic IPv6 (empty address + gateway) | **FIXED** | Saving empty fields shows «IPv6 automática: la dirección y la puerta de enlace se toman del Router Advertisement del router, si lo hay.» `ipconfig` then shows the SLAAC address and `fe80::…%11`, and ping works. An empty address with a gateway is refused («déjala vacía para configuración automática»). A static address with an empty gateway keeps the static address and uses the RA gateway. |
| RA/SLAAC extras (extra SLAAC/temporary address and second gateway alongside a static setup) | **Not changed (agreed)** | A reasonable simplification for the lab view; it doesn't affect the guided labs. |

**Regression:** RIPng lab 8/8 and OSPFv3 lab 8/8 (full journeys, mistakes included); RIPv1 ping 4/4; BGP PC-0 → PC-2 works; Jaula rota OSPF-2-8 (ipconfig and ping OK); switching activities with confirmation works. Zero console or page errors in every run.

**New bugs:** none.

**IPv6 MVP-ready: YES.**

## Round 8 · IPv6 fixes — 2026-11-29, dev server :5181, `npm test` 33/33 passing

| Item | Status | Evidence |
|---|---|---|
| BUG-47 RA / SLAAC | **FIXED** (with caveats below) | **RA gateway:** with a static address and no gateway, `ipconfig` shows «Puerta de enlace predeterminada: fe80::201:64ff:fe03:a812%11», and ping and tracert work. **SLAAC:** a fresh PC with nothing typed gets «Dirección IPv6: 2002:abcd:1435:c1:a769:c397:f513:9e0e» (random stable IID) plus the RA gateway, and pings work in both directions. **No RA:** `no ipv6 unicast-routing` on R2 gives an empty gateway and «Error general». |
| BUG-48 `::1` / own address | **FIXED** | «Respuesta desde ::1: tiempo<1m» ×4; own global address likewise. |
| BUG-49 link-local destinations | **NOT FIXED** (partly) | **Still failing:** PC-1 `ping fe80::201:64ff:fe03:a812` (R2 G0/1 link-local, same link, R2 with unicast-routing) gives 4× «Tiempo de espera agotado». **Why:** the Red tab shows R2 «descarta: sin ipv6 unicast-routing… no reenvía» even though the packet is for R2 itself. `ownsAny` in `engine/ipv6/packets6.js:31` ignores a router's link-local addresses (`!x.ll`), so the router never accepts traffic addressed to its own FE80::. **Correct now:** the first hop is on-link, and a link-local on another link gets «Host de destino inaccesible». **Also:** `ping fe80::…%11` (the form ipconfig prints) is rejected with «La solicitud de ping no pudo encontrar el host…»; Windows accepts the zone suffix. |
| BUG-50 same address, new prefix length / mask input | **FIXED** | `…A1::2/48` then `/64` replaces the entry (one line in brief, one C and one L route). `ipv6 address X 255.255.255.0` → «% Invalid input detected at '^' marker.» with the caret under the mask. |
| BUG-51 Hop Limit in Red | **FIXED** | «Hop Limit 128 → 127 …», and the reply restarts at 128 from the PC ([r8-02](screenshots/r8-02-red-hoplimit.png)). |
| BUG-52 `<nombre>` | **FIXED** | «ipv6 rip <nombre> enable». |
| BUG-53 Topology 2 leftovers | **FIXED** | Step 2 says «Cablea la Topología 2 (la misma cadena que la Topología 1)». The table inputs are 230 px and a full address fits. The chip is empty until IPv6 routing runs, then reads «RIPng 3/3 routers · estable». The Red tab has no IPv4 vector block. |
| BUG-54 duplicate OSPFv3 router ID | **FIXED** (one cosmetic glitch, BUG-57) | **Non-neighbours:** R2 = R3 = 2.2.2.2 prints `%OSPFv3-4-DUP_RTRID_AREA … 2.2.2.2 in area 0` on both, R1 loses the O routes, and they come back after `router-id 3.3.3.3` + `clear ipv6 ospf process`. **Neighbours:** R1 → 2.2.2.2 prints `%OSPFv3-4-DUP_RTRID_NBR … from FE80::201:64FF:FE03:A811 on interface GigabitEthernet0/0`, and the adjacency to R2 drops while R3 (3.3.3.3) stays FULL. |

**Regression:** RIPng lab 8/8 and OSPFv3 lab 8/8 (the full round-7 journeys, mistakes included); RIPv1 ping 4/4; BGP PC-0 → PC-2 works; Jaula rota OSPF-2-8 (`ipconfig` and ping OK); switching activities with confirmation works. Zero console or page errors.

### RA / SLAAC against Windows 10 + IOS 15
**Correct:**
- With `ipv6 unicast-routing`, IOS sends RAs on Ethernet by default (about 85 % confident).
- Windows shows the RA router as `fe80::…%11` (about 85 %).
- The SLAAC public address uses a randomized, stable interface ID, labelled «Dirección IPv6» (about 75 %).

**Simplified (minor, not filed as separate bugs):**
- **Static address with RA present** (about 75 %): Windows also creates a SLAAC «Dirección IPv6» and a «Dirección IPv6 temporal» from the advertised /64. The app shows only the static one.
- **Wrong static gateway with RA present** (about 70 % for the two-gateway ipconfig; about 60 % for the ping result):
  - Windows ipconfig lists *both* default gateways (the static one and `fe80::…%11`).
  - Neighbor Unreachability Detection marks the dead static router, so pings usually go through the RA router after a short delay.
  - The app shows only the static gateway and fails with «Host de destino inaccesible».
- **No way back to automatic** (UI): once a static IPv6 address is saved, an empty «Dirección IPv6» is rejected («La dirección IPv6 no es válida.»). The student can't return to SLAAC, the way unticking the static address works in Windows.

### BUG-55 · `ipv6 unicast-routing` typed in interface mode is rejected
- **Round 9 status:** FIXED.
- **Severity:** minor (IOS fidelity, about 85 % confident)
- **Steps:** `(config-if)# ipv6 unicast-routing`.
- **Actual:** «% Invalid input detected at '^' marker.»
- **Expected:** IOS falls back to global configuration for a command the sub-mode doesn't know: it applies it and drops to `(config)#`. The app already does this for `router rip` from interface mode.
- **Cause:** `engine/ios/cli.js:248` always routes `ipv6 …` to `v6If` in interface mode; `unicast-routing`, `router` and `route` should fall back to `v6Global`.
- **Why it matters:** a student who types it right after `ipv6 address … / no shut` (a common order) silently ends up with no IPv6 routing.

### BUG-56 · Router `ping` to a link-local address says «% No valid route for destination»
- **Round 9 status:** FIXED.
- **Severity:** minor (about 80 % confident)
- **Expected:** IOS 15 prompts `Output Interface:` for an FE80:: destination (or accepts `ping FE80::… GigabitEthernet0/1`) and then pings on that link.

### BUG-57 · Spurious OSPFv3 ADJCHG lines when a router changes to a duplicate RID
- **Round 9 status:** FIXED.
- **Severity:** minor (cosmetic)
- **Steps:** R1 `router-id 2.2.2.2` (R2 is 2.2.2.2, R3 is 3.3.3.3) → `clear ipv6 ospf process`.
- **Actual:** before the DUP message, R1 prints `%OSPFv3-5-ADJCHG … Nbr 2.2.2.2 on GigabitEthernet0/0 from LOADING to FULL` and `… Nbr 2.2.2.2 on GigabitEthernet0/1 …`. The G0/1 neighbour is R3 (3.3.3.3), and real IOS never reaches FULL with a duplicate RID.

**Round 8 verdict:**
- **IPv6 MVP-ready:** **yes.** Both guided labs reach 8/8, RA/SLAAC now behaves like the real lab, and all regressions pass.
- **Still open, none blocking:** BUG-49 (ping to an on-link router's link-local fails), BUG-55 (`ipv6 unicast-routing` from interface mode), BUG-56 and BUG-57. BUG-55 and BUG-49 are worth fixing before the pitch because a student can hit them.

## Round 7 · IPv6 (Topology 2: 6.3 RIPng, 6.4 OSPFv3) — 2026-11-29, dev server :5181, `npm test` 32/32 passing

I did both labs from scratch through the UI as a student (Sección 5 / Grupo 1, §5.2 and Guía 4).

**6.3 RIPng:**
- **Addressing:** the table accepted mixed and non-canonical notation (`2001:abcd:1435:a1::2`, `2002:abcd:1435:b1:0:0:0:2`).
- **Cabling and consoles:** the 4 links; the consoles had to be moved, because Topology 2 has only PC-1 and PC-2.
- **Mistakes on purpose:**
  - On R1 I forgot `ipv6 unicast-routing`. `ipv6 router rip` and `ipv6 rip … enable` were refused with «% IPv6 routing not enabled». This is realistic: after enabling it, the student must re-enter the RIPng commands.
  - On R3 I forgot the LAN interface.
  - I used three different process names (RIPNG, infracom, lab). They still interoperate, which is correct.
- **After the fixes:**
  - R2 `show ipv6 route` shows `R 2002:ABCD:1435:B1::/64 [120/2] via FE80::201:64FF:FE03:A801` and `D1::/64 [120/3]`.
  - Router and Windows pings and traceroutes work.
  - Steps **8/8** ([r7-02](screenshots/r7-02-R2-ripng.png), [r7-03](screenshots/r7-03-ripng-tasks.png)).

**6.4 OSPFv3:**
- **Mistakes on purpose:**
  - Interface command with no router-id gives `%OSPFv3-4-NORTRID … please configure manually`, and `show ipv6 ospf` explains why.
  - R1 took router ID 192.168.20.9 from the previous group's IPv4 addresses, so `router-id 2.2.2.2` printed «Reload or use "clear ipv6 ospf process"». This is realistic and a nice lesson.
  - With an area-1 link on R3 there was no adjacency.
- **After the fixes** (`router-id 1.1.1.1`, `clear ipv6 ospf process` → yes, area 0):
  - `FULL/DR` neighbours, `O … [110/2]` and `[110/3]` via FE80:: next hops.
  - Correct DR/BDR on each segment by highest RID.
  - Pings in both directions; steps **8/8** ([r7-10](screenshots/r7-10-R2-ospf3.png), [r7-11](screenshots/r7-11-ospf3-tasks.png)).

**Regression:** I switched RIPng → RIPv1 (confirmation dialog) and did a full RIP lab, then OSPFv3 → BGP (full lab, PC-0 → PC-2 OK) → Jaula rota OSPF-2-8 (`ipconfig` and ping OK) → guided mode. Everything works, with zero console or page errors in all runs.

### Conceptual accuracy against IOS 15.x, Windows 10 and Guía 4
**Correct (high confidence):**
- **`show ipv6 route`:**
  - The header «IPv6 Routing Table - default - n entries».
  - Two-line entries, «via GigabitEthernet0/x, directly connected», «receive», `L FF00::/8 via Null0`.
  - FE80:: next hops.
- **`show ipv6 interface brief`:** the `[up/up]` / `[administratively down/down]` blocks; `unassigned`.
- **EUI-64 link-local:** MAC 0001.6403.a801 gives FE80::201:64FF:FE03:A801 (U/L bit flipped, FFFE inserted).
- **RIPng metric convention:** the neighbour's LAN is [120/2] and the next one [120/3], as in Guía 4's example. `show ipv6 rip database` and `show ipv6 rip` formats are right.
- **OSPFv3:**
  - Cost 1 per Gigabit link, so the neighbour's LAN is [110/2] and the far LAN [110/3].
  - DR/BDR election.
  - The `show ipv6 ospf neighbor` layout (Neighbor ID, Pri, State, Dead Time, Interface ID, Interface) and `show ipv6 ospf interface`.
  - «Reload or use clear…».
- **Router messages:**
  - «% IPv6 routing not enabled».
  - With no route, router ping prints «% No valid route for destination / Success rate is 0 percent (0/1)».
- **Windows output:**
  - IPv6 replies print «Respuesta desde x: tiempo=1ms», without bytes or TTL.
  - An ICMPv6 no-route reply prints «Red de destino inaccesible.».
  - ipconfig shows «Vínculo: dirección IPv6 local … %11».
- **Neighbor Discovery:** your choice not to drop the first IPv6 ping is right as far as I know (about 70 %). IOS queues packets for an INCOMPLETE ND entry instead of dropping them, unlike ARP in IPv4, so `!!!!!` on the first IPv6 ping is the usual sight.

**Flagged:** BUG-47 (RA/SLAAC) is the only notable conceptual gap. BUG-48, BUG-49, BUG-50 and BUG-54 are small fidelity issues.

### BUG-47 · Router Advertisements are not modelled, so «PC without IPv6 gateway» behaves wrongly
- **Severity:** conceptual-error (minor impact on the guided path, which uses static gateways). Confidence about 80 %.
- **Steps:** Converged OSPFv3 or RIPng lab → PC-1 Configuración IP → empty «Puerta de enlace» → `ping 2002:abcd:1435:d1::15`.
- **Actual:** 4× «PING: error en la transmisión. Error general.», «(PC-1 no tiene puerta de enlace IPv6.)»; tracert reports «Host de destino inaccesible» at hop 1.
- **Expected (real lab):**
  - With `ipv6 unicast-routing`, IOS sends Router Advertisements by default on Ethernet interfaces that have IPv6.
  - Windows 10 accepts them, so PC-1 learns the default gateway `fe80::…%11` (and a SLAAC address for the /64), and the ping **works**.
  - ipconfig would also show that gateway and the SLAAC/temporary addresses.
- **Fix:** model RA (default gateway learned from the router's link-local, shown in ipconfig), or at least don't present «no gateway» as a failure in IPv6.

### BUG-48 · `ping ::1` on a PC answers «Red de destino inaccesible» from the gateway
- **Severity:** minor (high confidence)
- **Actual:** the IPv6 loopback is routed to the gateway.
- **Expected:** Windows answers locally: «Respuesta desde ::1: tiempo<1m».
- **Note:** `ping <own IPv6>` is already handled correctly.

### BUG-49 · Pinging a link-local address from a PC is forwarded to the gateway
- **Severity:** minor (medium confidence)
- **Steps:** PC-1 `ping fe80::201:64ff:fe03:a812` (R2 G0/1's link-local, on PC-1's own link).
- **Actual:** «Respuesta desde 2002:abcd:1435:c1::1: Red de destino inaccesible.»
- **Expected:** Link-local destinations are never sent to a router. On a single-NIC Windows PC the ping goes out the only interface and R2 answers (or Windows asks for `%zone`). It should not get a routed «red inaccesible» from a global address.

### BUG-50 · The same IPv6 address with a different prefix length creates duplicate entries
- **Severity:** minor (high confidence that the duplicates are wrong; medium on the exact IOS reaction)
- **Steps:** R2 `int g0/0` (already `…A1::2/64`) → `ipv6 address 2001:ABCD:1435:A1::2/48`.
- **Actual:**
  - `show ipv6 interface brief` lists `2001:ABCD:1435:A1::2` twice.
  - `show ipv6 route` shows both `C 2001:ABCD:1435::/48` and `C …A1::/64`, and two identical `L 2001:ABCD:1435:A1::2/128` lines.
- **Expected:** IOS keeps one entry per address. Re-entering it with another length replaces the prefix length; overlapping prefixes are rejected with an overlap message.

### BUG-51 · The Red tab hop list shows «TTL undefined» on every IPv6 hop
- **Severity:** minor ([r7-20](screenshots/r7-20-red-ttl-undefined.png))
- **Fix:** IPv6 packets carry `hl` (Hop Limit). Show «Hop Limit n», or hide the field.

### BUG-52 · The RIPng step text renders «ipv6 rip  enable»
- **Severity:** minor (UI)
- **Cause:** The `<nombre>` placeholder in `ui/tasks.js:39` is inserted with innerHTML and swallowed as an HTML tag. Escape it as `&lt;nombre&gt;`.

### BUG-53 · Topology 2 UI leftovers
- **Severity:** minor (UX)
- Step 2 still says «Cablea la Topología 1…».
- The addressing-table inputs are too narrow for IPv6, so typed addresses are truncated to «2001:ABCD:1435…» and the student can't check them ([r7-01](screenshots/r7-01-guia-ripng.png)).
- During RIPng/OSPFv3:
  - The top chip says «RIP en 1/3 routers», and the Red tab shows the IPv4 «RIP · vectores de distancia» block (dR1(10, 20)…). Both come from R1's leftover IPv4 RIP.
  - This is realistic but confusing next to the IPv6 table. Label it «IPv4 (config. del grupo anterior)», or show IPv6 protocol state in the chip.

### BUG-54 · Duplicate OSPFv3 router ID between routers that are not neighbours is not detected; the adjacent case only shows in the event log
- **Severity:** minor (medium confidence)
- **Steps:** R2 and R3 both `router-id 2.2.2.2`.
- **Actual:** R1 shows two neighbours «2.2.2.2 FULL» and installs every route normally. When R1 is also 2.2.2.2, the adjacencies stay down, but the reason appears only in the event log.
- **Expected (IOS):** console messages `%OSPFv3-4-DUP_RTRID_NBR` / `%OSPFv3-4-DUP_RTRID_AREA … Detected router with duplicate router ID 2.2.2.2`, and LSDB conflicts (missing or flapping routes) when two routers in the area share an ID.

### Nit (low confidence, not filed)
`ipv6 address 2002:ABCD:1435:C1::1 255.255.255.0` and `ipv6 address 2002:ABCD:1435:C1::1` (no /len) both give «% Incomplete command.». IOS more likely answers «% Invalid input detected at '^' marker.» for the mask form. I'm about 60 % sure.

**Round 7 verdict:**
- **IPv6 concepts:** accurate, except BUG-47 (RA/SLAAC).
- **IPv6 MVP-ready:** **yes.** Both guided labs reach 8/8 with realistic IOS and Windows behaviour, and the typical Guía 4 mistakes are reproduced and recoverable. I recommend fixing BUG-47 (or at least its message) and the cheap UI items (BUG-51, BUG-52, BUG-53) before the pitch.

## Round 6 · BGP fixes — 2026-11-29, dev server :5181, `npm test` 28/28 passing

| Item | Status | Evidence |
|---|---|---|
| BUG-40 reply ends at a host other than the sender | **FIXED** | **Ping:** R1 without `network 192.168.10.0`, then PC-0 → PC-2 gives 4× «Tiempo de espera agotado», recibidos = 0. **Tracert:** hop 1 is 192.168.10.1, hops 2–30 are `*`. **Red tab:** the hop list ends with «PC2 recibe un mensaje ICMP de error que no esperaba (no fue quien envió el ping): para PC0 el paquete se perdió» ([r6-02](screenshots/r6-02-return-path-red.png)). **Reverse direction:** PC-2 → PC-0 correctly gets «Respuesta desde 192.168.50.1: Host de destino inaccesible.», because R3 sends that one to PC-2 itself. **Restored:** after re-adding the network, PC-0 → PC-2 gets 4/4 replies. |
| Topology 1 ping behaviour (BUG-40 side effects) | **Unaffected** | In the full RIP lab: the gateway pings work; the router pings still show `.!!!!` (ARP, 80 %); the first Windows ping shows one ARP timeout; «Respuesta desde 192.168.30.1: Host de destino inaccesible.» appears before routing; then 4/4 replies; 8/8 steps. |
| BUG-41 `no neighbor` | **FIXED** | R2: `%BGP-5-ADJCHANGE: neighbor 192.168.40.6 Down Neighbor deleted`. R3: `… neighbor 192.168.40.15 Down Peer closed the session`. |
| BUG-42 NOTIFICATION both sides / re-sent | **FIXED** | R1 `remote-as 300` → `%BGP-3-NOTIFICATION: sent to neighbor 192.168.30.15 2/2 (peer in wrong AS) 2 bytes 00C8`, and R2 prints `received from neighbor 192.168.30.6 2/2 … 00C8`. Changing to the router's own AS (100) prints a new sent/received pair. Fixing it gives `Up`. |
| BUG-43 `?` per mode | **FIXED** | `(config-router)#?` → bgp, exit, neighbor, network, no. `(config-if)#?` → description, exit, ip, no, shutdown. `hostname R1` still works from config-router. |
| BUG-44 «Routing for Networks» in BGP `show ip protocols` | **Not changed (agreed)** | I'm only about 60 % sure IOS 15.x prints that block for BGP. I've seen it in 12.x output, but not reliably in 15.x. Leave it out rather than risk inventing output. |
| BUG-45 PC-0 in Topology 1 | **FIXED** | The tooltip reads «PC-0 · No se usa en esta topología (solo en la Topología 3, BGP)» ([r6-01](screenshots/r6-01-pc0-t1.png)). |
| BUG-46 Referencia | **FIXED** | «Router(config-router)# · RIP, OSPF o BGP · router rip · router ospf 1 · router bgp 100». The «Protocolo» step now includes `show ip bgp summary`. |

**End-to-end BGP:** the gateway pings and all six PC-to-PC directions succeed (the first ping from PC-0 loses one packet to ARP). Every BGP-related step is ✓, and R1 shows `*> 192.168.50.0 192.168.30.15 … 0 200 300 i`. My setup script skips the addressing table, so this run showed 7/8; the round-5 run with the table filled in reached 8/8.

**Regression:** the RIP lab reaches 8/8. Jaula rota: RIP-2-1 scored 92/100 (with one deliberately wrong report) and RIP-2-54 scored 100/100. Empty-report message, success toast and staying on the Terminal tab all still work. Zero console or page errors in every run.

**Nit, not filed (low confidence):** when the misconfigured router changes `remote-as` on an Established session, it logs «Down Peer closed the session». IOS more likely says «Down Remote AS changed».

**New bugs:** none.

**BGP MVP-ready: YES.**

## Round 5 · BGP (Topology 3, 3 PCs) — 2026-11-29, dev server :5181, `npm test` 26/26 passing

I did the whole lab from scratch through the UI, as a student following hoja de ruta §5.3 and Guía 5, with Sección 5 / Grupo 1 (the guide's example):
- **Addressing:** the table was accepted with R1 G0/1 192.168.30.6, R2 G0/0 .30.15, R2 G0/1 .40.15, R3 G0/0 .40.6, and the PCs at .6.
- **Cabling:** the 5 links and 3 console cables worked, each with a «Conectado» toast.
- **Configuration:** IOS on all three routers and IP on all three PCs.
- **Local tests:** the gateway pings worked, and PC-0 → PC-2 failed before BGP, as expected.
- **BGP:** configured on R3, R1 and R2.
- **Result:**
  - 4/4 session ends Established;
  - every ping between the 3 PCs worked (TTL 126/125), and tracert went 10.1 → 30.15 → 40.6 → host;
  - the guided steps reached **8/8 «Laboratorio completo»**;
  - on R1, `show ip bgp` shows `*> 192.168.50.0  192.168.30.15  0 200 300 i`.

Screenshots: [r5-01](screenshots/r5-01-guia-bgp.png), [r5-03](screenshots/r5-03-R1-show-ip-bgp.png), [r5-04](screenshots/r5-04-tasks.png), [r5-05](screenshots/r5-05-red-bgp.png).

**Regression:** I went BGP → RIP (confirm dialog, then a full RIP lab with a working ping), RIP → OSPF (same topology, no reset, which is correct), OSPF → BGP (confirm) → OSPF (no confirm, because nothing had been done), then a full OSPF lab with a working ping, then Jaula rota RIP-2-54 and a new OSPF code. Everything still works, with zero console errors. In Topology 1, PC-0 gives the toast «PC-0 solo se usa en la Topología 3…».

### Mistakes from Guía 5 and the coordinator list: all behave realistically, except where noted

| Mistake | What the app does | Verdict |
|---|---|---|
| Wrong neighbor IP inside the link subnet (`.16`) | R1 `Active`, «nadie tiene esa dirección en el enlace G0/1». R2's session goes `Active`: «R1 no tiene neighbor 192.168.30.15». | Correct |
| Neighbor on a non-connected net (192.168.31.15) | `Idle`, «no está en ninguna red conectada… eBGP necesita un vecino directamente conectado» | Correct (Idle with no route to the peer) |
| Wrong remote-as (300) | `%BGP-3-NOTIFICATION: sent to neighbor 192.168.30.15 passive 2/2 (peer in wrong AS) 2 bytes 00C8` (0x00C8 = 200, the AS actually received), state `Idle` | Correct. The peer side is missing; see BUG-42. |
| Own AS as remote-as (100) | `Idle`, no new message | State correct, message missing (BUG-42) |
| Missing `network` (R3 50.0) | R1 has no 50.0; PC-0 → PC-2 gets «Host de destino inaccesible» from 192.168.10.1 | Correct. The reverse direction is wrong (BUG-40). |
| `network … mask 255.255.0.0` | Stored as typed in `show run`; not announced | Correct |
| `network 192.168.50.0` without mask | Classful /24, announced; `show run` omits the mask, as IOS does | Correct |
| Shut R2 G0/1 | `%BGP-5-ADJCHANGE: neighbor 192.168.40.6 Down Interface flap`; R3 goes `Idle`; R1 withdraws 40/50 | Correct |
| Forgot `no shutdown` on R2 G0/2 | PC-1 gateway ping fails; 60.0 is not advertised | Correct (no switch is modelled, so the PC shows «Error general») |
| PC-1 LAN in R2 G0/1 instead of G0/2 | PC-1 «Host de destino inaccesible» from its own IP; R2 G0/2 down/down | Correct |
| `router bgp 3000`, then `router bgp 300` | `% BGP is already running; AS is 3000`; R2 sends a NOTIFICATION with data `0BB8` | Correct |
| `clear ip bgp *` | `Down User reset` on both sessions, then `Up` | Correct |
| `no neighbor` (existing / non-existent) | Session removed; `% Specified neighbor does not exist` | Mostly correct; no ADJCHANGE message (BUG-41) |
| R1 without `network 192.168.30.0` | `r> 192.168.30.0  192.168.30.15 … 200 i` (RIB-failure: the connected route has AD 0) | Correct |

### Conceptual accuracy against IOS 15.x and Guía 5
**Correct (high confidence):**
- `show ip bgp`: headers, status codes, `*>`, `r>`, second path lines.
  - Metric 0 on routes from the originating neighbor; MED is not propagated to the next eBGP AS, so 50.0 has a blank Metric on R1.
  - LocPrf is blank for eBGP; Weight is 32768 for local routes and 0 for learned ones.
  - The path order is «200 300 i».
  - The next hop is rewritten at each eBGP hop.
- `show ip bgp summary`: columns, `never`, the state vs PfxRcd semantics.
- B routes print `[20/0] via x.x.x.x, age` **without an interface**.
- `show ip protocols`: «Distance: external 20 internal 200 local 200».
- Router ID: the highest up interface address.
- AS_PATH prepend and loop prevention; network announced only on an exact RIB match.
- Idle (no route to the peer) vs Active (TCP not answered or no reciprocal neighbor).
- Error texts: `% BGP not active`, `% Cannot configure the local system as neighbor`, `% Specified neighbor does not exist`.

**Simplifications (fine for this lab):**
- Best-path selection skips origin and MED, and breaks ties on the lowest neighbor IP instead of the lowest router ID.
- In `show ip bgp`, the best path is listed first; IOS lists paths most-recent first.
- Sessions come up instantly when the second `neighbor` is typed.

**Wrong:** BUG-40 (high confidence). Plus the minor items BUG-41 to BUG-44 below.

### BUG-40 · An ICMP error or reply delivered to the *other* host is shown as a reply at the pinging PC
- **Severity:** conceptual-error / major. It hits exactly Guía 5's third frequent error, «El ping falla aunque las sesiones están establecidas: … la respuesta no tiene una ruta de regreso».
- **Steps:** Full BGP lab → R1 `no network 192.168.10.0 mask 255.255.255.0` → step ×3 → PC-0 `ping 192.168.50.6` and `tracert 192.168.50.6`.
  - Or: R3 without `network 192.168.50.0` → PC-2 `ping 192.168.10.6`.
- **Expected (real IOS + Windows):**
  - The echo reaches PC-2.
  - The reply (or R3's own ICMP unreachable, which goes to PC-2, not PC-0) never returns.
  - PC-0 prints 4× «Tiempo de espera agotado para esta solicitud.».
  - tracert shows `*` for hops 2, 3, 4… up to 30.
- **Actual:**
  - PC-0 prints «Respuesta desde 192.168.50.1: Host de destino inaccesible.» (recibidos = 1).
  - tracert ends with `4  192.168.50.1  informes: Host de destino inaccesible.`
  - With the network missing on R3, PC-2 → PC-0 prints «Respuesta desde 192.168.10.1: Host de destino inaccesible.», but R1 sent that unreachable to PC-0, not to PC-2 ([r5-30](screenshots/r5-30-return-path.png)).
  - The student learns the wrong symptom for the most typical BGP mistake.
- **Cause:**
  - In `engine/packets.js:56-64`, `probe()` returns `{ result: pkt }` at whatever host the final packet is delivered to.
  - `hostPing` (lines 134-140) and `traceHops` count any `result` as an answer, without checking `at === src`.
  - Fix: a reply or error packet only counts if it is delivered at `src`; otherwise treat it as lost.
- **Note:** this was latent since round 1; it only shows up with asymmetric routing, which BGP's per-router `network` statements make common.

### BUG-41 · `no neighbor` takes the session down silently
- **Severity:** minor (IOS fidelity, medium-high confidence)
- **Actual:** R2 `no neighbor 192.168.30.6` (Established) prints nothing.
- **Expected:**
  - IOS prints `%BGP-5-ADJCHANGE: neighbor 192.168.30.6 Down Neighbor deleted` on R2.
  - R1 then logs `… Down Peer closed the session` (or a notification received), and its summary drops to Active/Idle.

### BUG-42 · NOTIFICATION is shown only on the sender and only once per received AS
- **Severity:** minor (medium confidence)
- **Actual:**
  - With R1 `remote-as 300`, only R1 prints `%BGP-3-NOTIFICATION: sent to …`. R2 never shows `%BGP-3-NOTIFICATION: received from neighbor 192.168.30.6 … 2/2 (peer in wrong AS)`.
  - Changing R1 to `remote-as 100` (its own AS) prints nothing new, because `B.notified[k]` still equals 200.
  - Real IOS repeats the NOTIFICATION on every connect retry.
- **Cause:** `engine/bgp.js:111-116`.

### BUG-43 · `?` in BGP router mode mixes in global-config commands
- **Severity:** minor (medium confidence)
- **Actual:** At `R1(config-router)#?`, the list includes `do`, `hostname`, `interface`, `ip`, `router` (global config) alongside `bgp`, `neighbor`, `network`.
- **Expected:** IOS lists only router-configuration subcommands.

### BUG-44 · `show ip protocols` for BGP has no «Routing for Networks:» list
- **Severity:** minor (low-medium confidence, about 65%). IOS 15 prints the `network` statements there, as it does for RIP/OSPF.

### BUG-45 · PC-0 tooltip in Topology 1 says «Clic para abrir su terminal», but the click gives the «solo se usa en la Topología 3» toast
- **Severity:** minor (UX). The tooltip should say «Solo en Topología 3 (BGP)».

### BUG-46 · The Referencia tab is not fully updated for BGP
- **Severity:** minor (UX)
- **Actual:**
  - In «Modos de la CLI», `Router(config-router)#` is described as «RIP u OSPF» with no `router bgp 100`.
  - «Orden de verificación» step 5 lists only `show ip protocols, show ip ospf neighbor`, not `show ip bgp summary`.
- **Good:** the BGP section itself (commands, Guía 5 example, `Path «200 300»`) is accurate.

**Round 5 verdict:**
- **Concepts:** accurate except BUG-40.
- **BGP MVP-ready:** **yes, once BUG-40 is fixed.** Until then, the lab teaches the wrong symptom («Host de destino inaccesible» instead of timeouts) for Guía 5's «falta un network» error. BUG-41 to BUG-46 are cosmetic.

## Round 4 summary (BUG-38 / BUG-39 check, 2026-11-29, dev server :5181)

| Item | Status | Evidence |
|---|---|---|
| BUG-38 NORTRID | **FIXED** | `router ospf 5` on R2 with no up interface prints `%OSPF-4-NORTRID: OSPF process 5 failed to allocate unique router-id and cannot start` immediately, once. The count stays at 1 after 3 simulation steps. Checked at 1366 and at 390 px. |
| BUG-39 syslog wrapping | **FIXED** | `#tout` is `white-space: pre-wrap`, with no horizontal overflow (scrollWidth = clientWidth at both widths). |
| Readability at 1366 px | OK | `%LINEPROTO…` lines wrap. `show ip int brief` and `show ip route` stay on one line per row and remain fully aligned ([r4-1366-putty](screenshots/r4-1366-putty.png), [r4-1366-ping](screenshots/r4-1366-ping.png)). |
| Readability at 390 px | OK, with a cosmetic caveat | `ping` output and `show ip route` are readable ([r4-390-ping](screenshots/r4-390-ping.png), [r4-390-putty-route](screenshots/r4-390-putty-route.png)). `show ip int brief` rows wrap onto two lines (Status/Protocol go to the second line), so the columns don't line up ([r4-390-putty-brief](screenshots/r4-390-putty-brief.png)). Real PuTTY in a window that narrow does the same, so I'm not filing a bug. A future option is `pre` with horizontal scroll for IOS tables on phones. |
| Smoke test | OK | Console to R2 → `show ip int brief` → PC-1 `ping 192.168.30.1` gives 4/4 replies and «Mínimo = 1ms, Máximo = 1ms, Media = 1ms». No console or page errors. |

Harness note: switching puppeteer's emulation to `isMobile` reloads the page and wipes the (non-persisted) jaula, so for the 390 px check I cabled at 1366 and then resized the window. This is not an app bug.

**MVP verdict (round 4):** still **yes**. There are no open bugs above cosmetic.

## Round 3 summary (final pass, 2026-11-29, dev server :5181, `npm test` 21/21 passing)

| Item | Round 3 status | Evidence |
|---|---|---|
| BUG-31 `ipconfig` crash | **FIXED** | Every state works: normal (IP/máscara/puerta), duplicate (`192.168.30.1(Duplicado)`), link down («medios desconectados»), no IP/no link. No page errors in any run. |
| BUG-16 «(Duplicado)» in ipconfig | **FIXED** | As above, together with the Windows conflict message, «Error general» and `%IP-4-DUPADDR` on R2. |
| BUG-32 RIP ages | **FIXED** | Routes via 192.168.10.2 both show `00:00:01`, and via 192.168.20.2 both show `00:00:11`. Each matches «Last Update» in `show ip protocols`. |
| BUG-33 ping summary | **FIXED** | «tiempo=1ms» ×4 → «Mínimo = 1ms, Máximo = 1ms, Media = 1ms». |
| BUG-34 Ctrl+Z in EXEC | **FIXED** | Nothing is printed and nothing is added to `show history`. |
| BUG-35 NORTRID twice | **FIXED** | Printed once. A small leftover is reported as BUG-38. |
| BUG-36 narrow-width scroll | **FIXED** | At 390×844, opening Terminal scrolls the page to its maximum (scrollY 200), and the panel's tabs and form are in view ([r3-03](screenshots/r3-03-w390-term.png)). |
| BUG-37 `show ip int brief` width | **FIXED** | It fits completely at 1366 with the 600 px panel ([r3-02](screenshots/r3-02-1366.png)). Only long syslog lines still overflow; see BUG-39. |
| Grupo (Y) tooltip | **FIXED** | «El número de tu grupo de laboratorio». |

**Regression run:** onboarding → RIP lab (8/8, original cabling order) → OSPF lab (all routing steps ✓) → Jaula rota RIP-2-1 (92/100, either cable end accepted) and RIP-2-54 (100/100) → mistakes sample (proxy ARP on and off, PC typo, gateway .254, no gateway, off-subnet gateway, PC = gateway, duplicate router IP, confirm dialogs). **No regressions and zero console or page errors** across all runs.

### BUG-38 · `%OSPF-4-NORTRID` now appears late and without the process number
- **Round 4 status:** FIXED.
- **Severity:** minor (cosmetic / IOS fidelity)
- **Steps:** On a router with all interfaces shut and no loopback → `conf t` → `router ospf 5` → `end`.
- **Expected (IOS):** Immediately after `router ospf 5`: `%OSPF-4-NORTRID: OSPF process 5 failed to allocate unique router-id and cannot start`.
- **Actual:** Nothing is printed at the command. On the next simulation step it prints `%OSPF-4-NORTRID: OSPF process failed to allocate unique router-id and cannot start`, without the «5».
- **Cause:** The de-duplication kept the copy in `engine/ospf.js:136`, which has no PID, and dropped the immediate one in `engine/ios/cli.js`. Keep the CLI copy (with PID) instead, or add `${pid}` to the `ospf.js` copy.

### BUG-39 · Long syslog lines are not wrapped in PuTTY
- **Round 4 status:** FIXED.
- **Severity:** minor (cosmetic)
- **Actual:** Lines such as `%LINEPROTO-5-UPDOWN: Line protocol on Interface GigabitEthernet0/0, changed state to down` run off the right edge and need horizontal scrolling. Real PuTTY wraps at the window width.
- **Cause:** `.term pre{white-space:pre}` (`styles.css`). `white-space:pre-wrap` would fix it; IOS tables of 80 columns or less already fit at 600 px.

**MVP verdict (round 3):** **Yes.** From a student's point of view, the guided RIP lab, the guided OSPF lab and Jaula rota are MVP-ready. BUG-38 and BUG-39 are cosmetic and don't block any student task.

## Round 2 summary (retest 2026-11-29, dev server :5181, `npm test` 19/19 passing)

| Bug | Status | | Bug | Status |
|---|---|---|---|---|
| 01 silent PuTTY | FIXED | | 16 PC = gateway IP | **REGRESSED** (ipconfig, see BUG-31) |
| 02 input invisible / click | FIXED | | 17 Windows self-ping | FIXED |
| 03 focus loss | FIXED | | 18 no gateway | FIXED |
| 04 own-IP ping crash | FIXED | | 19 cables steal clicks | FIXED |
| 05 stale header / press Enter | FIXED | | 20 console into G0/x | kept, now explained |
| 06 Ctrl+Z | FIXED (cosmetic BUG-34) | | 21 switches | deferred |
| 07 wrong baud executes | FIXED | | 22 «Pruebas locales» dead end | FIXED |
| 08 RIP network + mask | FIXED | | 23 empty report message | FIXED |
| 09 `?` help | FIXED | | 24 tab switch on win | FIXED |
| 10 pipes | FIXED | | 25 either cable end | FIXED |
| 11 terminal history/length | FIXED | | 26 order penalty | FIXED |
| 12 OSPF area count / ABR | FIXED | | 27 reset confirm | FIXED |
| 13 duplicate router IP | FIXED | | 28 RIP chip | FIXED |
| 14 RIP ages | FIXED (new BUG-32) | | 29 rack text | FIXED |
| 15 proxy ARP | FIXED | | 30 favicon | FIXED |

UX items from the coordinator list:
- Onboarding (5 steps, first visit, header button, Esc closes): **FIXED**.
- Tooltips: **FIXED** for Pausar, Paso and Reiniciar. Sección (X) has one, but **Grupo (Y) has no tooltip** (minor).
- «Administrador de dispositivos» open the first time: **FIXED**.
- Side panel 570 px at 1366: **mostly FIXED** (BUG-37).
- Scroll to the panel on narrow widths: **NOT FIXED / not observable** (BUG-36).
- Simplification text mentions the 2960 switches: **FIXED**.

New bugs from round 2: BUG-31 (major) … BUG-37 (minor), listed in section F.

---

## A. Terminal (top priority)

### BUG-01 · PuTTY with no console cable, a cable on the wrong port, or a cable to the wrong device silently swallows everything the student types
- **Round 2 status:** FIXED. A red box («No hay ningún cable de consola…» / «El cable de consola de PC-1 está en R2 G0/0, no en un puerto CONSOLE…») appears in the session ([r2-05](screenshots/r2-05-putty-no-cable.png)).
- **Severity:** major (this is the main cause of "I could not use the terminal")
- **Steps:** Open a fresh page → **Terminal** → **PuTTY (consola)** → set `Serial line` to `COM4` → **Open**. Do not plug a console cable. Type `enable` and press Enter. Repeat with a console cable plugged into `R2 G0/0` instead of `CONSOLE`.
- **Expected:** Real PuTTY shows nothing either, but the trainer must tell the student why, for example with a line like «No llega nada por COM4: ¿está conectado el cable de consola al puerto CONSOLE de un router?». The typed line should at least stay visible.
- **Actual:** A completely black window. The input clears and the text vanishes. Nothing is echoed and no message appears ([16-putty-no-cable-typed.png](screenshots/16-putty-no-cable-typed.png)). The only clue is the small grey header «COM4 · 9600 baud · sin router al otro extremo».
- **Cause:** `ui/terminal.js:58`: `if (!r || r.wrong) { termAppend(h, 'putty', ''); return; }`.

### BUG-02 · Clicking the terminal window does not focus the input; the input has no visible border, background or focus ring
- **Round 2 status:** FIXED. Clicking `#tout` focuses `#tin`; the live prompt `Router#` sits in front of the input; a caret and a 2 px focus ring are visible.
- **Severity:** major (discoverability). Combined with BUG-01, BUG-03 and BUG-04, this explains the report.
- **Steps:** Open PuTTY (with a cable) → click inside the black output area (`#tout`), as you would in real PuTTY → type `no` and press Enter.
- **Expected:** The keystrokes reach the router.
- **Actual:** Focus is on `BODY` and every keystroke is lost. The same happens in **Símbolo del sistema**. The input line is styled `background:transparent; border:0; outline:none`, so the student cannot see where to type ([17-putty-click-window-type.png](screenshots/17-putty-click-window-type.png)). In PuTTY there is not even a prompt in front of the input, only a placeholder.
- **Cause:** `styles.css:89` (`.term .in input{…outline:none}`). There is no click handler on `.term`/`#tout` that forwards focus to `#tin` (`ui/terminal.js:22,37`).

### BUG-03 · The input loses focus after every re-render: switching sub-tab or PC, `cls`, or opening the Terminal tab
- **Round 2 status:** FIXED. Focus is kept after `cls`, sub-tab, tab and PC switches (when that PC has an open session or the cmd tab), and when the sub-tab opens.
- **Severity:** major
- **Steps:**
  1. Terminal → **Símbolo del sistema** → type `ipconfig` without clicking.
  2. Or run `cls` and then type the next command.
  3. Or switch between **PC-1 / PC-2** while PuTTY is open.
- **Expected:** The input keeps focus (or regains it).
- **Actual:** `document.activeElement` becomes `BODY` and the typed text goes nowhere. Only **Open** in PuTTY focuses the input (`ui/events.js:46`).
- **Cause:** `renderTerm()` rebuilds `#pane-term` with `innerHTML` (`ui/terminal.js:42`) and never refocuses. It is called from `ui/events.js:19-20` and `ui/terminal.js:90`.

### BUG-04 · `ping` to the router's own interface address throws an uncaught TypeError; the command disappears with no output
- **Round 2 status:** FIXED. `ping 192.168.10.1` on R1 (interface up) and `ping` to a loopback give `!!!!!`. I could not provoke an engine error, so the «% NETLAB: error interno» path is unverified.
- **Severity:** major (students often ping their own interface to check it). The console then looks frozen.
- **Steps:** Console to a router → `en` → `conf t` → `int g0/1` → `ip address 192.168.30.1 255.255.255.0` → `no shut` → `end` → `ping 192.168.30.1`.
- **Expected:** `!!!!!` / `Success rate is 100 percent (5/5)`.
- **Actual:** Nothing is printed: no echo of the command and no prompt. The page logs `TypeError: Cannot read properties of undefined (reading '0') at probe (packets.js:75) at routerPing … at execCmd (cli.js:126)` ([66-router-ping-own-ip.png](screenshots/66-router-ping-own-ip.png)). The same crash happens from a PC whose IP equals its gateway when it pings that address.
- **Cause:** `engine/packets.js:75`: `rt.nh[0].iface` is read for an `L` (local /32) route, which has no `nh`. Line 32 already handles `'L'` for the source, but line 75 does not. The exception escapes `puttySend` (`ui/terminal.js:61`) before `termAppend`.

### BUG-05 · The PuTTY header goes stale after a cable is plugged or unplugged; nothing tells the student to press Enter
- **Round 2 status:** FIXED. The header updates live, and an amber «El cable llega a R2. Pulsa Enter para despertar la consola.» appears ([r2-06](screenshots/r2-06-putty-press-enter.png)).
- **Severity:** minor (UX)
- **Steps:** Open PuTTY on COM4 with no cable → plug the console cable PC-1 COM → R2 CONSOLE in 3D.
- **Actual:** The header still reads «sin router al otro extremo» and the window stays black until the student presses Enter, which only experienced users know to do. After Enter the System Configuration Dialog appears, but the header stays stale until something re-renders it.
- **Cause:** `afterAction()` (`ui/app.js:13`) does not call `renderTerm()`. The header is built once in `ui/terminal.js:36`.

### BUG-06 · Ctrl+Z does nothing
- **Round 2 status:** FIXED. `version 1` + Ctrl+Z runs the line, then `^Z` / `%SYS-5-CONFIG_I`. One cosmetic leftover is BUG-34.
- **Severity:** minor. The IOS banner itself says «End with CNTL/Z», and the guides list Ctrl+Z.
- **Steps:** `conf t` → press Ctrl+Z in the input → `show history`.
- **Actual:** Still in `(config)#`, so `show history` → `% Invalid input`. Only typing the literal text `^Z` works.
- **Cause:** The keydown handler (`ui/events.js:58-68`) handles Ctrl+Shift+6 but not Ctrl+Z.

### BUG-07 · With the wrong baud rate, commands still execute on the router
- **Round 2 status:** FIXED. At 19200 baud, `hostname BAUD` was not applied and an amber speed warning appears.
- **Severity:** minor / conceptual
- **Steps:** PuTTY Speed `115200` → type `show ip int brief` (or `no shutdown`).
- **Actual:** The output is garbled, which is correct, but `NET.cli()` runs the command anyway (`ui/terminal.js:61`). On real gear the router receives garbage and nothing changes.

---

## B. IOS CLI accuracy

### BUG-08 · RIP `network <red> <máscara>` is silently accepted
- **Round 2 status:** FIXED. `% Invalid input detected at '^' marker.`, with the caret under the mask.
- **Severity:** conceptual-error (high confidence)
- **Steps:** `router rip` → `network 192.168.10.0 255.255.255.0`.
- **Expected (IOS):** `% Invalid input detected at '^' marker.` with the caret under the mask, and no network added. The app's own **Referencia** says «RIP no intercambia rutas → … network con máscara».
- **Actual:** No error. The mask is ignored and the network is added (seen in `do show run`).
- **Cause:** `engine/ios/cli.js:236-242` never checks `t[2]`.

### BUG-09 · Context help `?` ignores the words before it
- **Round 2 status:** FIXED. `show ?`, `sh ip ?`, `sh?` → `show`, `ip ?` / `ip address ?` / `ip address A.B.C.D ?`, and `network 1.1.1.1 ?` → `OSPF wild card bits` → `area` → `<0-4294967295>`. The input is refilled after `?`. The option lists are shortened (for example `ip ?` shows only address/proxy-arp), which is acceptable.
- **Severity:** conceptual-error / major for learning. Guía 2 teaches `?`.
- **Steps:** `sh ?`, `sh ip ?`, or `ip ?` in `(config-if)#`.
- **Expected:** The options of that command (`show ?` lists `ip`, `running-config`, …).
- **Actual:** Always the top-level list of the current mode, for example the exec command list for `sh ip ?`.
- **Cause:** `engine/ios/cli.js:87` → `helpFor(S.mode)`.

### BUG-10 · `show … | include/section` is not supported, and the pipe is silently ignored
- **Round 2 status:** FIXED. `include` (including `a|b`), `exclude`, `begin` and `section` all work; `| foo` → `% Invalid input`.
- **Severity:** minor. `show run | include hostname` prints the whole configuration. It should print an `% Invalid` message or be implemented.

### BUG-11 · `terminal history size N` (taught in Guía 2) gives `% Invalid input`
- **Round 2 status:** FIXED.
- **Severity:** minor

### BUG-12 · `show ip protocols` (OSPF) always says «Number of areas in this router is 1»
- **Round 2 status:** FIXED. With area 0 + area 1 on one router: «It is an area border router», «Number of areas in this router is 2. 2 normal…».
- **Severity:** minor / conceptual. Configure R3 with `network 192.168.20.0 0.0.0.255 area 1` and `… area 0`: real IOS reports 2 areas and «It is an area border router».
- **Cause:** `engine/ios/show.js:69` hard-codes the text.

### BUG-13 · Duplicate IP between two routers is not detected
- **Round 2 status:** FIXED. `%IP-4-DUPADDR: Duplicate address 192.168.10.2 on GigabitEthernet0/0, sourced by …` appears on both routers, and R1 no longer installs RIP routes from 192.168.10.2.
- **Severity:** minor / conceptual
- **Steps:** R1 `int g0/0` → `ip address 192.168.10.2 255.255.255.0` (the same as R2).
- **Expected:** `%IP-4-DUPADDR: Duplicate address 192.168.10.2 on GigabitEthernet0/0…` and broken behaviour.
- **Actual:** No message, RIP keeps working, and PC-1 → PC-2 pings still succeed.

### BUG-14 · RIP route age in `show ip route` is always `00:00:00`
- **Round 2 status:** FIXED, with a new inconsistency, see BUG-32.
- **Severity:** minor (cosmetic). Rounds are synchronised, so `W.time - rt.t` is always 0 when the student looks.

---

## C. Routing and forwarding behaviour

### BUG-15 · Proxy ARP is not modelled, and the «máscara /16 en el PC» fault explanation is wrong for Cisco gear
- **Round 2 status:** FIXED. See the Round 2 conceptual review below for confidence levels.
- **Severity:** conceptual-error (high confidence: `ip proxy-arp` is enabled by default on IOS interfaces)
- **Steps:** Guided RIP lab, converged. PC-1 Configuración IP → máscara `255.255.0.0` → `ping 192.168.40.11`.
- **Expected (real lab):** PC-1 ARPs for 192.168.40.11. R2 G0/1 has a route to 192.168.40.0/24, so it answers the ARP with its own MAC (proxy ARP), and the ping succeeds.
- **Actual:** «Respuesta desde 192.168.30.11: Host de destino inaccesible.» ×4. In **Jaula rota**, the `pc/mask` fault explanation says «hace ARP directamente al destino … y nadie responde» (`ui/broken.js:66-67`). A student who learns this would be wrong at the sustentación.
- **Cause:** `engine/packets.js:20` (`arpResolve` only answers for the peer's own IP).

### BUG-16 · A PC configured with its gateway's IP still reaches PC-2
- **Round 2 status:** REGRESSED (partly). The conflict message on save, «Error general» on ping and `%IP-4-DUPADDR` on R2 all work. «(Duplicado)» in `ipconfig` cannot be seen because `ipconfig` itself now crashes (BUG-31).
- **Severity:** conceptual-error
- **Steps:** PC-1 IP `192.168.30.1`, gateway `192.168.30.1` → `ping 192.168.40.11`.
- **Actual:** 4/4 replies, TTL=126. The reply is "delivered" to R2 because R2 owns that address (`packets.js:37-38`).
- **Expected:** Windows detects the conflict («conflicto de direcciones IP») and the IP is not usable, so the ping fails.

### BUG-17 · Windows cannot ping its own IP, or 127.0.0.1 when the link is down
- **Round 2 status:** FIXED (`tiempo<1m TTL=128` for its own IP and for 127.0.0.1).
- **Severity:** minor / conceptual. `ping 192.168.30.11` from PC-1 → «Host de destino inaccesible» (the app ARPs for itself). Windows answers from loopback.

### BUG-18 · A PC with no gateway shows timeouts instead of Windows' «Error general»
- **Round 2 status:** FIXED. The ping shows 4× «PING: error en la transmisión. Error general.». tracert prints «Error de transmisión: error general.», consistent with ping (formatted as hop 1, minor).
- **Severity:** minor / conceptual (medium-high confidence)
- **Steps:** PC-1 without a gateway → `ping 192.168.40.11`.
- **Actual:** 4× «Tiempo de espera agotado», while `tracert` for the same case says «Host de destino inaccesible», which is inconsistent.
- **Expected (Windows):** `PING: error en la transmisión. Error general.`
- **Cause:** `hostFail:'nogw'` (`engine/packets.js:53`) is not handled in `hostPing` (line 106 only handles `'arp'`).

---

## D. 3D scene and cabling

### BUG-19 · Cables hanging in front of ports steal the click: the student selects, and can then delete, the wrong cable
- **Round 2 status:** FIXED. In the original order (R1–R2, R1–R3, then the LANs), every click hit the intended port, and each cable showed the toast «Conectado: …».
- **Severity:** major
- **Steps:**
  1. Cable R1 G0/0–R2 G0/0, then R1 G0/1–R3 G0/0.
  2. In the **Routers** view, click R2 G0/1 to start the PC-1 LAN cable.
- **Actual:**
  - The R1 G0/1–R3 G0/0 cable crosses directly over R2 G0/1 ([46-cables-occlude-ports.png](screenshots/46-cables-occlude-ports.png)). The click selects that cable («Cable UTP: R1 G0/1 ↔ R3 G0/0 · Desconectar»).
  - The student's next click on B05 becomes «Extremo 1» of a new cable, and the following click silently creates a wrong cable (in my run, R3 G0/1 ↔ B05).
  - In the Patch panel view, clicking B05 can likewise select the R1–R3 cable, so «Desconectar» removes the wrong link.
- **Cause:** `scene/index.js:286-287`: the raycast returns the nearest hit and cables are pickable. Ports should take priority while a cable is pending, or when the hit port is within a few pixels.

### BUG-20 · A console cable can be plugged into a G0/x port, and UTP cables into anything RJ-45, with no warning
- **Round 2 status:** Kept on purpose; it is now explained in PuTTY.
- **Severity:** minor. This is realistic physically, but the student gets no feedback at all: see BUG-01, where PuTTY shows nothing.
- **Cause:** `engine/cabling.js:110-113` only checks connector shapes.

### BUG-21 · Switch ports cannot be clicked
- **Round 2 status:** Deferred (switch modelling is the next phase). The simplification text now mentions the 2960 switches.
- **Severity:** minor / content. The student cannot practise "UTP into a switch instead of the router". This also hides a content issue: the official Topology 1 diagram (hoja de ruta 5.1) shows a 2960 switch between R2 and PC-1 and between R3 and PC-2, while the app says «no se modelan … los switches» and «los switches no se usan en la Topología 1» (README).

---

## E. Guided-lab tracking and Jaula rota

### BUG-22 · The «Pruebas locales» step can never be completed if routing is configured first
- **Round 2 status:** FIXED. Step 6 is completed after the routes exist.
- **Severity:** major (the student does everything right and never sees «Laboratorio completo»)
- **Steps:** Configure cabling, IPs and RIP on all three routers → wait about 10 s → ping each gateway and PC-2 (success).
- **Actual:** Steps 7 and 8 are ✓, but step 6 stays ☐ (6/8). `P.remoteFail` is only set when the PC-1 → PC-2 ping fails while no router has learned routes. A student whose RIP converges before that ping (the real clock converges in about 10 s) has no way to satisfy it except by removing routing.
- **Cause:** `ui/terminal.js:105`, `ui/tasks.js:49`.

### BUG-23 · «Reportar» with an empty Equipo/Causa shows no message
- **Round 2 status:** FIXED («Elige el equipo y la causa antes de reportar.»).
- **Severity:** minor
- **Cause:** `ui/broken.js:150` sets `B.lastMsg` and then calls `renderBrokenLive()`, which only redraws `#brStat`, not `#repMsg`.

### BUG-24 · Winning the challenge yanks the student to the Guía tab before they can see the ping output
- **Round 2 status:** FIXED. The student stays on Terminal, the ping output stays visible, and a toast says «Jaula reparada… Mira tu puntaje en la pestaña Guía.» ([r2-40](screenshots/r2-40-broken-win-toast.png)).
- **Severity:** minor
- **Cause:** `ui/broken.js:159` `setTab('guia')`, called from inside `pcCommand` (`ui/terminal.js:103`) before the output is appended.

### BUG-25 · A swapped-port fault (cable R1 G0/0 ↔ R2 G0/2) only accepts R2 as the device; reporting R1 costs −8
- **Round 2 status:** FIXED. «R1 cable» was accepted for a cable R1 G0/0 ↔ R2 G0/2 fault.
- **Severity:** minor (fairness). Both ends of the same cable are equally "the device" from the student's point of view.

### BUG-26 · The verification-order rule penalises natural exploration (−10)
- **Round 2 status:** FIXED. The order is shown as a note that does not cost points ([r2-41](screenshots/r2-41-broken-score.png)).
- **Severity:** minor (design)
- **Steps:** Run `show ip int brief`, `show run`, `show ip route` on R1, then ping the gateway from a PC.
- **Actual:** «orden de verificación no respetado (−10)» because step 3 (ping) came after step 4 (route) for the first time.

### BUG-27 · «Aplicar (reinicia la jaula)» and «Reiniciar jaula» wipe all cables and configuration without confirmation
- **Round 2 status:** FIXED. A `confirm()` dialog appears; dismissing it keeps everything, and X/Y are reverted.
- **Severity:** minor / UX. A student who corrects X or Y mid-lab loses everything.

### BUG-28 · The status chip says «RIP estable · ronda 1» before the student has touched anything
- **Round 2 status:** FIXED («RIP en 1/3 routers» → «RIP estable · 2/3 routers»).
- **Severity:** minor (confusing)
- **Cause:** R1 boots with the previous group's RIPv2 configuration (intentional), so the event log says «RIP convergió» at t=30 s.

### BUG-29 · The Guía says «R1, R2, R3 (columna central)», but the routers are in the 2nd of 5 racks
- **Round 2 status:** FIXED («rack de routers, 2.º desde la izquierda»).
- **Severity:** minor
- **Where:** `ui/guide.js:41`

### BUG-30 · `/favicon.ico` returns 404 on every load (console error)
- **Round 2 status:** FIXED (inline SVG favicon; no more 404).
- **Severity:** minor

---

## F. New in round 2

### BUG-31 · `ipconfig` crashes: «NET.hostDup is not a function»
- **Severity:** major. `ipconfig` is step 2 of the verification order and the main way to diagnose the Jaula rota PC faults. It is also how BUG-16 «(Duplicado)» is meant to be seen.
- **Steps:** Any state → Terminal → Símbolo del sistema → `ipconfig` + Enter.
- **Expected:** «Configuración IP de Windows …».
- **Actual:** Nothing is printed: no echo and no new prompt. The page logs `TypeError: NET.hostDup is not a function at pcCommand (ui/terminal.js:152)`. This happens in the guided lab and in Jaula rota.
- **Cause:** `hostDup` is defined and exported in `engine/cabling.js:72` but is missing from the re-export list in `engine/index.js:10`. `ping`/`tracert` import it directly from `cabling.js`, so they work. The 19 engine tests don't cover the UI path.
- **Fix:** One line: add `hostDup` to `engine/index.js:10`. A test that every `NET.x` used in `src/ui` is exported would catch this class of bug. I checked: `hostDup` is the only missing name.

### BUG-32 · RIP route ages are random per route, not per update
- **Severity:** minor / conceptual
- **Steps:** Converged RIP → R1 `show ip route`, then `show ip protocols`.
- **Actual:** Routes learned in the same update from the same neighbor show different ages (`172.16.0.0 … 00:00:02` and `192.168.30.0 … 00:00:17`, both via 192.168.10.13). «Last Update» for that gateway is a third value (`00:00:07`).
- **Expected:** One periodic update refreshes all its routes at once, so they share the same age, which equals the source's «Last Update».
- **Cause:** `engine/ios/show.js:13-17` hashes `r + key` per route. It should hash on the next hop.

### BUG-33 · Windows ping summary does not match the per-reply times
- **Severity:** minor
- **Actual:** Four «tiempo=1ms» replies followed by «Mínimo = 0ms, Máximo = 1ms, Media = 0ms».
- **Expected:** Real Windows would say «Mínimo = 1ms, Máximo = 1ms, Media = 1ms».
- **Cause:** `engine/packets.js:115-117`.

### BUG-34 · Ctrl+Z in EXEC mode echoes «^Z», and «^Z» is stored in `show history`
- **Severity:** minor (cosmetic). Real IOS ignores Ctrl+Z in EXEC mode and never puts it in the history.

### BUG-35 · `%OSPF-4-NORTRID` is printed twice
- **Severity:** minor
- **Steps:** `router ospf 1` on a router with no interface up.
- **Actual:** The message is printed immediately (`engine/ios/cli.js:190`) and again on the next step without the process number (`engine/ospf.js:136`).

### BUG-36 · On narrow widths, opening the Terminal tab or tapping a PC does not scroll to the panel
- **Severity:** minor / UX (medium confidence; it may be specific to headless Chrome)
- **Steps:** 390×844 (touch) → tap the Terminal tab, or tap the PC-1 monitor in the Puestos view.
- **Actual:** `scrollY` stays 0 after 1–2 s. Only the panel's tab bar is visible at the bottom ([r2-54](screenshots/r2-54-w390-tap-pc.png)).
- **Note:** Calling `document.querySelector('.side').scrollIntoView({behavior:'smooth'})` by hand works. The call in `ui/app.js:24` is probably cancelled by the re-render or focus that runs right after it in `setTab`. Calling it after the render (in a `requestAnimationFrame`) or with `behavior:'auto'` would avoid this.

### BUG-37 · At 1366 px, `show ip int brief` still overflows by about 17 px
- **Severity:** minor
- **Actual:** The «Protocol» header is cut to «Protoco» (`#tout` scrollWidth 552 vs clientWidth 535) ([r2-50](screenshots/r2-50-1366-ipintbrief.png)). The data columns fit.

---

## Round 2 conceptual review: proxy ARP and Windows ARP

| Behaviour now modelled | Real IOS / Windows | Confidence |
|---|---|---|
| IOS answers an ARP for an address it routes out of a *different* interface (proxy ARP, on by default). The /16 PC pings PC-2 and R1 successfully; tracert hop 1 = 192.168.30.1. | Correct: `ip proxy-arp` is the IOS default on Ethernet interfaces. | High |
| No proxy when the route points back out the receiving interface (gateway `.254` on the same LAN gets no answer). | Correct. | High |
| `no ip proxy-arp` on R2 G0/1 → the /16 PC gets «Host de destino inaccesible» from its own IP; `show run` shows ` no ip proxy-arp`. | Correct. | High |
| IOS ignores an ARP request whose sender IP is not in the receiving interface's subnet (the PC typo 192.168.3.11). | Correct: `debug arp` shows «req filtered … wrong cable». | High (~85 %) |
| Windows ARPs for an off-subnet default gateway. The save warns «la puerta de enlace predeterminada no está en la misma red…». With gateway 192.168.40.1 on PC-1, R2 proxies and the ping *succeeds*. | Windows accepts an off-subnet gateway after the warning and treats it as on-link, so the ARP-then-proxy chain is plausible. The exact Windows reply in the 192.168.3.11 case («Host de destino inaccesible» from its own IP vs. timeouts) is uncertain. | Medium (~60 %) |
| PC whose IP equals the gateway: Windows conflict message, «Error general», `%IP-4-DUPADDR … sourced by …` on R2. | Correct in spirit: Windows reports the conflict and stops using the address. | High for the router message, medium for the exact Windows text |
| Ping statistics: unreachable replies count as «recibidos». | Correct (a well-known Windows quirk). | High |

The rewritten Jaula rota PC-fault explanations are now conceptually sound:
- «faltó un dígito … el router ignora un ARP cuyo remitente no está en la subred …»
- «Ojo: una máscara /16 no siempre rompe el ping con routers Cisco, porque contestan con proxy ARP»
- no gateway → «Error general»

I have no remaining conceptual objections in the RIP/OSPF/ARP/ICMP paths I exercised, beyond BUG-32.

---

## Missing course coverage

| Guide / activity | Weight | In app? |
|---|---|---|
| 6.1 RIPv1, Topology 1 (Guía 3) | 5 % | Yes |
| 6.2 OSPF, Topology 1 (Guía 3) | 5 % | Yes |
| Static routes `ip route …` (Guía 3, theory section) | – | No (`ip route` → «no se simula») |
| 6.3 RIPng, Topology 2 (Guía 4) | 9 % | **No** |
| 6.4 OSPFv3, Topology 2 (Guía 4) | 9 % | **No** |
| 6.5 BGP, Topology 3 (Guía 5) | 12 % | **No** |
| Switches in Topologies 1 and 2 (2960-24TT between the router and each PC) | – | No |
| Wireshark capture (UDP 520, IP proto 89, UDP 521, TCP 179) | gate for the Entrega Intermedia | No (the event log mentions ports only) |

Between them, the uncovered activities carry **30 % of the lab grade**, versus 10 % for the two covered ones.

### Topology 2 (IPv6: RIPng / OSPFv3), from hoja de ruta §5.2 and Guía 4
- **Devices:** the same physical shape as Topology 1: PC-1 – S1 (2960) – R2 – R1 – R3 – S3 (2960) – PC-2. There are no loopbacks.
- **Addressing:**

  | Device / interface | Address |
  |---|---|
  | R1 G0/0 | `2001:ABCD:1435:A1::Y/64` |
  | R1 G0/1 | `2002:ABCD:1435:B1::Y/64` |
  | R2 G0/0 | `2001:ABCD:1435:A1::Y+1/64` |
  | R2 G0/1 | `2002:ABCD:1435:C1::1/64` |
  | R3 G0/0 | `2002:ABCD:1435:B1::Y+1/64` |
  | R3 G0/1 | `2002:ABCD:1435:D1::1/64` |
  | PC-1 | `2002:ABCD:1435:C1::YX/64`, gateway `…C1::1` |
  | PC-2 | `2002:ABCD:1435:D1::YX/64`, gateway `…D1::1` |

- **Commands needed:**
  - Base: `ipv6 unicast-routing`, `ipv6 address X/64`.
  - Static routes: `ipv6 route`.
  - RIPng: `ipv6 router rip <name>`, `ipv6 rip <name> enable` (per interface).
  - OSPFv3: `ipv6 router ospf 1` + `router-id 1.1.1.1` (mandatory when there is no IPv4), `ipv6 ospf 1 area 0` (per interface).
  - Verification: `show ipv6 route` (next hops are `FE80::` link-local addresses), `show ipv6 interface brief`, `show ipv6 protocols`, `show ipv6 rip database`, `show ipv6 ospf`, `show ipv6 ospf neighbor`, `show ipv6 ospf interface [brief]`.

### Topology 3 (BGP): requires **3 PCs**, from hoja de ruta §5.3 (figure + table) and Guía 5

The user's report is correct: the topology needs **PC-0, PC-1 and PC-2**, while the app has only two.

- **Devices:**
  - 3 routers (Cisco 2911): R1, R2, R3.
  - 3 switches (2960-24TT): Switch2, Switch0, Switch1.
  - 3 PCs: PC-0, PC-1, PC-2.
- **Links** (dashed lines in the figure are router–router or router–switch; solid lines are switch–PC):
  - R1 G0/1 ↔ R2 G0/0: network 192.168.30.0/24
  - R2 G0/1 ↔ R3 G0/0: network 192.168.40.0/24
  - R1 G0/0 ↔ Switch2 ↔ PC-0: LAN 192.168.10.0/24 (AS 100)
  - R2 **G0/2** ↔ Switch0 ↔ PC-1: LAN 192.168.60.0/24 (AS 200). R2 uses all three GigabitEthernet ports.
  - R3 G0/1 ↔ Switch1 ↔ PC-2: LAN 192.168.50.0/24 (AS 300)
- **Shape:** R2 is the hub in the middle and R1 is an edge router. This is the opposite of Topology 1, where R1 is in the middle. There are no loopbacks.
- **Addressing** (X = section, Y = group; «YX» is concatenation; «X+1» and «X+Y» are sums), all /24 (255.255.255.0):

  | Device | Interface | IP | Gateway |
  |---|---|---|---|
  | R1 | G0/0 | 192.168.10.1 | N/A |
  | R1 | G0/1 | 192.168.30.X+1 | N/A |
  | R2 | G0/0 | 192.168.30.YX | N/A |
  | R2 | G0/1 | 192.168.40.YX | N/A |
  | R2 | G0/2 | 192.168.60.1 | N/A |
  | R3 | G0/0 | 192.168.40.X+1 | N/A |
  | R3 | G0/1 | 192.168.50.1 | N/A |
  | PC-0 | NIC | 192.168.10.X+Y | 192.168.10.1 |
  | PC-1 | NIC | 192.168.60.X+Y | 192.168.60.1 |
  | PC-2 | NIC | 192.168.50.X+Y | 192.168.50.1 |

  Guide example (Sección 5, Grupo 1): R1 G0/1 = 192.168.30.6, R2 G0/0 = 192.168.30.15, PC-0 = 192.168.10.6.
- **AS numbers:** R1 = AS 100, R2 = AS 200, R3 = AS 300. All sessions are eBGP: R1–R2 over 192.168.30.0/24 and R2–R3 over 192.168.40.0/24.
- **Configuration to support:**
  - `router bgp <ASN>`
  - `neighbor <peer IP> remote-as <ASN>`
  - `network <net> mask <mask>`. A network is advertised only if it exists in the routing table with that exact mask.
- **Expected configuration:**
  - R1: `router bgp 100`, `neighbor 192.168.30.YX remote-as 200`, `network 192.168.10.0 mask 255.255.255.0`, `network 192.168.30.0 mask 255.255.255.0`.
  - R2: `router bgp 200`, `neighbor 192.168.30.X+1 remote-as 100`, `neighbor 192.168.40.X+1 remote-as 300`, networks 30, 40 and 60.
  - R3: `router bgp 300`, `neighbor 192.168.40.YX remote-as 200`, networks 40 and 50.

  The Guía 5 illustration uses `neighbor 192.168.40.2 remote-as 200` as a generic example. This is inconsistent with the table (R2 G0/1 = 192.168.40.YX). A developer should follow the table.
- **Behaviour to simulate:**
  - Session states Idle / Connect / Active / OpenSent / OpenConfirm / Established, with the console message `%BGP-5-ADJCHANGE: neighbor <ip> Up`.
  - Messages OPEN, UPDATE, KEEPALIVE and NOTIFICATION over TCP 179.
  - Administrative distance 20 for eBGP (200 for iBGP, which is not used here).
  - AS_PATH loop prevention.
- **Verification output:**
  - `show ip bgp summary`: a number in the last column means Established; a state name means not established.
  - `show ip bgp`: Path column. On R1, 192.168.50.0/24 must show Path «200 300».
  - `show ip route`: `B … [20/0]`.
- **Frequent errors from Guía 5:**
  - A wrong neighbor IP or remote-as, or a shut interface: the session does not form.
  - The network or mask does not match the routing table exactly: the network is not advertised.
  - A `network` statement is missing on one router: the sessions are up but the ping fails because there is no return route.
- **COM port / patch jack:** not stated anywhere in the course guides. The app's current B05/COM4 and F05/COM3 are its own README assumptions. A third station (jack and COM) must be chosen by the developer and confirmed with the lab staff.
