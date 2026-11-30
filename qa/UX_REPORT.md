# NETLAB · La Jaula: student experience report

**Tester role:** a new Uniandes student who has read the hoja de ruta and Guías 1–5 but has never opened the app.
**Setup:**
- Vite dev server, headless Chrome 1366×800, plus 390, 768 and 1920 px.
- Every action was a real click or key press. Port positions in 3D were found by projecting the scene's known port coordinates through the same camera presets the app uses; the hover tooltip confirmed each target.
- **I never reached into app state.** No `import('/src/ui/state.js')` was needed.

See [BUGS.md](BUGS.md) for the precise defect list (IDs BUG-xx).

---

## 0. The terminal ("no pude usar la terminal"): what actually happens

I reproduced this. Several problems pile up, and together they make the terminal feel dead.

1. **Where is it?** The terminal is the «Terminal» tab on the right, or a click on a PC monitor in 3D. Both are fine. The tab opens on «Configuración IP», not on a console, which is OK.
2. **Símbolo del sistema:**
   - I clicked the sub-tab and started typing `ipconfig`. **Nothing happened**: the input is not focused when the sub-tab opens (BUG-03).
   - The input line has no border, no background and no focus ring (`outline:none`), so I could not see where to type (BUG-02).
   - Once I clicked exactly on the thin line next to `C:\Users\lab>`, it worked well: `ipconfig`, `ping`, `tracert`, `cls`, ↑ history.
   - After `cls`, focus is lost again.
3. **PuTTY:**
   - The default `COM1` gives «Unable to open connection to COM1 / Unable to open serial port». This is realistic and good. The collapsible «Administrador de dispositivos de PC-1» shows `COM4`, which is a nice touch, but it is collapsed and easy to miss.
   - With `COM4` and **no console cable**: a black window. I typed `enable` + Enter and **my text vanished**: no echo, no error, nothing ([16](screenshots/16-putty-no-cable-typed.png)). This is the core dead end (BUG-01). Nothing in the Guía tells you, *before* this point, that you need the light-blue «Consola (RJ-45 ↔ DB-9)» cable from the PC's DB-9 port to the router's CONSOLE port. That hint only appears behind «Pedir pista» on step 3.
   - I plugged the cable in while the session was open. The window stayed black and the header still said «sin router al otro extremo» (BUG-05). Only after I pressed Enter blindly did «Continue with configuration dialog? [yes/no]:» appear. Real PuTTY behaves the same way, but a first-timer doesn't know to press Enter.
   - **Clicking inside the black PuTTY window and typing** (what everyone does in real PuTTY) does nothing: focus stays on the page body (BUG-02, [17](screenshots/17-putty-click-window-type.png)).
   - **Wrong speed (115200):** garbled characters ([22](screenshots/22-putty-wrong-speed.png)). This is realistic and good, although the commands still run on the router (BUG-07).
   - **Typing `ping <own interface IP>`** (a very natural first test) makes the command vanish with a JS exception (BUG-04). This is a second way to make the console look broken.
   - Once all of this is understood, the console works well:
     - Tab completion, ↑/↓ history and abbreviations (`en`, `conf t`, `sh ip int br`).
     - `do show …`.
     - The Translating… hang with the «Ctrl+Shift+6» bar.
     - Syslog lines arriving asynchronously.

**Root cause, in one sentence:** the terminal gives no feedback when nothing is connected (`ui/terminal.js:58`), the input is visually invisible and doesn't take focus from clicks on the window (`styles.css:89`, no focus forwarding), every re-render drops focus (`ui/terminal.js:42`), and `ping` to an own address crashes silently (`engine/packets.js:75`). None of these is a keyboard-event bug; the key handler itself (`ui/events.js:58`) works once focus is in `#tin`.

---

## 1. First contact

- **What I saw** ([01](screenshots/01-first-load-1366.png)):
  - A dark 3D cage on the left.
  - «Antes de ir a la jaula: practica el montaje completo» with an addressing table on the right.
  - Cable and camera toolbars.
  - A hint bar: «Elige el tipo de cable y haz clic en dos puertos para conectarlos…».
- **Purpose:** clear enough after reading the right panel. Nothing says *how to use the app* (there is no onboarding, tour or "start here").
- **X and Y:** labelled «Sección (X)» and «Grupo (Y)». They are understandable for someone who read the hoja de ruta, but nothing explains them in the app. «YX» is explained only in a hidden hint («Pedir pista»).
- **Confusing on arrival:**
  - The clock is already running.
  - The top chip says «RIP estable · ronda 1» although I configured nothing. This comes from R1's leftover configuration, which is a good trap but unexplained (BUG-28).
  - «Routers asignados: R1, R2, R3 (columna central)», but the routers are in the 2nd rack (BUG-29).
- **The 3D view at default zoom is too far away to click anything.** I had to find the «Ver: Routers / Patch panel / Puestos» buttons, which work well ([02](screenshots/02-cam-routers.png), [30](screenshots/30-cam-desk.png)).
- **«Paso», «Pausar»:** their meaning (simulation time) is not explained.

## 2. Guided RIP lab, end to end (Sección 3, Grupo 12, so YX = 123)

| Step | What I did | Result | Attempts / feeling |
|---|---|---|---|
| Plan | Typed YX as 36 (multiplication), clicked «Comprobar tabla» | Red borders, «Hay direcciones por corregir» ([40](screenshots/40-plan-checked-wrong.png)); fixed to 123 → «Tabla correcta» | 2. Good feedback. Inputs are too narrow (`192.168.30.12…` is truncated). |
| Cabling | R1–R2, R1–R3, then R2 G0/1 → B05 | **The click on R2 G0/1 selected the R1–R3 cable hanging over it** (BUG-19, [46](screenshots/46-cables-occlude-ports.png)). The next clicks created a wrong cable R3 G0/1 ↔ B05 without me noticing. | Lost about 5 minutes. Retried cabling the LANs first and it worked. The task counter «n de 4 enlaces» helped. |
| Console | Console cable PC-1 COM → R1 CONSOLE; PuTTY COM4 | Worked once I understood BUG-01/02/05 | See §0 |
| R1 | `show run` revealed the previous group's config: `version 2`, `network 10.0.0.0`, G0/1 `shutdown`, IPs .9 | Excellent realism. Re-addressed and `no shut`. | — |
| R2/R3 | Dialog `no`, hostname, interfaces, loopbacks | Correct IOS output, syslog lines, `show ip route` with C/L entries exactly as in Guía 2 | Smooth |
| Moving the console | Click PC-1 COM → hint «Cable de consola: PC-1 COM ↔ R1 CONSOLE · Desconectar» → re-plug to R2 | Works; the PuTTY session stays open and the next Enter attaches to R2 | Not obvious that clicking a port with a cable selects the cable |
| PCs | Configuración IP tab, «Aceptar» | «Configuración guardada.» Ping to the gateway OK, ping to PC-2 → «Host de destino inaccesible» from 192.168.30.1 (correct) | Smooth |
| RIP | `router rip`, `version 1`, networks on R2/R3; on R1 I forgot to change `version 2` | No routes anywhere. `show ip protocols` on R1 showed «send version 2, receive version 2» → fixed. | Great diagnostic moment |
| Ping | PC-1 → PC-2 | First ping «Tiempo de espera agotado» then 3 replies (ARP), TTL=125; `tracert` shows 192.168.30.1 → 192.168.10.12 → 192.168.20.13 → host, which is correct ([43](screenshots/43-rip-ping-ok.png)) | — |
| Red tab | | Logical topology plus Kurose-style distance vectors `dR1(…) = (1,1,0,0,1,1)`, the received vector table, and a hop-by-hop ping explanation ([45](screenshots/45-red-tab-rip.png)). Very good teaching value. The SVG labels overlap and are tiny. | — |

Total: about 8/8 steps, but only because I already knew the IOS commands. A first-timer would stall at cabling (occlusion) and at PuTTY.

## 3. Guided OSPF lab

- **Deliberate mistakes:**
  - Process ID 10 on R2 and 1 elsewhere: works, as it should (Guía 3).
  - `network 192.168.30.0 255.255.255.0 area 0` on R2: stored as `network 0.0.0.0 255.255.255.0 area 0`. The LAN is missing from `show ip ospf interface brief`. This is correct IOS behaviour.
  - R3 link in `area 1`: no adjacency on R1 G0/1 (`DR 0/0`).
- **Fixing:** `no network …` / `network …` fixed it. After a few «Paso» clicks:
  - `show ip ospf neighbor` shows `FULL/DR` / `FULL/BDR`.
  - Routes appear as `O 192.168.30.0/24 [110/3]` and the loopback as `O 172.16.1.1 [110/2]` under `172.16.0.0/32 is subnetted`. These costs are correct.
- **Red tab** ([52](screenshots/52-red-ospf.png)):
  - Phases 1–5.
  - Neighbor table.
  - The LSDB with transit/stub links and the «loopback → /32» note.
  - Dijkstra iterations with ◀ ▶.
  - This is the strongest part of the app.
- **Missing:** nothing told me in the console *why* R3 had no neighbor. Real IOS would also be silent without `debug`, but the app's event log said it clearly, which is fine.

## 4. Deliberate mistakes: how the app reacts

**Realistic and recoverable:**
- Wrong COM (`Unable to open serial port`).
- Wrong baud (garbage).
- Console cable into the wrong router (the prompt shows the other hostname; the header says «cable de consola en R3»).
- `router rip` / `conf t` / `show running-config` in user EXEC → `% Invalid input` with the caret.
- `ip address` / `no shutdown` / `show ip route` in global config → `% Invalid input`.
- A misspelled word in exec mode → `Translating "shwo"...domain server (255.255.255.255)`, the input is blocked and a yellow bar shows the «Ctrl+Shift+6» button. The real key chord works, and the toast suggests `no ip domain-lookup`. After that, `Translating "shwo"` / `% Unknown command…` is immediate. ([60](screenshots/60-translating.png))
- `Bad mask /24 for address 192.168.10.0`.
- `% 192.168.10.0 overlaps with GigabitEthernet0/0`.
- `int fa0/0` / `int g0/3` invalid.
- Forgetting `no shutdown` → `administratively down`.
- Unplugging the R1–R3 cable → `%LINK-5-CHANGED … down` on the console and RIP routes withdrawn.
- RIP version mismatch with `debug ip rip` → `RIP: ignored v1 packet from 192.168.10.2 (illegal version)`.
- A missing `network 172.17.0.0` → that loopback is unreachable.
- `reload` without saving → R1 comes back with *the previous group's* saved config. This is an excellent lesson.
- `copy run start` with the `Destination filename [startup-config]?` prompt, `wr`, `show startup-config`.
- LAN into the wrong jack (B06) → PC «medios desconectados»; the Red tab shows «PC ajeno (B06)».
- PC wrong gateway in the same net → «Respuesta desde 192.168.30.11: Host de destino inaccesible».
- PC network or broadcast address and invalid masks are rejected with clear Spanish messages.

**Confusing, wrong or a dead end:**
- RIP `network … 255.255.255.0` accepted silently (BUG-08).
- `sh ?` doesn't list show options (BUG-09).
- Ctrl+Z doesn't work (BUG-06).
- PC mask /16 fails (it would succeed on real Cisco thanks to proxy ARP, BUG-15).
- PC IP = gateway still works (BUG-16).
- No gateway shows timeouts instead of «Error general» (BUG-18).
- A duplicate router IP is not flagged (BUG-13).
- Configuring routing before the local tests makes step 6 impossible (BUG-22).
- «Aplicar» for X/Y and «Reiniciar jaula» wipe everything with no confirmation (BUG-27).
- Cannot cable into a switch (BUG-21).

## 5. «Jaula rota»

- **Codes:**
  - An invalid code (`ABC`) gives «Código no válido. Formato: RIP-2-4821 u OSPF-1-77.», which is clear.
  - The lowercase `rip-2-4821` is accepted.
  - «Generar jaula rota» with OSPF and 3 faults produced `OSPF-3-81507`.
- **RIP-2-4821:** I diagnosed it with `show ip int brief` (R1 G0/0 and R2 G0/0 down/down), the 3D hover (the cable goes R1 G0/0 ↔ R2 G0/2), and `show ip protocols` (R1 is missing `192.168.10.0`).
  - A wrong report (R3, version) gives «No hay una falla sin reportar de ese tipo en R3…», which is good.
  - An empty report gives no message (BUG-23).
  - The hints are layered and useful («Paso 1 … mira los cables en la jaula», «Revisa R2 G0/0»).
  - Reporting the swapped cable as R1 is rejected; only R2 counts (BUG-25).
  - After fixing it, the ping succeeded and I was yanked to the Guía (BUG-24).
  - Score **90/100** with «orden de verificación no respetado (−10)». I only looked at `show run` after `show ip route` (BUG-26).
  - The «Para la sustentación» explanations are excellent ([72](screenshots/72-broken-done.png)), except the PC-mask explanation, which is conceptually wrong (BUG-15).
- **«Repetir este código»** resets correctly.
- **OSPF-3-77** combined R3 G0/0 shut, a swapped port and PC-1's gateway set to 192.168.40.1. All were discoverable with `show ip int brief`, `ipconfig` and `show ip ospf interface brief`.

## 6. Other areas

- **Referencia:** accurate and compact (CLI modes, wildcard rule, frequent errors). The wording «? lista opciones» overpromises (BUG-09), and «network con máscara» contradicts the engine (BUG-08).
- **Camera:**
  - The presets are smooth.
  - Orbit drag and wheel zoom work.
  - In the «Switches» view, the top switch is hidden under the toolbar.
  - At 1366 px, the «Jaula» view cuts PC-2 off the right edge.
- **Toasts / hint bar:**
  - The cable error toasts are clear («Un patch cord UTP tiene conectores RJ-45 en ambos extremos…», [32](screenshots/32-utp-into-console-toast.png)).
  - The hint bar always explains the pending end.
  - Toasts persist for 3.8 s, so a stale toast can sit over the next action.
- **Widths:**
  - **1920 / 1366:** fine. In the 500 px side panel, `show ip int brief` lines are cut at «Status» and need horizontal scrolling ([66](screenshots/66-router-ping-own-ip.png)).
  - **768:** the 3D view sits on top and the panels below. Usable, with no horizontal scroll ([80-w768](screenshots/80-w768.png)).
  - **390:** no horizontal page scroll, but the 3D stage is short, the hint bar covers about a third of it, and the ports are tiny and hard to tap. The sub-tab «PuTTY (consola)» is cut off. Clicking a PC in 3D switches to the Terminal tab, which is off-screen below, so nothing appears to happen ([80-w390](screenshots/80-w390.png), [81-w390-term](screenshots/81-w390-term.png)).

## 7. Course content a student cannot practise

- IPv6 / RIPng / OSPFv3 (Topology 2).
- BGP (Topology 3, which needs **three** PCs and three switches).
- Static routes.
- The 2960 switches drawn in all three official topologies.
- Wireshark.

Details and the full Topology 3 specification are in [BUGS.md → Missing course coverage](BUGS.md#missing-course-coverage).

## What works well
- The R1 "previous group" config trap, reload-to-startup, the Translating… / Ctrl+Shift+6 flow, and realistic IOS output formats (routing tables, `debug ip rip`, `show ip ospf interface`).
- The ping and tracert TTLs, the ARP first-packet loss, and «Host de destino inaccesible» from the right source.
- The Red y protocolo tab: distance vectors in the course's notation, the OSPF LSDB and the step-through Dijkstra.
- The Jaula rota explanations for the sustentación.

---

## Prioritised UX improvements

1. **Onboarding:** a 5-step first-run overlay: «1) Pon X y Y → 2) Cablea (Ver: Routers / Patch panel) → 3) Cable de consola del PC (DB-9) al CONSOLE (celeste) → 4) Terminal → PuTTY → COM del Administrador de dispositivos → Enter → 5) Configura». Add a permanent «¿Cómo se usa?» link, and explain X/Y and «Paso / Pausar» inline.
2. **The terminal must never be silent:**
   - When no router answers, print a grey trainer note in the window (BUG-01).
   - Clicking anywhere in `.term` should focus `#tin`.
   - Give the input a visible border, caret and focus ring, and a live prompt (`R2#`) in front of it (BUG-02).
   - Refocus after every `renderTerm()` (BUG-03).
   - Re-render the header when cables change and show «Pulsa Enter para despertar la consola» (BUG-05).
   - Fix the self-ping crash and wrap `cli()` in try/catch so that an engine error prints `% NETLAB: error interno` instead of swallowing the line (BUG-04).
3. **Cabling picking:** ports must win over cables. Ignore cables while a cable end is pending, or offset or fade cables in the Routers view. Show a confirmation of the created link («Conectado: R2 G0/1 ↔ B05») (BUG-19).
4. **The guided steps must not dead-end:** accept the local test as done when it was satisfied at any time, or drop the "must fail" requirement once routing works (BUG-22). Ask for confirmation before «Aplicar (reinicia la jaula)» and «Reiniciar jaula» (BUG-27).
5. **Fix the conceptual errors before the pitch:**
   - Proxy ARP and the PC-mask explanation (BUG-15).
   - RIP `network` with a mask (BUG-08).
   - `?` help (BUG-09).
   - Ctrl+Z (BUG-06).
   - PC duplicate IP (BUG-16).
   - Windows self-ping and no-gateway output (BUG-17, BUG-18).
6. **Mobile (<1000 px):** scroll to the side panel when a PC is clicked, shrink the hint bar, and allow larger tap targets or a port list picker.
7. **Readability:**
   - Wider plan inputs.
   - A wider or resizable terminal so that `show ip int brief` fits.
   - Bigger SVG labels in the Red tab.
   - Expand the device-manager COM hint by default the first time.
8. **Jaula rota fairness:**
   - Accept either end of a swapped cable.
   - Show the empty-report message.
   - Don't switch tabs on success.
   - Make the order rule per device or a warning rather than −10.
9. **Coverage roadmap:** Topology 3 / BGP with a third PC (12 % of the grade), then Topology 2 IPv6 (18 %), and optionally the switches in the LAN path.

---

## Round 2 (retest after fixes, 2026-11-29)

Same tester, same journey, real clicks and keys only, against the dev server on :5181. Bug statuses are in [BUGS.md](BUGS.md) («Round 2 summary» at the top).

**First contact:**
- The 5-step «¿Cómo se usa?» overlay opens on the first visit ([r2-01](screenshots/r2-01-onboarding.png)). It answers exactly what I was missing: what the app is for, X/Y → Aplicar, which cable goes where and «Ver: Puestos», PuTTY with the COM from the Administrador de dispositivos, then IOS. It is skippable, Esc closes it, and it can be reopened from the header.
- The chip «RIP en 1/3 routers» and the «rack de routers, 2.º desde la izquierda» text no longer confuse.
- Pausar, Paso and Reiniciar have useful tooltips. Grupo (Y) still lacks one.

**Terminal — the original complaint is resolved:**
- PuTTY never stays silent now:
  - with no cable, a red box explains exactly what to plug and where ([r2-05](screenshots/r2-05-putty-no-cable.png));
  - with the console cable in G0/0, it says «no en un puerto CONSOLE»;
  - after plugging in, an amber box says «Pulsa Enter para despertar la consola» and the header updates live ([r2-06](screenshots/r2-06-putty-press-enter.png)).
- Clicking anywhere in the black window focuses the input, which now has a visible caret, a ring and the live prompt (`Router#`).
- Focus survives `cls` and sub-tab, tab and PC switches.
- `?` behaves like IOS. Ctrl+Z, the pipes and the wrong-baud warning all work.
- **But:** `ipconfig` now prints nothing at all (BUG-31, a one-line export fix). A new student will hit this in step 5 of the guided lab and in every Jaula rota with a PC fault. This is the only round-2 regression I found, and it hurts.

**Guided RIP lab:**
- Same run as round 1 (Sección 3 / Grupo 12, R1's leftover `version 2` trap). This time I cabled in the "natural" order, R1–R2, R1–R3, then the LANs. Every click hit the port, with a toast «Conectado: R2 G0/1 ↔ patch panel B05». That removes the 5-minute cabling dead end from round 1.
- Reached 8/8 «Laboratorio completo». «Pruebas locales» completes even when routing was configured first.
- Route ages look alive, though they are internally inconsistent (BUG-32).

**Guided OSPF lab:**
- Same mistakes as round 1 (mask instead of wildcard, area 1, different process IDs). They behave identically and correctly.
- `show run | section ospf` now works, and `show ip protocols` reports the ABR / 2 areas.

**Mistakes list:**
- Everything from round 1 still behaves, plus:
  - own-IP pings on router and PC;
  - «Error general» without a gateway;
  - the duplicate-IP messages on both routers and the PC;
  - proxy ARP: the /16 PC now works, and breaks again with `no ip proxy-arp` ([r2-30](screenshots/r2-30-proxy-arp-red.png)). The Red tab explains «R2 contesta el ARP … (proxy ARP)», which is a great teaching moment.
- The `confirm()` dialogs on «Reiniciar jaula» and on changing X/Y protect the work.

**Jaula rota:**
- RIP-2-1, RIP-2-54 and RIP-2-5 work. Empty reports now get a message. Either cable end is accepted.
- On success the student stays on the Terminal and sees the ping, with a toast pointing to the score ([r2-40](screenshots/r2-40-broken-win-toast.png)).
- The order is a non-penalising note (100/100 possible) ([r2-41](screenshots/r2-41-broken-score.png)).
- The new PC-fault explanations (gateway .254, no gateway, IP typo) are correct and teach proxy ARP explicitly.

**Widths:**
- 1366: `show ip int brief` almost fits; only «Protocol» is clipped ([r2-50](screenshots/r2-50-1366-ipintbrief.png)).
- 390: the hint bar is smaller, but tapping a PC or the Terminal tab still doesn't bring the panel into view in my headless run ([r2-54](screenshots/r2-54-w390-tap-pc.png), BUG-36).

**Verdict (student's point of view):** once BUG-31 (`ipconfig`) is fixed, the guided RIP and OSPF labs and Jaula rota are MVP-ready. A new student can now get from zero to a successful PC-1 → PC-2 ping without outside help. The remaining issues are cosmetic (BUG-32…37). With BUG-31 still present, I would not ship: `ipconfig` is on the guide's step list and in the verification order.

---

## Round 3 (final pass)

These were all re-verified with real interactions and are fixed:
- `ipconfig` in every state (normal, «(Duplicado)», media disconnected).
- Consistent RIP ages.
- The Windows RTT summary.
- Ctrl+Z in EXEC mode.
- A single NORTRID message.
- Phone-width scrolling to the panel ([r3-03](screenshots/r3-03-w390-term.png)).
- `show ip int brief` fitting at 1366 ([r3-02](screenshots/r3-02-1366.png)).
- The Grupo (Y) tooltip.

A full regression journey (onboarding, RIP 8/8, OSPF, two Jaula rota codes, mistakes sample) produced no regressions and no console errors. Only two cosmetic items remain: NORTRID appears late and without the PID (BUG-38), and syslog lines aren't wrapped (BUG-39).

**Verdict:** the guided RIP/OSPF labs and Jaula rota are MVP-ready from a new student's point of view.

---

## Round 5 — BGP lab (Topology 3, 3 PCs)

**As a student:**
- **Getting started:** after reading Guía 5 and §5.3, I clicked «6.5 BGP». The header switched to «Topología 3 · 6.5 BGP» and the Guía showed the Topology 3 table with formulas (`192.168.30.X+1`, `192.168.40.YX`, …). The «Routers asignados» block lists PC-0 · puesto D (D05 · COM5) with an honest note that this is an assumption ([r5-01](screenshots/r5-01-guia-bgp.png)).
- **Desk:** the desk now holds PC-0, PC-1 and PC-2, and the moved «Puestos» camera frames all three ([r5-20](screenshots/r5-20-desk-3pcs.png)).
- **Cabling:** the 5 cables and 3 console cables worked first time.
- **The lab:** I configured R1/R2/R3 with three PuTTY sessions in parallel (one per PC, so no cable moving). After BGP and a few «Paso» clicks, the chip read «BGP · 4/4 sesiones», R1's `show ip bgp` showed 192.168.50.0 with «200 300» ([r5-03](screenshots/r5-03-R1-show-ip-bgp.png)), all PC pairs pinged, and the steps reached 8/8 ([r5-04](screenshots/r5-04-tasks.png)).
- **Red y protocolo:** draws PC-1 under R2, labels AS 100/200/300, lists each session with a plain-Spanish «por qué», and shows the BGP table with AS_PATHs ([r5-05](screenshots/r5-05-red-bgp.png), [r5-10](screenshots/r5-10-red-why.png)). The «por qué» column is the best diagnostic aid in the app: «R1 no tiene "neighbor 192.168.30.15": no acepta la sesión que abre R2», «… anuncia AS 200 en su OPEN: NOTIFICATION 2/2».
- **Help:** `?` and Tab work on every BGP command I tried (`neighbor x ?` → `remote-as`, `<1-65535>`; `network x ?` → `mask`; `sh ip bgp su<Tab>`).

**What confused me:**
- **BUG-40:** when one router is missing its `network`, the ping «answers» with «Host de destino inaccesible» from a router on the far side. Guía 5 says the reply simply never comes back, so I would draw the wrong conclusion. This is the one thing that must be fixed.
- `no neighbor` gives no console feedback (BUG-41).
- The router-mode `?` list includes global commands (BUG-43).
- The PC-0 tooltip promises a terminal in Topology 1 (BUG-45).
- The Referencia mode table and verification order don't mention BGP (BUG-46).

**Regression:** switching between activities resets only when the topology changes, and asks first. RIP, OSPF and Jaula rota all still work afterwards.

**Verdict:** BGP is MVP-ready once BUG-40 is fixed. The rest is polish.

---

## Round 7 — IPv6 labs (Topology 2: RIPng and OSPFv3)

**As a student:**
- **Guía:** after Guía 4 and §5.2, «6.3 RIPng» switched the header to «Topología 2 · 6.3 RIPng (IPv6)». The table shows the §5.2 formulas with a /64 column and accepted my mixed-case and uncompressed entries. The input boxes are too narrow to read an IPv6 address back, though ([r7-01](screenshots/r7-01-guia-ripng.png)).
- **Consoles:** with only PC-1 and PC-2 I had to move a console cable for the third router, which is realistic.
- **The best lesson in this round:** forgetting `ipv6 unicast-routing` on R1 made IOS refuse my RIPng commands («% IPv6 routing not enabled»), and I had to re-enter them after enabling it. It's exactly what happens in the lab.
- **Help and output:** `?` covers all the new commands (`ipv6 ?`, `ipv6 router ?`, `ipv6 ospf 1 ?`, `show ipv6 ?`). The IOS and Windows outputs look like the real ones ([r7-02](screenshots/r7-02-R2-ripng.png), [r7-10](screenshots/r7-10-R2-ospf3.png)).
- **Results:** both labs reached 8/8 ([r7-03](screenshots/r7-03-ripng-tasks.png), [r7-11](screenshots/r7-11-ospf3-tasks.png)).
- **Red tab:** the new «IPv6 · tabla de R2» section explains the FE80:: next hops well ([r7-04](screenshots/r7-04-red-ripng.png)).

**What confused me:**
- The RIPng step text says «ipv6 rip  enable», with the name missing (BUG-52), and step 2 still says «Topología 1» (BUG-53).
- R1's leftover IPv4 RIP shows up as «RIP en 1/3 routers» and as an IPv4 vector table in the Red tab while I'm doing IPv6 (BUG-53).
- «TTL undefined» on every hop of the Red hop list ([r7-20](screenshots/r7-20-red-ttl-undefined.png), BUG-51).
- A PC with no IPv6 gateway fails with «Error general». In the real lab, the routers' Router Advertisements would give it one (BUG-47).

**Regression:** RIPv1, BGP and Jaula rota still work after switching activities back and forth.

**Verdict:** IPv6 is MVP-ready. Fix BUG-47's message and the cheap UI items before the pitch.

---

## Round 12 — the lab switch SW5 (2026-11-30, dev server :5199)

**As a student:**
- **First contact:** the walkthrough opened on a fresh browser. Page 3 told me, for the first time, that each LAN goes router → **SW5** → patch-panel jack, and that SW5's ports come in three groups. That surprised me, since the guide draws two separate switches, but it was clear enough to act on. The Guía «Switch» row gave me SW5's name, model and port ranges, and the cabling step's 4 hints (the switch-group hint is the second) said exactly what to do. I never had to guess which ports to use: Fa0/1 for the router and Fa0/2 for the jack were enough.
- **Finding the switch:** «Switches» flies to the rack, and the coloured bands «VLAN 10 · 1-8 / VLAN 20 · 9-16 / VLAN 30 · 17-24» read well at 1366 and 1920. But SW5 is not the bottom switch as the Guía says: the bottom one is SW6, also a «Catalyst 2960», with someone's cable in it (BUG-73). I hovered it, read «no lo uses», and went up one.
- **Where I got stuck:** when I clicked the holes I could see on SW5, nothing happened, or the tooltip named a different port: Fa0/2 under a top-row hole, nothing at all under bottom-row holes. I had to move the mouse ~20 px up and right until the tooltip showed the port I wanted. After connecting, the cable just vanished into the switch, with no plug and no LED. So I could never use the LED to check my work, which the onboarding tells me to do (BUG-65). Topology 1 then went **8/8** with RIPv1, Topology 2 **8/8** with RIPng (SLAAC worked before I typed anything), and Topology 3 **8/8** with BGP across three groups.
- **The mistakes taught the right things:**
  - With PC-1 in the wrong group, everything looked fine: the switch LEDs were "on", ipconfig showed my IP, and R2 was up/up. Yet ping said «Host de destino inaccesible» from my own IP. The Guía's «Revisa: … grupos distintos del switch, no se ven» showed me the cause straight away. The «Todos los LED verdes, pero…» row in Referencia says the same.
  - Putting both LANs in one group still pinged, and the Red log said why RIP ignored the other router's updates (wrong subnet).
  - Skipping the switch worked but was flagged.
  - Shutting R2 G0/1 left my PC «conectada» while the switch port went dark: a nice lesson that the PC's NIC talks to the switch, not to the router.
- **What I missed:**
  - I wanted `arp -a` on the PC and `show ip arp` on R2 to prove that the ARP never got an answer. Windows told me «arp» is not a command, and IOS said «Invalid input», as if those commands didn't exist (BUG-69).
  - Plugging the jack into B06 instead of B05 gave no «Revisa» line, and the switch LED stayed lit (BUG-70).
  - Using a crossover cable to the switch was silently accepted, with no word on Auto-MDIX (BUG-71).
  - `show interfaces g0/1` claimed 1000 Mb/s towards a FastEthernet switch (BUG-66).
- **Jaula rota:** I got the new VLAN fault (code RIP-1-79136) and the wrong-jack fault (RIP-1-43015) with «Fallas: 1». For each, the PC ping and ipconfig plus the port tooltips were enough. SW5 was accepted as the device. Both scored 100/100, and the «Para la sustentación» texts are clear and correct.
- **Honesty of the model:** the only place that says the VLAN split is an assumption is the collapsed «Qué simula» box. If I go to the cage and the switch has every port in VLAN 1, the app taught me a failure that won't happen there. That contradicts onboarding page 1's «si algo no funciona aquí, tampoco funcionaría allá» (BUG-68). The switch also never shows STP's ~30 s amber wait (BUG-67). I would be surprised in the real lab when my first pings fail.
- **Narrow screens:** at 390 px the «Switches» preset shows SW5 as a thin strip with unreadable labels and 12 px targets (BUG-74).

**Verdict:** the engine side of the switch is solid and teaches broadcast domains well. Before publishing, fix the 3D port placement (BUG-65), and fix or disclose BUG-66–69 for the conceptual-error bonus.

---

## Round 13 — SW5 fixes (2026-11-30, dev server :5199)

**As a student:**
- **Cabling:** the switch finally looks like what I click. I hover a hole, the tooltip names that port, and the plug appears there with its LED. The «Switches» view fills the screen even on a phone.
- **Spanning tree, the new lesson:**
  - With the clock running I never noticed STP: configuring the routers takes longer than 30 sim-seconds.
  - When I paused, re-plugged PC-1 and pinged at once, I got «Host de destino inaccesible». The port tooltip said «STP escuchando (LED ámbar, aún no reenvía)», and the local-test hint and the Referencia's «LED del switch en ámbar» row explained it. One «Paso» later it worked.
  - The only trap: while paused, «espera a que se ponga verde» never comes true (BUG-78).
- **ARP:**
  - `arp -a` on the PC and `show ip arp` on R2 now let me *prove* the VLAN fault: no gateway MAC on PC-2.
  - But after re-plugging a cable, `arp -a` still showed the gateway while ping said the ARP failed. That confused me (BUG-77).
- **Honesty:** every place that shows the VLAN groups now says «supuesto», and «Qué simula» tells me what changes if the real switch is flat. I'd now ask the monitor at the cage, which is the point.
- **Curiosity:** I joined two VLAN groups with a cable, expecting it to bridge them. The app blocked it as a loop instead (BUG-76).
- **Results:** RIPv1 and BGP labs complete, Jaula rota VLAN and wrong-jack faults 100/100, no console errors.

**Verdict:** the switch is now usable and honest. Two small conceptual edge cases (BUG-76, BUG-77) stand between this and "ready".

---

## Round 14 — final switch pass (2026-11-30, dev server :5199)

**As a student:**
- **The ARP story now holds together.** When I unplug my PC, `arp -a` empties. When I plug it back in while the switch port is amber, ping says «Host de destino inaccesible» and the table has no gateway. One «Paso» later both are fine.
- **Timeouts now make sense too.** When I `shutdown`/`no shutdown` the router instead, my PC still remembers the gateway, so it says «Tiempo de espera agotado». I could finally explain the difference between the two messages.
- **The VLAN mistake diagnoses itself:** wrong group → no gateway in `arp -a` → the Guía's «Revisa» names both groups.
- **Joining two groups with a cable** merged them (no amber), and the Red log showed RIP ignoring the other subnet. The Guía didn't warn me about that cable, though (BUG-79, minor).
- **Paused clock:** every «espera a que se ponga verde» now tells me to keep the clock running or press «Paso».
- **Results:** Topology 1 / RIPv1 8/8 at 1366. Jaula rota VLAN, wrong-jack and shutdown faults 100/100 each. No console errors.

**Verdict:** ready to publish.
