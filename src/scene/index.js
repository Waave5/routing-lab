import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as NET from '../engine/index.js';
import { afterAction, renderHint, setTab, toast } from '../ui/app.js';
import { isRouterId } from '../ui/network.js';
import { UI, boot } from '../ui/state.js';
import { E } from '../ui/tasks.js';
import { $, PCN, U } from '../ui/util.js';

// =====================================================================
// 3D scene — reads NET state, never decides anything itself
// =====================================================================
export let Scene;
export function initScene() {
  Scene = (() => {
  const host = $('#three');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputEncoding = THREE.sRGBEncoding;
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#0b111b'); scene.fog = new THREE.Fog('#0b111b', 12, 24);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 60);
  camera.position.set(0.75, 2.4, 10.0);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0.75, 1.15, 0.5); controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.53; controls.minDistance = 0.5; controls.maxDistance = 13;
  scene.add(new THREE.HemisphereLight('#cfe3ff', '#1a1410', 0.75));
  const key = new THREE.DirectionalLight('#ffffff', 0.85); key.position.set(2, 5, 4); scene.add(key);
  const fill = new THREE.PointLight('#5fb7ff', 0.35, 8); fill.position.set(-2, 2.6, 2); scene.add(fill);

  // floor (wood planks like the lab)
  const fc = document.createElement('canvas'); fc.width = 512; fc.height = 512; const fx = fc.getContext('2d');
  fx.fillStyle = '#3a3128'; fx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16; i++) { fx.fillStyle = i % 2 ? '#40362c' : '#362e25'; fx.fillRect(0, i * 32, 512, 31); fx.fillStyle = '#2a231c'; fx.fillRect(((i * 173) % 512), i * 32, 2, 32); }
  const ft = new THREE.CanvasTexture(fc); ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(5, 5); ft.encoding = THREE.sRGBEncoding;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshStandardMaterial({ map: ft, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);

  const ports = [];      // {mesh, dev, port, led}
  const portByKey = {};
  const pickables = [];
  const RACK_Z = 0.36;   // front plane of the devices

  function tex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; }
  function box(w, h, d, color, faceTex) {
    const side = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.3 });
    const mats = [side, side, side, side, faceTex ? new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.55, metalness: 0.2 }) : side, side];
    return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats);
  }
  function tape(ctx, x, y, text, size) {
    ctx.save(); ctx.font = `bold ${size}px "Comic Sans MS", "Marker Felt", sans-serif`; const w = ctx.measureText(text).width + size * 0.9;
    ctx.fillStyle = '#e9e3d0'; ctx.fillRect(x, y, w, size * 1.45); ctx.fillStyle = '#1b1b1b'; ctx.textBaseline = 'middle'; ctx.fillText(text, x + size * 0.45, y + size * 0.75); ctx.restore();
  }
  function rack(x, title) {
    const g = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color: '#16181d', roughness: 0.7, metalness: 0.4 });
    for (const dx of [-0.5, 0.5]) for (const dz of [-0.32, 0.32]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.3, 0.05), m); p.position.set(x + dx, 1.15, dz); g.add(p); }
    for (const y of [0.04, 2.27]) for (const dz of [-0.32, 0.32]) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.05, 0.05), m); b.position.set(x, y, dz); g.add(b); }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.12), new THREE.MeshBasicMaterial({ map: tex(512, 68, (c, w, h) => { c.fillStyle = '#0b111b'; c.fillRect(0, 0, w, h); c.fillStyle = '#8fb3d9'; c.font = '600 30px "IBM Plex Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(title, w / 2, h / 2); }), transparent: true }));
    sign.position.set(x, 2.42, 0.34); g.add(sign);
    scene.add(g);
  }
  function addPort(parent, dev, port, lx, ly, kind, size) {
    const w = size ? size[0] : kind === 'db9' ? 0.075 : 0.052, h = size ? size[1] : kind === 'db9' ? 0.032 : 0.042;
    const frame = kind === 'con' ? '#7cc7f2' : kind === 'db9' ? '#c9a94d' : '#2a2d33';
    const mat = new THREE.MeshStandardMaterial({ color: frame, roughness: 0.5, metalness: 0.4, emissive: '#000000' });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.016), mat);
    mesh.position.set(lx, ly, 0.0); parent.add(mesh);
    const hole = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, h * 0.62, 0.004), new THREE.MeshBasicMaterial({ color: '#050505' }));
    hole.position.set(0, -0.002, 0.009); mesh.add(hole);
    let led = null;
    if (kind === 'rj45' && (isRouterId(dev) || NET.W.hosts[dev] || dev === NET.SW)) { led = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, 0.006), new THREE.MeshStandardMaterial({ color: '#1d2a22', emissive: '#000000' })); led.position.set(lx + w * 0.32, ly + h * 0.75, 0.004); parent.add(led); }
    const entry = { mesh, dev, port, led, kind, baseEm: '#000000' };
    mesh.userData.port = entry; ports.push(entry); portByKey[dev + '|' + port] = entry; pickables.push(mesh);
    return entry;
  }

  // Layout: 5 racks side by side, as in the cage —
  // [switches] [routers] [patch panel A–D] [patch panel E–H] [station PCs], fed by blue bundles from an overhead tray.
  // Decorative cables always end in something: a port, the back of a panel, a PC or the floor duct.
  const RX = { sw: -2.6, net: -1.3, pa: 0, pb: 1.3, pcs: 2.6 };
  rack(RX.sw, 'SWITCHES'); rack(RX.net, 'ROUTERS'); rack(RX.pa, 'PATCH PANEL A–D'); rack(RX.pb, 'PATCH PANEL E–H'); rack(RX.pcs, 'EQUIPOS DE LOS PUESTOS');
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const wireMats = {};
  function wire(pts, color, r) {
    const m = wireMats[color] || (wireMats[color] = new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.max(16, pts.length * 10), r || 0.007, 6), m); scene.add(mesh); return mesh;
  }
  function boot(p, color) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.022, 0.03), new THREE.MeshStandardMaterial({ color, roughness: 0.5 })); b.position.copy(p); b.position.z += 0.012; scene.add(b); }
  // a front patch cord between two front-panel points, sagging a little and ending in RJ-45 boots
  function cord(a, b, color, sag) {
    const mid = a.clone().add(b).multiplyScalar(0.5); mid.y -= sag ?? 0.08; mid.z += 0.1;
    wire([a.clone(), a.clone().add(V(0, -0.02, 0.06)), mid, b.clone().add(V(0, -0.02, 0.06)), b.clone()], color, 0.006); boot(a, color); boot(b, color);
  }

  // ---- column 1: switches. SW5 (a Catalyst 2960) is the one the lab lends to the group: its 24
  // FastEthernet ports are real and come split into three VLAN groups of 8. The others are other courses'.
  const swLabels = [['SW2', 'Catalyst 3560 PoE-24', 24], ['SW8', 'Catalyst 3560-X', 48], ['SW10', 'Catalyst 3750-X', 48], ['SWITCH 11', 'Catalyst 3850 24 PoE+', 24], ['SW12', 'Catalyst 3850 24 PoE+', 24], ['SW13', 'Extreme X440', 24], ['SW14', 'Extreme X440', 24], ['SW5', 'Catalyst 2960', 24], ['SW6', 'Catalyst 2960', 24]];
  const swY = i => 2.05 - i * 0.135;
  // front-panel position of port k (0-based, top row first) of switch i, matching the texture drawing
  const swPort = (i, n, k) => { const cols = n / 2, col = k % cols, row = Math.floor(k / cols); const px = 260 + col * (620 / cols) + (620 / cols - 6) / 2, py = 22 + row * 44 + 17; return V(RX.sw + (px / 1024 - 0.5) * 0.95, swY(i) + (0.5 - py / 120) * 0.105, RACK_Z + 0.004); };
  const VCOL = { 10: '#4c8dff', 20: '#f5b942', 30: '#3fcf8e' };
  const swNum = k => { const col = k % 12, row = Math.floor(k / 12); return col * 2 + row + 1; };   // 2960 front: odd ports on top, even below
  swLabels.forEach(([lab, model, n], i) => {
    const mine = lab === NET.SW;
    const t = tex(1024, 120, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, i % 3 === 2 ? '#5b4a8a' : i % 2 ? '#2e5d6e' : '#b9bec6'); g.addColorStop(1, i % 3 === 2 ? '#4a3c74' : i % 2 ? '#244b5a' : '#9aa0a8'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.fillStyle = '#111'; const cols = n / 2; for (let k = 0; k < cols; k++) for (let r = 0; r < 2; r++) c.fillRect(260 + k * (620 / cols), 22 + r * 44, 620 / cols - 6, 34);
      c.fillStyle = i % 2 && i % 3 !== 2 ? '#d7e6ee' : '#222'; c.font = '600 18px "IBM Plex Sans", sans-serif';
      if (!mine) c.fillText(model, 760, 112);
      else {
        // colour band and label over each VLAN group (4 columns = 8 ports)
        c.fillText(model, 30, 104);
        [10, 20, 30].forEach((v, g) => { const x0 = 260 + g * 4 * (620 / 12), x1 = x0 + 4 * (620 / 12) - 6; c.fillStyle = VCOL[v]; c.fillRect(x0, 1, x1 - x0, 19); c.fillRect(x0, 103, x1 - x0, 8); c.fillStyle = '#111'; c.font = '700 16px "IBM Plex Mono", monospace'; c.fillText(`VLAN ${v} · ${g * 8 + 1}–${g * 8 + 8}`, x0 + 6, 16); });
      }
      tape(c, 30, 30, lab, 30);
    });
    const b = box(0.95, 0.105, 0.55, '#2b2f36', t); b.position.set(RX.sw, swY(i), RACK_Z - 0.275); scene.add(b);
    b.userData.info = mine ? `<b>${lab}</b> · ${model} · el switch de tu grupo<br>Grupos (supuesto de la simulación): VLAN 10: Fa0/1–8 · VLAN 20: Fa0/9–16 · VLAN 30: Fa0/17–24` : `<b>${lab}</b> · ${model}<br>Switch de otros cursos: no lo uses.`; pickables.push(b);
    if (mine) {
      // on the faceplate itself (like the router ports), over the holes drawn on the texture
      const face = new THREE.Group(); face.position.set(0, 0, RACK_Z + 0.006); scene.add(face);
      for (let k = 0; k < n; k++) { const v = swPort(i, n, k); addPort(face, NET.SW, 'Fa0/' + swNum(k), v.x, v.y, 'rj45', [0.042, 0.029]); }
    }
  });
  // uplinks between switches (other courses' practice), port to port
  cord(swPort(0, 24, 22), swPort(1, 48, 46), '#e8c23a', 0.05);
  cord(swPort(1, 48, 47), swPort(2, 48, 47), '#e8c23a', 0.05);
  cord(swPort(3, 24, 23), swPort(4, 24, 23), '#d9dde3', 0.05);
  cord(swPort(5, 24, 0), swPort(6, 24, 0), '#d94f4f', 0.06);

  // ---- column 2: routers (2U, silver)
  const RU = 0.2;
  const routerLayout = { CON: -0.3, 'G0/0': 0.06, 'G0/1': 0.15, 'G0/2': 0.24 };
  const routerY = { R1: 1.68, R2: 1.46, R3: 1.24 };
  function routerFace(name, other) {
    return tex(1024, 228, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#d5d8dd'); g.addColorStop(1, '#b4b8bf'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.fillStyle = '#9ea3ab'; for (let k = 0; k < 18; k++) c.fillRect(560 - k * 26, 150, 14, 50);
      c.fillStyle = '#1d4f91'; c.font = 'bold 30px "IBM Plex Sans", sans-serif'; c.fillText('cisco', 40, 200);
      c.fillStyle = '#333'; c.font = '600 20px "IBM Plex Sans", sans-serif'; c.fillText('CISCO2911', 830, 200);
      c.font = '600 19px "IBM Plex Mono", monospace'; c.fillStyle = '#222'; c.textAlign = 'center';
      const px = u => (u + 0.45) / 0.9 * w;
      c.fillText('CONSOLE', px(-0.3), 52); c.fillText('G0/0', px(0.06), 52); c.fillText('G0/1', px(0.15), 52); c.fillText('G0/2', px(0.24), 52);
      c.fillText('SYS', px(-0.4), 52);
      if (other) { c.fillStyle = '#2a2d33'; for (const u of [0.06, 0.15, 0.24]) c.fillRect(px(u) - 27, 128 - 36, 54, 44); c.fillStyle = '#7cc7f2'; c.fillRect(px(-0.3) - 27, 92, 54, 44); }
      c.textAlign = 'left'; tape(c, 300, 8, name, other ? 26 : 40);
    });
  }
  for (const r of NET.ROUTERS) {
    const b = box(0.9, RU - 0.01, 0.5, '#9fa4ab', routerFace(r)); b.position.set(RX.net, routerY[r], RACK_Z - 0.25); scene.add(b);
    b.userData.info = `<b>${r}</b> · router asignado a tu grupo`; pickables.push(b);
    const face = new THREE.Group(); face.position.set(RX.net, routerY[r], RACK_Z + 0.006); scene.add(face);
    const sys = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.01, 0.006), new THREE.MeshStandardMaterial({ color: '#1c3', emissive: '#22dd55', emissiveIntensity: 0.9 })); sys.position.set(-0.4, -0.02, 0); face.add(sys);
    addPort(face, r, 'CON', routerLayout.CON, -0.02, 'con');
    for (const p of NET.PHYS) addPort(face, r, p, routerLayout[p], -0.02, 'rj45');
  }
  // routers that belong to other groups (decorative); their ports are painted on the face texture
  const otherY = [2.12, 1.90, 1.02, 0.80, 0.58];
  otherY.forEach(y => { const b = box(0.9, RU - 0.01, 0.5, '#9fa4ab', routerFace('OTRO GRUPO', true)); b.position.set(RX.net, y, RACK_Z - 0.25); scene.add(b); b.userData.info = 'Router de otro grupo: no lo toques. Cuidar la jaula hace parte de la nota.'; pickables.push(b); });
  const rPort = (y, p) => V(RX.net + routerLayout[p], y - 0.02 + 0.0, RACK_Z + 0.004);
  // another group's work in progress: a router-to-router link and one router going to a switch
  cord(rPort(2.12, 'G0/0'), rPort(1.90, 'G0/0'), '#2f6fe0', 0.06);
  cord(rPort(0.80, 'G0/1'), rPort(0.58, 'G0/1'), '#2f6fe0', 0.06);
  { const a = rPort(1.02, 'G0/2'), b = swPort(8, 24, 0); const m1 = V((a.x + b.x) / 2, Math.min(a.y, b.y) - 0.25, RACK_Z + 0.3);
    wire([a, a.clone().add(V(0, -0.02, 0.06)), m1, b.clone().add(V(0, -0.02, 0.06)), b], '#2f6fe0', 0.006); boot(a, '#2f6fe0'); boot(b, '#2f6fe0'); }

  function powerStrip(x, y) {
    const t = tex(1024, 80, (c, w, h) => { c.fillStyle = '#17191d'; c.fillRect(0, 0, w, h); for (let k = 0; k < 8; k++) { c.fillStyle = '#e2601f'; c.fillRect(140 + k * 100, 18, 62, 44); c.fillStyle = '#5a2008'; c.fillRect(160 + k * 100, 30, 6, 18); c.fillRect(176 + k * 100, 30, 6, 18); } c.fillStyle = '#c33'; c.fillRect(40, 26, 50, 28); });
    const b = box(0.9, 0.07, 0.2, '#17191d', t); b.position.set(x, y, RACK_Z - 0.1); scene.add(b); b.userData.info = 'Regleta de energía'; pickables.push(b);
  }
  powerStrip(RX.sw, 0.55); powerStrip(RX.net, 0.33);

  // ---- columns 3 and 4: white patch panels between black horizontal cable managers
  function manager(x, y) { const b = box(0.92, 0.075, 0.14, '#121316', null); b.position.set(x, y, RACK_Z - 0.06); scene.add(b); for (let k = 0; k < 6; k++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.06, 0.05), new THREE.MeshStandardMaterial({ color: '#0c0d0f' })); f.position.set(x - 0.4 + k * 0.16, y, RACK_Z + 0.03); scene.add(f); } }
  const rowY = ri => 1.98 - (ri % 4) * 0.25;
  NET.ROWS.split('').forEach((row, ri) => {
    const x = ri < 4 ? RX.pa : RX.pb, y = rowY(ri);
    const t = tex(1024, 120, (c, w, h) => {
      c.fillStyle = '#e9eaec'; c.fillRect(0, 0, w, h); c.fillStyle = '#1a1a1a'; c.font = 'bold 54px "IBM Plex Sans", sans-serif'; c.fillText(row, 26, 84);
      c.font = '600 17px "IBM Plex Mono", monospace'; c.textAlign = 'center';
      for (let k = 0; k < NET.COLS; k++) { const u = -0.33 + k * 0.064; c.fillText(row + String(k + 1).padStart(2, '0'), (u + 0.475) / 0.95 * w, 30); }
    });
    const b = box(0.95, 0.105, 0.12, '#d8d9dc', t); b.position.set(x, y, RACK_Z - 0.06); scene.add(b);
    const face = new THREE.Group(); face.position.set(x, y, RACK_Z + 0.006); scene.add(face);
    for (let k = 0; k < NET.COLS; k++) addPort(face, 'PATCH', row + String(k + 1).padStart(2, '0'), -0.33 + k * 0.064, -0.018, 'rj45');
    manager(x, y - 0.125);
  });
  powerStrip(RX.pa, 0.86); powerStrip(RX.pb, 0.86);
  // lab console on a shelf in column 3 (decorative)
  { const shelf = box(0.9, 0.02, 0.5, '#1a1c20', null); shelf.position.set(RX.pa, 0.55, 0.12); scene.add(shelf);
    const mon = box(0.46, 0.3, 0.03, '#0d0e10', tex(256, 160, (c, w, h) => { c.fillStyle = '#08090b'; c.fillRect(0, 0, w, h); })); mon.position.set(RX.pa + 0.05, 0.75, 0.25); mon.rotation.y = -0.12; scene.add(mon); mon.userData.info = 'Monitor del rack (no lo usa tu grupo)'; pickables.push(mon);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.1), new THREE.MeshStandardMaterial({ color: '#111' })); foot.position.set(RX.pa + 0.05, 0.63, 0.22); scene.add(foot);
    // its power cord goes to the strip above it
    wire([V(RX.pa + 0.05, 0.75, 0.22), V(RX.pa + 0.2, 0.72, 0.05), V(RX.pa + 0.3, 0.82, RACK_Z - 0.05), V(RX.pa + 0.3, 0.86, RACK_Z - 0.0)], '#111', 0.005); }

  // ---- column 5: small-form-factor PCs of the stations, on shelves
  const pcSpots = [];
  for (let rI = 0; rI < 3; rI++) {
    const sh = box(0.92, 0.02, 0.5, '#1a1c20', null); sh.position.set(RX.pcs, 0.15 + rI * 0.62, RACK_Z - 0.22); scene.add(sh);
    for (let k = 0; k < 4; k++) {
      const b = box(0.2, 0.32, 0.4, '#15171a', tex(128, 200, (c, w, h) => { c.fillStyle = '#1b1d21'; c.fillRect(0, 0, w, h); c.fillStyle = '#2b2e33'; for (let j = 0; j < 9; j++) c.fillRect(20, 20 + j * 12, 88, 6); c.fillStyle = '#9ad'; c.fillRect(56, 170, 16, 8); }));
      const x = RX.pcs - 0.33 + k * 0.22, y = 0.32 + rI * 0.62;
      b.position.set(x, y, RACK_Z - 0.2); scene.add(b); pcSpots.push(V(x, y + 0.06, RACK_Z - 0.395));
      b.userData.info = `PC de un puesto (${'ACDEGH'[(rI * 4 + k) % 6]}…). Cada toma del patch panel llega a uno de estos.`; pickables.push(b);
    }
  }

  // ---- overhead tray (hung from the beam) and the blue horizontal cabling
  { const tray = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.06, 0.5, 52, 1, 6), new THREE.MeshStandardMaterial({ color: '#4a5260', metalness: 0.6, roughness: 0.4, wireframe: true })); tray.position.set(0, 2.62, -0.05); scene.add(tray);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.3, 0.6), new THREE.MeshStandardMaterial({ color: '#8b8d8f', roughness: 0.95 })); beam.position.set(0, 2.98, 0.2); scene.add(beam);
    const rodM = new THREE.MeshStandardMaterial({ color: '#777', metalness: 0.7 });
    for (const x of [-3.2, -1.6, 0, 1.6, 3.2]) for (const z of [-0.28, 0.18]) { const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), rodM); rod.position.set(x, 2.78, z); scene.add(rod); }
    // bundles: tray → down the left rail of each patch rack → the back (punch-down side) of every panel row
    const blue = '#3a7bd5';
    NET.ROWS.split('').forEach((row, ri) => {
      const x = ri < 4 ? RX.pa : RX.pb, y = rowY(ri), rail = x - 0.54;
      for (let j = 0; j < 4; j++) {
        const o = j * 0.018 + (ri % 4) * 0.004, zb = -0.16 + o;
        wire([V(rail + 0.35 + o, 2.62, zb), V(rail + 0.06 + o, 2.56, zb), V(rail + o, 2.3, zb), V(rail + o, y + 0.08, zb), V(rail + 0.12, y, RACK_Z - 0.2 + o), V(x - 0.3 + j * 0.18, y, RACK_Z - 0.115)], blue, 0.006);
      }
    });
    // and from the tray down the right rail of column 5 to the back of each station PC
    pcSpots.forEach((p, i) => { const rail = RX.pcs + 0.54, o = (i % 4) * 0.016, zb = -0.15 + o;
      wire([V(rail - 0.35 - o, 2.62, zb), V(rail - 0.05 - o, 2.55, zb), V(rail - o, 2.3, zb), V(rail - o, p.y + 0.05, zb), V(p.x + 0.05, p.y, p.z - 0.06), p], blue, 0.006); });
    // power feed of each rack's strip goes down to the floor outlet behind the rack
    for (const [x, y] of [[RX.sw, 0.55], [RX.net, 0.33], [RX.pa, 0.86], [RX.pb, 0.86]]) {
      wire([V(x + 0.42, y, RACK_Z - 0.2), V(x + 0.46, y - 0.05, RACK_Z - 0.3), V(x + 0.46, 0.05, -0.3), V(x + 0.3, 0.02, -0.35)], '#111', 0.006);
      const outlet = box(0.1, 0.05, 0.06, '#2a2c30', null); outlet.position.set(x + 0.3, 0.025, -0.37); scene.add(outlet);
    }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.2), new THREE.MeshBasicMaterial({ map: tex(128, 160, (c, w, h) => { c.fillStyle = '#f2c230'; c.fillRect(0, 0, w, h); c.strokeStyle = '#111'; c.lineWidth = 6; c.beginPath(); c.moveTo(64, 18); c.lineTo(116, 112); c.lineTo(12, 112); c.closePath(); c.stroke(); c.fillStyle = '#111'; c.font = 'bold 52px sans-serif'; c.textAlign = 'center'; c.fillText('⚡', 64, 100); c.font = 'bold 12px sans-serif'; c.fillText('RIESGO ELÉCTRICO', 64, 140); }) }));
    sign.position.set(0.65, 2.98, 0.51); scene.add(sign);
    // glass front of the cage with steel posts between the racks
    const steel = new THREE.MeshStandardMaterial({ color: '#c9ced4', metalness: 0.9, roughness: 0.25 });
    for (const px of [-3.35, -0.65, 1.95, 3.35]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.83, 12), steel); p.position.set(px, 1.415, 0.95); scene.add(p); }
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 2.83), new THREE.MeshStandardMaterial({ color: '#9fd3ff', transparent: true, opacity: 0.05, depthWrite: false, metalness: 0.2, roughness: 0.05 }));
    glass.position.set(0, 1.415, 0.94); scene.add(glass); }

  // ---- desk with the three lab PCs (PC-0 is only wired into Topología 3)
  const desk = new THREE.Group(); desk.position.set(4.35, 0, 1.9); desk.rotation.y = -0.45; scene.add(desk);
  const wood = new THREE.MeshStandardMaterial({ color: '#d9d4c8', roughness: 0.8 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.04, 0.7), wood); top.position.y = 0.74; desk.add(top);
  for (const dx of [-1.1, 1.1]) for (const dz of [-0.3, 0.3]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.74, 0.04), new THREE.MeshStandardMaterial({ color: '#555' })); l.position.set(dx, 0.37, dz); desk.add(l); }
  const pcPos = { PC0: -0.85, PC1: -0.05, PC2: 0.75 }, ductEnds = [];
  for (const h of ['PC0', 'PC1', 'PC2']) {
    const hst = NET.W.hosts[h];
    const mon = box(0.46, 0.29, 0.03, '#111', tex(512, 316, (c, w, hh) => { c.fillStyle = '#0d2238'; c.fillRect(0, 0, w, hh); c.fillStyle = '#e8f1ff'; c.font = 'bold 54px "Space Grotesk", sans-serif'; c.textAlign = 'center'; c.fillText(PCN(h), w / 2, 140); c.font = '26px "IBM Plex Sans", sans-serif'; c.fillStyle = '#9fc3e8'; c.fillText(`Puesto ${hst.station} · toma ${hst.jack}`, w / 2, 196); c.fillText(h === 'PC0' ? 'Solo en la Topología 3 (BGP)' : 'Clic para abrir su terminal', w / 2, 240); }));
    mon.position.set(pcPos[h], 1.03, -0.1); desk.add(mon); mon.userData.pc = h; pickables.push(mon);
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.05), new THREE.MeshStandardMaterial({ color: '#222' })); stand.position.set(pcPos[h], 0.82, -0.1); desk.add(stand);
    const tower = box(0.2, 0.42, 0.45, '#1b1d22', tex(256, 540, (c, w, hh) => { c.fillStyle = '#202329'; c.fillRect(0, 0, w, hh); c.fillStyle = '#9aa'; c.font = '600 22px "IBM Plex Mono", monospace'; c.textAlign = 'center'; c.fillText('COM', w / 2, 360); c.fillText('RED', w / 2, 470); c.fillStyle = '#4cc3ff'; c.fillRect(w / 2 - 6, 60, 12, 12); }));
    tower.position.set(pcPos[h] + 0.36, 0.97, 0); desk.add(tower); tower.userData.pc = h; pickables.push(tower);
    const face = new THREE.Group(); face.position.set(pcPos[h] + 0.36, 0.97, 0.232); desk.add(face);
    addPort(face, h, 'COM', 0, -0.07, 'db9');
    const nic = addPort(face, h, 'NIC', 0, -0.155, 'rj45'); nic.fixed = true;
    // pre-installed cabling from the NIC to the floor duct (goes to the patch panel jack)
    const wp = new THREE.Vector3(); nic.mesh.getWorldPosition(wp);
    const curve = new THREE.CatmullRomCurve3([wp.clone().add(new THREE.Vector3(0, 0, 0.02)), wp.clone().add(new THREE.Vector3(0, -0.2, 0.15)), new THREE.Vector3(wp.x, 0.02, wp.z + 0.2), new THREE.Vector3(wp.x - 0.6, 0.01, wp.z - 0.4)]);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.008, 6), new THREE.MeshStandardMaterial({ color: '#8a8f98' })); scene.add(tube);
    ductEnds.push(new THREE.Vector3(wp.x - 0.6, 0.015, wp.z - 0.4));
  }
  // floor raceway: both NIC cables enter a floor box and travel inside a duct to the cage (where they reach their jacks)
  { const ductM = new THREE.MeshStandardMaterial({ color: '#6b6f76', roughness: 0.8 });
    for (const p of ductEnds) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.12), ductM); b.position.copy(p); b.position.y = 0.025; scene.add(b); b.userData.info = 'Canaleta de piso: el cable del PC llega por aquí a su toma del patch panel'; pickables.push(b); }
    const pts = [...ductEnds, new THREE.Vector3(3.05, 0.015, 0.75), new THREE.Vector3(1.3, 0.015, 0.75)];
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], len = a.distanceTo(b); const d = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, len), ductM); d.position.copy(a).add(b).multiplyScalar(0.5); d.lookAt(b.x, d.position.y, b.z); scene.add(d); }
    // the duct ends under the patch racks, where the cables come up to the back of the panels
    const run = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.45), ductM); run.position.set(0.65, 0.015, 0.55); scene.add(run);
    const run2 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 0.07), ductM); run2.position.set(0.98, 0.015, 0.75); scene.add(run2); }

  // ---- cables
  const cableGroup = new THREE.Group(); scene.add(cableGroup);
  const curves = {};
  function portWorld(dev, port) { const e = portByKey[dev + '|' + port]; const v = new THREE.Vector3(); e.mesh.getWorldPosition(v); return v; }
  function rebuildCables() {
    while (cableGroup.children.length) { const m = cableGroup.children.pop(); m.geometry.dispose(); }
    for (const k of Object.keys(curves)) delete curves[k];
    for (const c of NET.W.cables) {
      const a = portWorld(c.a.dev, c.a.port), b = portWorld(c.b.dev, c.b.port);
      const d = a.distanceTo(b);
      const mid = a.clone().add(b).multiplyScalar(0.5); mid.y -= 0.12 + d * 0.12; mid.z += 0.22 + d * 0.06;
      const curve = new THREE.CatmullRomCurve3([a.clone().add(new THREE.Vector3(0, 0, 0.01)), a.clone().add(new THREE.Vector3(0, -0.03, 0.12)), mid, b.clone().add(new THREE.Vector3(0, -0.03, 0.12)), b.clone().add(new THREE.Vector3(0, 0, 0.01))]);
      curves[c.id] = curve;
      const sel = UI.selCable === c.id;
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, sel ? 0.011 : 0.008, 8), new THREE.MeshStandardMaterial({ color: c.type !== 'utp' ? '#8fd3ff' : c.kind === 'cross' ? '#f08c2e' : '#2f6fe0', emissive: sel ? '#335' : '#000', roughness: 0.5 }));
      mesh.userData.cable = c.id; cableGroup.add(mesh);
    }
    refreshLeds();
  }
  function refreshLeds() {
    for (const p of ports) {
      if (p.led) {
        const st = isRouterId(p.dev) || p.dev === NET.SW ? NET.linkLed(p.dev, p.port) : NET.hostLinkUp(p.dev) ? 'green' : 'off';
        p.led.material.emissive.set(st === 'green' ? '#22e07a' : st === 'amber' ? '#f0a020' : '#000000'); p.led.material.color.set(st === 'green' ? '#3f6' : st === 'amber' ? '#fb3' : '#1d2a22');
      }
      const pend = UI.pending && UI.pending.dev === p.dev && UI.pending.port === p.port;
      p.mesh.material.emissive.set(pend ? '#1f8fd6' : p === hovered ? '#24486e' : '#000000');
    }
    for (const m of cableGroup.children) m.material.emissive.set(UI.selCable === m.userData.cable ? '#2a4a80' : '#000000');
  }

  // ---- picking
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let hovered = null, down = null;
  function pick(ev) {
    const r = renderer.domElement.getBoundingClientRect(); ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera); const hits = ray.intersectObjects([...pickables, ...cableGroup.children], true);
    // Ports win over cables: a patch cord hanging in front of a port must not steal the click.
    let first = null;
    for (const h of hits) {
      let o = h.object; while (o && !o.userData.port && !o.userData.cable && !o.userData.info && !o.userData.pc) o = o.parent;
      if (!o) continue;
      if (o.userData.port) return o;
      if (!first && !(o.userData.cable && UI.pending)) first = o;   // while placing a cable, ignore other cables
    }
    return first;
  }
  function describe(o) {
    if (o.userData.port) {
      const p = o.userData.port, W = NET.W;
      if (p.dev === 'PATCH') { const h = W.patch[p.port]; return `<b>Patch panel ${p.port}</b><br>${W.pcs.includes(h) ? `→ ${PCN(h)} (puesto ${W.hosts[h].station}, tu grupo)` : NET.PCS.includes(h) ? `→ ${PCN(h)} (puesto ${W.hosts[h].station}; no se usa en esta topología)` : `→ puesto ${p.port[0]} (otro grupo)`}`; }
      if (p.dev === NET.SW) {
        const v = NET.vlanOf(p.port), c = NET.cableAt(p.dev, p.port);
        const st = { down: 'sin enlace (LED apagado)', listening: 'STP escuchando (LED ámbar, aún no reenvía)', learning: 'STP aprendiendo MAC (LED ámbar, aún no reenvía)', forwarding: 'reenviando (LED verde)', blocking: 'bloqueado por STP: bucle (LED ámbar)' }[NET.stpState(p.port)];
        return `<b>${p.dev} · FastEthernet${p.port.slice(2)}</b><br>Grupo VLAN ${v} (puertos ${NET.vlanRange(v)}, supuesto de la simulación)${c ? `<br>→ ${NET.label(NET.otherEnd(c, p.dev, p.port))}<br>${st}` : ''}`;
      }
      if (isRouterId(p.dev)) {
        if (p.port === 'CON') return `<b>${p.dev} · CONSOLE</b><br>RJ-45 celeste para el cable de consola`;
        const s = NET.ifStatus(p.dev, p.port), i = W.routers[p.dev].running.ifaces[p.port];
        return `<b>${p.dev} · ${U.longIf(p.port)}</b><br>${s.line}/${s.proto}${i.ip ? ` · ${i.ip}/${i.len}` : ' · sin IP'}`;
      }
      if (p.port === 'COM') return `<b>${PCN(p.dev)} · puerto serial DB-9</b><br>${W.hosts[p.dev].com} en Windows`;
      return `<b>${PCN(p.dev)} · tarjeta de red</b><br>Cableada de fábrica a la toma ${W.hosts[p.dev].jack}`;
    }
    if (o.userData.cable) { const c = NET.W.cables.find(x => x.id === o.userData.cable); return c ? `<b>Cable ${NET.cableName(c)}</b><br>${NET.label(c.a)} ↔ ${NET.label(c.b)}<br>Clic para seleccionarlo` : ''; }
    if (o.userData.pc) return `<b>${PCN(o.userData.pc)}</b><br>${NET.W.pcs.includes(o.userData.pc) ? 'Clic para abrir su terminal' : 'No se usa en esta topología (solo en la Topología 3, BGP)'}`;
    return o.userData.info || '';
  }
  const tip = $('#tip');
  renderer.domElement.addEventListener('pointermove', ev => {
    const o = pick(ev); const p = o && o.userData.port ? o.userData.port : null;
    if (p !== hovered) { hovered = p; refreshLeds(); }
    if (o) { const r = host.getBoundingClientRect(); tip.innerHTML = describe(o); tip.style.left = (ev.clientX - r.left) + 'px'; tip.style.top = (ev.clientY - r.top) + 'px'; tip.hidden = !tip.innerHTML; { const x = ev.clientX - r.left, y = ev.clientY - r.top, tw = tip.offsetWidth, th = tip.offsetHeight; tip.style.transform = `translate(${x + 14 + tw > r.width ? -(tw + 14) : 14}px, ${y + 14 + th > r.height ? -(th + 14) : 14}px)`; } renderer.domElement.style.cursor = (o.userData.port && !o.userData.port.fixed) || o.userData.cable || o.userData.pc ? 'pointer' : 'default'; }
    else { tip.hidden = true; renderer.domElement.style.cursor = 'grab'; }
  });
  renderer.domElement.addEventListener('pointerleave', () => { tip.hidden = true; hovered = null; refreshLeds(); });
  renderer.domElement.addEventListener('pointerdown', ev => { down = [ev.clientX, ev.clientY]; });
  renderer.domElement.addEventListener('pointerup', ev => {
    if (!down || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 5) return; down = null;
    const o = pick(ev); if (!o) { UI.pending = null; UI.selCable = null; refreshLeds(); renderHint(); return; }
    if (o.userData.pc) { if (!NET.W.pcs.includes(o.userData.pc)) { toast(`${PCN(o.userData.pc)} solo se usa en la Topología 3 (actividad 6.5 BGP).`); return; } UI.pc = o.userData.pc; setTab('term'); return; }
    if (o.userData.cable) { UI.selCable = o.userData.cable; UI.pending = null; refreshLeds(); renderHint(); return; }
    if (!o.userData.port) return;
    const p = o.userData.port;
    if (p.fixed) { toast('La tarjeta de red del PC ya viene cableada hasta su toma del patch panel.'); return; }
    const existing = NET.cableAt(p.dev, p.port);
    if (!UI.pending) {
      if (existing) { UI.selCable = existing.id; refreshLeds(); renderHint(); return; }
      UI.pending = { dev: p.dev, port: p.port }; UI.selCable = null; refreshLeds(); renderHint(); return;
    }
    const res = NET.addCable(UI.cable, UI.pending, { dev: p.dev, port: p.port });
    if (!res.ok) { toast(res.msg); if (UI.pending.dev === p.dev && UI.pending.port === p.port) UI.pending = null; refreshLeds(); renderHint(); return; }
    UI.pending = null; rebuildCables(); afterAction(); renderHint();
    toast(`Conectado: ${NET.label(res.cable.a)} ↔ ${NET.label(res.cable.b)}`);
  });

  // ---- camera presets
  const CAMS = { all: [[0.75, 2.4, 10.0], [0.75, 1.15, 0.5]], switches: [[-2.5, 1.3, 1.75], [-2.6, 1.13, 0.3]], routers: [[-1.25, 1.55, 1.9], [-1.3, 1.4, 0.3]], patch: [[0.65, 1.65, 2.75], [0.65, 1.55, 0.3]], desk: [[3.05, 1.95, 4.85], [4.45, 0.95, 1.9]] };
  let tween = null;
  // Presets are framed for a landscape view; in a narrow 3D area (tablet, phone) step back so the same ports stay in frame.
  function camTo(k) {
    const [p, t] = CAMS[k], tv = new THREE.Vector3(...t), pv = new THREE.Vector3(...p);
    // «Switches» is really a close-up of SW5: back off just enough for its 0.95 m front to fit the width
    // (narrow phone views get the switch edge to edge, wide ones the framing above).
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect;
    const scale = k === 'switches' ? Math.max(0.75, Math.min(1.6, (1.02 / 2 / tanH) / pv.distanceTo(tv))) : Math.max(1, 1.15 / Math.max(0.3, camera.aspect));
    pv.sub(tv).multiplyScalar(scale).add(tv);
    tween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pv, t1: tv, s: performance.now() };
  }

  // ---- packet & protocol animations (replay engine events along real cable curves)
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const flights = [];
  function fly(cableId, forward, color, delay) {
    const curve = curves[cableId]; if (!curve || reduced) return;
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), new THREE.MeshBasicMaterial({ color }));
    m.visible = false; scene.add(m); flights.push({ m, curve, forward, start: performance.now() + (delay || 0), dur: 650 });
  }
  function playEvents(evs) {
    for (const e of evs) { const c = NET.cableAt(e.from, e.port); if (c) fly(c.id, c.a.dev === e.from && c.a.port === e.port, e.type === 'rip' ? '#f5b942' : '#b48cff', 0); }
  }
  function playTrace(ev) {
    let d = 0;
    for (const e of ev) {
      if (e.kind !== 'hop') continue;
      const color = e.pkt.role === 'reply' ? '#3ddc97' : e.pkt.role === 'error' ? '#f5b942' : '#4cc3ff';
      // through the switch a hop crosses two cables (router → switch → jack): fly along each one
      const path = NET.l2Path(e.from, e.fromPort, e.to, e.toPort);
      for (const st of path) { fly(st.id, st.fwd, color, d); d += 450; }
      if (path.length) d += 250;
    }
  }

  function resize() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px'; camera.aspect = w / h; camera.updateProjectionMatrix(); }
  new ResizeObserver(resize).observe(host); resize();
  (function loop(now) {
    requestAnimationFrame(loop);
    if (tween) { const k = Math.min(1, (now - tween.s) / 700), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; camera.position.lerpVectors(tween.p0, tween.p1, e); controls.target.lerpVectors(tween.t0, tween.t1, e); if (k >= 1) tween = null; }
    for (let i = flights.length - 1; i >= 0; i--) {
      const f = flights[i], k = (now - f.start) / f.dur;
      if (k < 0) continue;
      if (k >= 1) { scene.remove(f.m); f.m.geometry.dispose(); flights.splice(i, 1); continue; }
      f.m.visible = true; f.m.position.copy(f.curve.getPoint(f.forward ? k : 1 - k));
    }
    controls.update(); renderer.render(scene, camera);
  })(performance.now());

  // Where a port is on screen right now (page coordinates), using the real camera. Used by the demo.
  function portScreen(dev, port) {
    const v = portWorld(dev, port).project(camera), r = renderer.domElement.getBoundingClientRect();
    return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
  }
  const camBusy = () => !!tween;
  // Finish a camera move right now. A browser window that is hidden behind others may not run
  // animation frames, so the demo snaps the camera instead of waiting for a tween that never ends.
  function snapCam() {
    if (tween) { camera.position.copy(tween.p1); controls.target.copy(tween.t1); tween = null; }
    controls.update(); camera.updateMatrixWorld(); renderer.render(scene, camera);
  }
  // Close-up in front of one port (the rack fronts face +z; the desk is turned 0.45 rad).
  function focusPort(dev, port) {
    const p = portWorld(dev, port), n = dev.startsWith('PC') ? new THREE.Vector3(-Math.sin(0.45), 0, Math.cos(0.45)) : new THREE.Vector3(0, 0, 1);
    const pos = p.clone().add(n.multiplyScalar(0.85)).add(new THREE.Vector3(0, 0.18, 0));
    tween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: p.clone(), s: performance.now() };
  }
  return { rebuildCables, refreshLeds, camTo, playEvents, playTrace, portScreen, camBusy, focusPort, snapCam };
  })();
  return Scene;
}
