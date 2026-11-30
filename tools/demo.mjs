// =====================================================================
// NETLAB · demostración: un "estudiante" automático hace un laboratorio completo
// en un Chrome visible, con subtítulos que explican cada paso.
//
//   npm run demo                 # 6.1 RIPv1
//   npm run demo -- ospf         # 6.2 OSPF       (también: ripng, ospf3, bgp)
//   DEMO_SPEED=2 npm run demo    # más rápido (1 = normal, 0.5 = más lento)
//   CHROME=/ruta/a/chrome npm run demo
//
// Usa clics y teclas reales sobre la app (servidor de Vite propio en el puerto 5190).
// =====================================================================
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import { fileURLToPath } from 'node:url';
import * as NET from '../src/engine/index.js';

const ACT = (process.argv[2] || 'rip').toLowerCase();
const ACTS = { rip: '6.1 RIPv1', ospf: '6.2 OSPF', ripng: '6.3 RIPng', ospf3: '6.4 OSPFv3', bgp: '6.5 BGP' };
if (!ACTS[ACT]) { console.error(`Actividad desconocida «${ACT}». Usa: ${Object.keys(ACTS).join(', ')}`); process.exit(1); }
const SPEED = Math.max(0.2, +(process.env.DEMO_SPEED || 1));
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const X = 3, Y = 12;                                   // Sección 3, Grupo 12 → YX = 123
const TOPO = NET.topoOf(ACT), E = NET.expected(X, Y, TOPO);
const sleep = ms => new Promise(r => setTimeout(r, ms / SPEED));

const camFor = dev => dev === 'PATCH' ? 'patch' : dev === NET.SW ? 'switches' : dev.startsWith('PC') ? 'desk' : 'routers';

let page;
// ---- on-screen narration + a visible mouse pointer
async function overlay() {
  await page.evaluate(() => {
    const css = document.createElement('style');
    css.textContent = `#demoCap{position:fixed;left:50%;top:64px;transform:translateX(-50%);z-index:9999;max-width:min(860px,90vw);padding:12px 18px;border-radius:12px;
      background:rgba(8,14,26,.94);border:1px solid #7cc4ff;color:#e8f1ff;font:600 16px/1.45 "IBM Plex Sans",sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.5);pointer-events:none}
      #demoCap small{display:block;font:500 12px "IBM Plex Mono",monospace;color:#7cc4ff;margin-bottom:4px;letter-spacing:.04em}
      #demoPtr{position:fixed;z-index:10000;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;border:2px solid #ffd54a;background:rgba(255,213,74,.35);pointer-events:none;transition:transform .12s}
      #demoPtr.down{transform:scale(.6);background:#ffd54a}`;
    document.head.append(css);
    const cap = document.createElement('div'); cap.id = 'demoCap'; cap.hidden = true; document.body.append(cap);
    const ptr = document.createElement('div'); ptr.id = 'demoPtr'; document.body.append(ptr);
    addEventListener('mousemove', e => { ptr.style.left = e.clientX + 'px'; ptr.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', () => ptr.classList.add('down'), true); addEventListener('mouseup', () => ptr.classList.remove('down'), true);
  });
}
let stepNo = 0;
async function say(text, ms = 2600, label) {
  if (label !== null) stepNo++;
  await page.evaluate((t, l) => { const c = document.getElementById('demoCap'); c.innerHTML = (l ? `<small>${l}</small>` : '') + t; c.hidden = false; }, text, label === null ? '' : `PASO ${stepNo}${label ? ' · ' + label : ''}`);
  await sleep(ms);
}
async function moveTo(x, y) { await page.mouse.move(x, y, { steps: Math.max(8, Math.round(18 / SPEED)) }); }
async function clickEl(sel) {
  const h = typeof sel === 'string' ? await page.waitForSelector(sel, { visible: true }) : sel;
  await h.evaluate(e => e.scrollIntoView({ block: 'center' })); await sleep(150);
  const b = await h.boundingBox(); await moveTo(b.x + b.width / 2, b.y + b.height / 2); await sleep(120);
  await page.mouse.down(); await page.mouse.up(); await sleep(350);
}
async function typeInto(sel, text) { await clickEl(sel); await page.evaluate(s => { const e = document.querySelector(s); e.value = ''; }, sel); await page.type(sel, text, { delay: 45 / SPEED }); }
let curCam = null;
const sceneCall = (fn, ...args) => page.evaluate(async (fn, args) => { const { Scene } = await import('/src/scene/index.js'); return Scene[fn](...args); }, fn, args);
const engine = (expr) => page.evaluate(async (expr) => { const NET = await import('/src/engine/index.js'); return new Function('NET', 'return ' + expr)(NET); }, expr);
async function cam(k) {
  if (curCam === k) return; curCam = k; await clickEl(`[data-cam="${k}"]`);
  for (let i = 0; i < 15 && await sceneCall('camBusy'); i++) await new Promise(r => setTimeout(r, 100));
  await sceneCall('snapCam');   // wait for the camera to arrive
  await sleep(300);
}
async function clickPort(dev, port) {
  // close-up centred on the port: works with any window size and reads better on screen
  const key = dev + port; if (curCam !== key) { curCam = key; await sceneCall('focusPort', dev, port); for (let i = 0; i < 15 && await sceneCall('camBusy'); i++) await new Promise(r => setTimeout(r, 100)); await sceneCall('snapCam'); await sleep(350); }
  const [x, y] = await sceneCall('portScreen', dev, port);          // real camera, real canvas: no guessing
  const hit = await page.evaluate((x, y) => { const e = document.elementFromPoint(x, y); return e ? (e.tagName === 'CANVAS' ? 'canvas' : (e.id || e.className || e.tagName)) : 'nada'; }, x, y);
  if (process.env.DEMO_DEBUG) console.log('clic', dev, port, Math.round(x), Math.round(y), '→', hit);
  await moveTo(x, y); await sleep(250); await page.mouse.down(); await page.mouse.up(); await sleep(500);
}
async function cable(type, a, b) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await clickEl({ straight: '#cDir', cross: '#cCru', console: '#cCon' }[type]);
    await clickPort(...a); await clickPort(...b);
    const ok = await engine(`(() => { const c = NET.cableAt(${JSON.stringify(a[0])}, ${JSON.stringify(a[1])}); if (!c) return false; const o = NET.otherEnd(c, ${JSON.stringify(a[0])}, ${JSON.stringify(a[1])}); return o.dev === ${JSON.stringify(b[0])} && o.port === ${JSON.stringify(b[1])}; })()`);
    if (ok) return;
    await page.keyboard.press('Escape'); curCam = null;               // missed: cancel and try again
  }
  throw new Error(`no pude conectar ${a.join(' ')} ↔ ${b.join(' ')}`);
}
async function unplug(dev, port) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await clickPort(dev, port);
    const b = await page.$('#unplug'); if (b) { await clickEl(b); return; }
    await page.keyboard.press('Escape'); curCam = null;
  }
  throw new Error(`no pude desconectar ${dev} ${port}`);
}
const term = () => page.evaluate(() => (document.querySelector('#tout')?.textContent || '') + (document.querySelector('#tprompt')?.textContent || ''));
async function typeLine(line, delay = 38) {
  await page.focus('#tin'); await page.type('#tin', line, { delay: delay / SPEED }); await sleep(200); await page.keyboard.press('Enter'); await sleep(450);
}
async function tab(t) { await clickEl(`[data-tab="${t}"]`); }
async function pcTab(pc, sub) { await tab('term'); await clickEl(`[data-pc="${pc}"]`); await clickEl(`[data-pctab="${sub}"]`); }

// ---- the commands a student types on each router
const peersBgp = { R1: [['R2', 'G0/0']], R2: [['R1', 'G0/1'], ['R3', 'G0/0']], R3: [['R2', 'G0/1']] };
const rid = { R1: '1.1.1.1', R2: '2.2.2.2', R3: '3.3.3.3' };
function routerCmds(r) {
  const c = ['enable', 'configure terminal', 'no ip domain-lookup', `hostname ${r}`];
  if (r === 'R1') c.push('no router rip');                       // R1 keeps the previous group's RIPv2: remove it
  if (TOPO === 't2') { c.push('ipv6 unicast-routing'); if (ACT === 'ospf3') c.push('ipv6 router ospf 1', `router-id ${rid[r]}`, 'exit'); }
  for (const ifn of ['G0/0', 'G0/1', 'G0/2', 'Loopback2', 'Loopback3']) {
    const x = E[r][ifn];
    if (!x) { if (r === 'R1' && ifn === 'G0/2') c.push('interface g0/2', 'no ip address', 'shutdown', 'exit'); continue; }
    c.push(`interface ${ifn.replace('Loopback', 'loopback ')}`);
    if (TOPO === 't2') { if (r === 'R1') c.push('no ip address'); c.push(`ipv6 address ${x[0]}/64`, 'no shutdown', ACT === 'ripng' ? 'ipv6 rip infracom enable' : 'ipv6 ospf 1 area 0'); }
    else { c.push(`ip address ${x[0]} ${NET.util.lenToMask(x[1])}`); if (!ifn.startsWith('Loop')) c.push('no shutdown'); }
    c.push('exit');
  }
  const nets = Object.values(E[r]).map(([ip, len]) => [NET.util.netStr(ip, len), len]);
  if (ACT === 'rip') c.push('router rip', 'version 1', ...[...new Set(Object.values(E[r]).map(([ip]) => NET.util.majorOf(ip)))].map(n => `network ${n}`), 'exit');
  if (ACT === 'ospf') c.push('router ospf 1', ...nets.map(([n, l]) => `network ${n} ${NET.util.wildOf(l)} area 0`), 'exit');
  if (ACT === 'bgp') c.push(`router bgp ${E.asn[r]}`, ...peersBgp[r].map(([p, pi]) => `neighbor ${E[p][pi][0]} remote-as ${E.asn[p]}`), ...nets.map(([n, l]) => `network ${n} mask ${NET.util.lenToMask(l)}`), 'exit');
  c.push('end', 'copy running-config startup-config', '');
  return c;
}
const verify = { rip: 'show ip route', ospf: 'show ip ospf neighbor', ripng: 'show ipv6 route', ospf3: 'show ipv6 ospf neighbor', bgp: 'show ip bgp' };
const why = {
  rip: 'RIPv1 anuncia redes con clase: «network» lleva la red sin máscara.',
  ospf: 'OSPF usa wildcard (255.255.255.255 − máscara) y área 0 en todos los routers.',
  ripng: 'Sin «ipv6 unicast-routing» el router no reenvía IPv6. RIPng se habilita en cada interfaz, no con network.',
  ospf3: 'Sin IPv4 el router no puede elegir un router ID solo: se escribe con router-id. OSPFv3 se habilita en cada interfaz.',
  bgp: 'Cada router está en su propio AS. neighbor = IP del vecino y su AS; network = redes propias con su máscara exacta.',
};

async function main() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const server = await createServer({ root, server: { port: +(process.env.DEMO_PORT || 5190), strictPort: true }, logLevel: 'error' });
  await server.listen();
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: process.env.DEMO_HEADLESS ? 'new' : false, defaultViewport: process.env.DEMO_HEADLESS ? { width: +(process.env.DEMO_W || 1500), height: +(process.env.DEMO_H || 860) } : null, args: [...(process.env.DEMO_HEADLESS ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []), '--window-size=1500,920', '--no-first-run', '--no-default-browser-check'] });
  try {
    page = (await browser.pages())[0] || await browser.newPage();
    page.on('dialog', d => d.accept());
    await page.goto(`http://localhost:${process.env.DEMO_PORT || 5190}/`, { waitUntil: 'networkidle0' });
    await page.bringToFront(); await overlay(); await sleep(1200);

    await say(`Hola: soy un estudiante y voy a hacer la actividad <b>${ACTS[ACT]}</b> del Laboratorio 4, como en la jaula real. Primero leo el «¿Cómo se usa?».`, 3200, 'inicio');
    // the walkthrough opens on a first visit; go through it (or open it, if this browser already saw it)
    if (!(await page.$eval('#onb', d => d.open))) { await clickEl('#helpBtn'); await sleep(600); }
    for (let i = 0; i < 6 && await page.$eval('#onb', d => d.open); i++) { const b = await page.$('#onbNext'); await clickEl(b); await sleep(900); }

    await say(`Elijo la topología y la actividad en la pestaña Guía.`, 2000, 'topología');
    await clickEl(`[data-topo="${TOPO}"]`); await sleep(500);
    if (ACT === 'ospf' || ACT === 'ospf3') await clickEl(`[data-act="${ACT}"]`);
    await say(`Escribo mi sección (X = ${X}) y mi grupo (Y = ${Y}) y aplico: de ahí salen todas mis direcciones.`, 2200, 'sección y grupo');
    await typeInto('#inX', String(X)); await typeInto('#inY', String(Y)); await clickEl('#applyXY'); await sleep(600);

    await say('Lleno la tabla de direccionamiento con las fórmulas de la hoja de ruta y la compruebo.', 2400, 'tabla');
    const answers = await page.evaluate(async () => (await import('/src/ui/guide.js')).planRows().map(r => r[4]));
    for (let i = 0; i < answers.length; i++) { const sel = `#plan${i}`; await page.$eval(sel, e => e.scrollIntoView({ block: 'center' })); await page.focus(sel); await page.type(sel, answers[i], { delay: 22 / SPEED }); }
    await clickEl('#checkPlan'); await sleep(1200);

    await say(`Ahora cableo la jaula: cruzado entre routers, y cada LAN pasa por el switch ${NET.SW} con cables directos (router → switch → toma del PC en el patch panel). El router y el PC de una LAN van en el mismo grupo de puertos (VLAN) del switch.`, 4200, 'cableado');
    for (const [a, ap, b, bp] of E.cabling) {
      const kind = a === NET.SW || b === NET.SW ? 'straight' : 'cross';
      const vl = a === NET.SW ? ` (VLAN ${NET.vlanOf(ap)})` : b === NET.SW ? ` (VLAN ${NET.vlanOf(bp)})` : '';
      await say(`Cable <b>${kind === 'cross' ? 'cruzado' : 'directo'}</b>: <b>${a} ${ap}</b> ↔ <b>${b === 'PATCH' ? 'toma ' + bp : b + ' ' + bp}</b>${vl}`, 1200, null);
      await cable(kind, [a, ap], [b, bp]);
    }

    const pc = 'PC1', com = await page.evaluate(async () => (await import('/src/engine/index.js')).W.hosts.PC1.com);
    for (const r of ['R1', 'R2', 'R3']) {
      await say(`Para configurar <b>${r}</b> conecto el cable de consola: puerto serial de PC-1 → CONSOLE (celeste) de ${r}.`, 2600, `consola ${r}`);
      if (r !== 'R1') await unplug('PC1', 'COM');
      await cable('console', ['PC1', 'COM'], [r, 'CON']);
      await say(`Abro PuTTY en ${com} (lo dice el Administrador de dispositivos), 9600 baudios, y pulso Enter para despertar la consola.`, 2600, null);
      await pcTab(pc, 'putty');
      if (await page.$('#pClose')) await clickEl('#pClose');
      await typeInto('#pCom', com); await clickEl('#pOpen'); await typeLine('');
      if (await engine(`NET.consoleRouterOf('PC1')`) !== r) throw new Error(`el cable de consola no llegó a ${r}`);
      if (/\[yes\/no\]/.test(await term())) { await say('Router nuevo: pregunta por el asistente de configuración. Respondo «no».', 2200, null); await typeLine('no'); await typeLine(''); }
      if (r === 'R1') { await say('Ojo: R1 tiene la configuración que guardó el grupo anterior (RIPv2). La reviso y la limpio.', 2800, null); await typeLine('enable'); await typeLine('show running-config | section router'); await sleep(1500); }
      await say(`Configuro ${r}: nombre, interfaces${ACT === 'rip' || ACT === 'ospf' || ACT === 'bgp' ? ' con su IPv4' : ' con su IPv6'} y el protocolo. ${why[ACT]}`, 3400, null);
      for (const l of routerCmds(r)) await typeLine(l, 30);
    }

    await say('Configuro las direcciones de los PCs en «Configuración IP».', 2200, 'PCs');
    for (const h of E.pcs) {
      await pcTab(h, 'ip');
      await typeInto('#hIp', TOPO === 't2' ? E[h].ip.toLowerCase() : E[h].ip);
      await typeInto('#hMask', TOPO === 't2' ? '64' : '255.255.255.0');
      await typeInto('#hGw', TOPO === 't2' ? E[h].gw.toLowerCase() : E[h].gw);
      await clickEl('#hSave'); await sleep(500);
    }

    await say('Dejo correr el reloj de la simulación con «Paso» para que el protocolo converja.', 2400, 'convergencia');
    for (let i = 0; i < 12; i++) { const busy = await page.evaluate(async () => (await import('/src/engine/index.js')).busy()); if (!busy && i > 1) break; await clickEl('#stepBtn'); await sleep(500); }
    await pcTab(pc, 'putty'); await typeLine(''); await typeLine(verify[ACT]); await sleep(1800);
    await say(`Verifico con <span style="font-family:monospace">${verify[ACT]}</span>: ${ACT === 'bgp' ? 'en R3 (AS 300) aparecen las redes de los otros AS con su AS_PATH.' : 'aparecen todas las redes de la topología.'}`, 3400, 'verificación');

    await say('Pruebas: cada PC hace ping a su puerta de enlace, y después de extremo a extremo.', 2400, 'pruebas');
    for (const h of E.pcs) { await pcTab(h, 'cmd'); await typeLine(`ping ${TOPO === 't2' ? E[h].gw.toLowerCase() : E[h].gw}`, 25); await sleep(800); }
    const pairs = TOPO === 't3' ? [['PC0', 'PC2'], ['PC0', 'PC1'], ['PC1', 'PC2']] : [['PC1', 'PC2']];
    for (const [a, b] of pairs) { await pcTab(a, 'cmd'); const ip = TOPO === 't2' ? E[b].ip.toLowerCase() : E[b].ip; await typeLine(`ping ${ip}`, 25); await sleep(900); await typeLine(`tracert ${ip}`, 25); await sleep(1200); }
    await say('¡Funciona! En «Red y protocolo» veo cómo cada router aprendió la red y el camino del último ping.', 3000, 'resultado');
    await tab('red'); await sleep(3500);
    await tab('guia'); await page.$eval('#tasks', e => e.scrollIntoView({ block: 'center' })); await sleep(800);
    const count = await page.$eval('#taskCount', e => e.textContent);
    await say(`Laboratorio completo: ${count} pasos. Ahora te toca a ti, o prueba el reto «Jaula rota». (Cierra la ventana para terminar.)`, 6000, 'fin');
    console.log(`Demostración ${ACTS[ACT]} terminada: ${count} pasos.`);
    if (process.env.DEMO_HEADLESS) await browser.close(); else await new Promise(r => browser.on('disconnected', r));
  } catch (err) {
    console.error('La demostración se detuvo:', err.message);
    try { await say(`<span style="color:#ff8a8a">La demostración se detuvo: ${err.message}</span>`, 1, 'error'); } catch { /* page gone */ }
    if (process.env.DEMO_HEADLESS) await browser.close(); else await new Promise(r => browser.on('disconnected', r));
  } finally {
    await server.close();
  }
}
main();
