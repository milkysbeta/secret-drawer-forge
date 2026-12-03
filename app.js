import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { M, DEFAULTS, layout } from './geom.js';
import { stl, threeMF, download } from './export.js';

// ------------------------------------------------------------------ parameters UI
const P = { ...DEFAULTS };
try {
  const v5 = localStorage.getItem('sdf-params-v5');
  if (v5) Object.assign(P, JSON.parse(v5));
  else { const old = JSON.parse(localStorage.getItem('sdf-params-v4') || '{}'); delete old.strip; Object.assign(P, old); }   // strips now pack tight
} catch {}

const SPEC = {
  'g-drawer': [
    ['W', 'Width', 30, 200, 0.5, 'mm'],
    ['L', 'Length (depth)', 60, 230, 0.5, 'mm'],
    ['H', 'Height', 3, 40, 0.1, 'mm'],
  ],
  'g-walls': [
    ['wall', 'Side / back wall', 1.8, 4, 0.1],
    ['floor', 'Floor', 0.8, 3, 0.1],
    ['lid', 'Sliding lid (optional)', 'bool'],
    ['lidT', 'Lid thickness', 1.0, 2.4, 0.1],
    ['thumb', 'Lid thumb hole Ø (0 = none)', 0, 40, 1],
  ],
  'g-bar': [
    ['tbarExtra', 'Width vs housing, each side (never narrower than the springs)', -40, 120, 0.5],
    ['cheeks', 'Fixed side cheeks continue the front (CD-case look)', 'bool'],
    ['cheekGap', 'Gap between bar and cheeks', 0.1, 1, 0.05],
    ['tbarT', 'Thickness (front to back)', 2, 8, 0.5],
    ['reversible', 'Reversible: drawer fits either way up (bar = drawer height)', 'bool'],
    ['barTopClr', 'Gap to top surface (when not reversible)', 0.2, 6, 0.1],
    ['mountClr', 'Gap to bottom surface (bar + drawer)', 0.2, 6, 0.1],
  ],
  'g-house': [
    ['skin', 'Top skin', 1.2, 3, 0.1],
    ['openBack', 'Open back: push the drawer out from behind if a spring fails', 'bool'],
    ['logo', 'Milky logo pressed into the underside of cassette A (0.3 mm)', 'bool'],
    ['hang', 'Shorten: drawer hangs out the back by', 0, 120, 1],
    ['sideClr', 'Drawer side clearance', 0.15, 0.8, 0.05],
    ['strip', 'Screw strip width (packs to the tightest safe size)', 9, 24, 0.5],
    ['screws', 'Screws per side', 2, 6, 1],
    ['screwD', 'Screw shank Ø', 2.5, 5.5, 0.1],
    ['headD', 'Countersink head Ø', 5, 11, 0.1],
    ['csFace', 'Countersinks on', 'seg', [['both', 'Both faces'], ['open', 'Bottom'], ['skin', 'Top']]],
    ['casScrew', 'Extra screw through each cassette, behind the spring', 'bool'],
    ['tol', 'Lid / rail fit tolerance', 0.1, 0.5, 0.05],
  ],
};

function buildUI() {
  for (const [gid, rows] of Object.entries(SPEC)) {
    const g = document.getElementById(gid);
    for (const [k, label, a, b, step] of rows) {
      if (a === 'bool') {
        const d = document.createElement('label'); d.className = 'chk'; d.dataset.k = k;
        d.innerHTML = `<input type="checkbox"> ${label}`;
        const c = d.querySelector('input'); c.checked = !!P[k];
        c.onchange = () => { P[k] = c.checked; changed(); };
        g.appendChild(d); continue;
      }
      if (a === 'seg') {
        const d = document.createElement('div'); d.dataset.k = k;
        d.innerHTML = `<div class="row"><label>${label}</label></div><div class="seg"></div>`;
        const s = d.querySelector('.seg');
        for (const [v, t] of b) {
          const bt = document.createElement('button'); bt.textContent = t; bt.dataset.v = v;
          bt.onclick = () => { P[k] = v; [...s.children].forEach(x => x.classList.toggle('on', x.dataset.v === v)); changed(); };
          bt.classList.toggle('on', P[k] === v); s.appendChild(bt);
        }
        g.appendChild(d); continue;
      }
      const d = document.createElement('div'); d.className = 'row'; d.dataset.k = k;
      const full = ['W', 'L', 'H'].includes(k) ? ` <span class="full" id="full-${k}"></span>` : '';
      d.innerHTML = `<label>${label}${full}</label><input type="number" min="${a}" max="${b}" step="${step}"><input type="range" min="${a}" max="${b}" step="${step}">`;
      const [num, rng] = d.querySelectorAll('input');
      num.value = rng.value = P[k];
      rng.oninput = () => { num.value = rng.value; P[k] = +rng.value; changed(); };
      num.onchange = () => { const v = Math.min(b, Math.max(a, +num.value || a)); num.value = rng.value = v; P[k] = v; changed(); };
      g.appendChild(d);
    }
  }
}

// jump to a setting from the 3D view: open its section, scroll it into view, pulse it, ready to type
function focusParam(k) {
  const el = document.querySelector(`aside [data-k="${k}"]`); if (!el) return;
  const det = el.closest('details'); if (det) det.open = true;
  const side = el.closest('aside'), er = el.getBoundingClientRect(), sr = side.getBoundingClientRect();
  side.scrollTo({ top: side.scrollTop + er.top - sr.top - (sr.height - er.height) / 2, behavior: 'smooth' });
  el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse');
  const inp = el.querySelector('input[type=number]'); if (inp) setTimeout(() => { inp.focus({ preventScroll: true }); inp.select(); }, 450);
}

// ------------------------------------------------------------------ three.js scene
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d0f12);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(150, 400, 250); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -300, right: 300, top: 300, bottom: -300, near: 10, far: 1200 });
// the drawer is seen mostly from below/front (it hangs under a desk), so light it from there too
const fill = new THREE.DirectionalLight(0xfff3e6, 1.5); fill.position.set(-200, -260, -320);
const rim = new THREE.DirectionalLight(0xbfd8ff, 0.7); rim.position.set(300, -120, 200);
scene.add(sun, fill, rim, new THREE.HemisphereLight(0xdfe8ff, 0x8a8f99, 1.1));

const grid = new THREE.GridHelper(1200, 60, 0x2a3038, 0x1a1e24); grid.position.y = -14; scene.add(grid);   // below the model: at 0 it shared the bottom faces' plane and z-fought (shimmer while orbiting)

// world group: model in Z-up millimetres
// faint see-through stand-ins for the two parts the drawer is sandwiched between
const matSurf = new THREE.MeshStandardMaterial({ color: 0x8fb8ff, roughness: 0.4, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });
const surfTop = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), matSurf), surfBot = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), matSurf);
const surfEdge = new THREE.LineBasicMaterial({ color: 0x8fb8ff, transparent: true, opacity: 0.35 });
surfTop.add(new THREE.LineSegments(new THREE.EdgesGeometry(surfTop.geometry), surfEdge));
surfBot.add(new THREE.LineSegments(new THREE.EdgesGeometry(surfBot.geometry), surfEdge));
surfTop.renderOrder = surfBot.renderOrder = 3;
let showSurf = false;   // your top/bottom parts start hidden so only the printed mechanism shows
const world = new THREE.Group(); world.rotation.x = -Math.PI / 2; scene.add(world);

const matPLA = new THREE.MeshStandardMaterial({ color: 0xeeebe4, roughness: 0.55, metalness: 0 });
const matFrame = new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.6, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
const matCas = new THREE.MeshStandardMaterial({ color: 0xdedad2, roughness: 0.6, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
const matPETG = new THREE.MeshStandardMaterial({ color: 0x24282f, roughness: 0.35, metalness: 0.05 });
const matLid = new THREE.MeshStandardMaterial({ color: 0xf4f2ed, roughness: 0.3, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide });
const matLug = new THREE.MeshStandardMaterial({ color: 0xd9c9a3, roughness: 0.5 });

// NZ-inspired $50 prop artwork at the real 150 x 72 mm proportion. It borrows the current note's
// purple palette, kokako, Pureora forest and blue mushroom themes, but deliberately remains an
// illustration rather than a reproduction: no portrait, serial, issuer text or copied security art.
function nz50Texture() {
  const W = 1500, H = 720, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const rr = (X, Y, w, h, rad) => { x.beginPath(); x.roundRect(X, Y, w, h, rad); };
  // Polymer base: a cooler, richer violet with warm mauve highlights, closer to the $50 family.
  let g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#39205f'); g.addColorStop(0.34, '#664096'); g.addColorStop(0.68, '#8c65b4'); g.addColorStop(1, '#c7add9');
  rr(0, 0, W, H, 30); x.fillStyle = g; x.fill(); x.save(); rr(0, 0, W, H, 30); x.clip();
  g = x.createRadialGradient(560, 300, 30, 560, 300, 610); g.addColorStop(0, 'rgba(246,231,255,.23)'); g.addColorStop(1, 'rgba(246,231,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // Pureora-inspired forest layers. The old cyclone/spirograph decoration is intentionally gone.
  const ridge = (base, amp, col, step, phase = 0) => {
    x.beginPath(); x.moveTo(0, H);
    for (let X = 0; X <= W; X += step) x.lineTo(X, base + Math.sin(X / 145 + phase) * amp + Math.sin(X / 51 + phase) * amp * .22);
    x.lineTo(W, H); x.closePath(); x.fillStyle = col; x.fill();
  };
  ridge(500, 62, 'rgba(38,53,55,.18)', 8, .4);
  ridge(565, 48, 'rgba(23,45,42,.28)', 8, 1.7);
  ridge(630, 34, 'rgba(16,31,33,.42)', 8, 3.2);

  // A restrained stepped poutama-inspired border reads as structure rather than swirling decoration.
  const stepBand = (y, flip = 1) => {
    x.strokeStyle = 'rgba(244,232,255,.52)'; x.lineWidth = 3; x.beginPath();
    for (let X = -40; X < W + 60; X += 80) {
      x.moveTo(X, y); x.lineTo(X + 20, y); x.lineTo(X + 20, y + 18 * flip);
      x.lineTo(X + 40, y + 18 * flip); x.lineTo(X + 40, y + 36 * flip); x.lineTo(X + 62, y + 36 * flip);
    }
    x.stroke();
  };
  x.fillStyle = 'rgba(31,15,54,.38)'; x.fillRect(0, 0, W, 70); x.fillRect(0, H - 76, W, 76);
  stepBand(20, 1); stepBand(H - 22, -1);

  // Sky-blue mushrooms, a distinctive part of the $50 note's native-forest theme.
  for (const [mx, my, ms] of [[865, 585, 1], [925, 615, .72], [1000, 570, .82]]) {
    x.fillStyle = '#d9f5f2'; x.fillRect(mx - 4 * ms, my, 8 * ms, 34 * ms);
    g = x.createRadialGradient(mx - 10 * ms, my - 4 * ms, 2, mx, my, 34 * ms);
    g.addColorStop(0, '#9cebe8'); g.addColorStop(.55, '#39bfc6'); g.addColorStop(1, '#136f89');
    x.fillStyle = g; x.beginPath(); x.ellipse(mx, my, 34 * ms, 17 * ms, -.08, Math.PI, 0); x.closePath(); x.fill();
  }
  // kokako: an engraved-style illustration rendered in ComfyUI (kokako.png, white keyed out so it reads as ink)
  if (kokakoImg.complete && kokakoImg.naturalWidth) {
    const s = 600 / Math.max(kokakoImg.naturalWidth, kokakoImg.naturalHeight);
    const iw = kokakoImg.naturalWidth * s, ih = kokakoImg.naturalHeight * s;
    x.drawImage(kokakoImg, 640 - iw / 2, 372 - ih / 2, iw, ih);
  }
  // Denomination and unambiguous prop lettering.
  x.fillStyle = '#fff'; x.shadowColor = 'rgba(30,0,60,.6)'; x.shadowBlur = 8;
  x.font = '800 200px Georgia, "Times New Roman", serif'; x.fillText('50', 60, 300);
  x.font = '700 60px Georgia, serif'; x.fillText('$50', 900, 150);
  x.font = '700 38px Georgia, serif'; x.fillText('NEW ZEALAND', 60, 380);
  x.font = 'italic 600 30px Georgia, serif'; x.fillText('Aotearoa', 60, 420);
  x.font = '600 26px Georgia, serif'; x.fillText('FIFTY DOLLARS', 60, 560);
  x.shadowBlur = 0;
  x.font = '700 18px Arial, sans-serif'; x.fillStyle = 'rgba(255,255,255,.75)';
  x.fillText('PROP ILLUSTRATION · NOT LEGAL TENDER', 60, 600);
  // Decorative translucent panel, not a copied holographic/security window.
  x.fillStyle = 'rgba(238,242,250,.74)'; rr(1150, 78, 290, 560, 24); x.fill();
  g = x.createLinearGradient(1150, 78, 1440, 638);
  ['rgba(211,157,218,.32)', 'rgba(112,205,211,.25)', 'rgba(231,197,115,.28)', 'rgba(141,112,196,.3)'].forEach((s, i) => g.addColorStop(i / 3, s));
  x.fillStyle = g; rr(1150, 78, 290, 560, 24); x.fill();
  x.strokeStyle = 'rgba(80,40,120,.6)'; x.lineWidth = 4; rr(1150, 70, 290, 540, 24); x.stroke();
  x.strokeStyle = '#2f6b3a'; x.lineWidth = 6; x.lineCap = 'round';
  x.beginPath(); x.moveTo(1290, 610); x.bezierCurveTo(1320, 440, 1260, 270, 1300, 110); x.stroke();
  for (let i = 0; i < 16; i++) {
    const t = i / 16, py = 565 - t * 440, px = 1290 + Math.sin(t * 3) * 14, l = 85 * (1 - t * 0.75);
    x.lineWidth = 3.5;
    for (const s of [-1, 1]) { x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + s * l * 0.55, py - 10, px + s * l, py - 34); x.stroke(); }
  }
  x.fillStyle = 'rgba(80,40,120,.75)'; x.font = '700 44px Georgia, serif'; x.fillText('50', 1320, 615);
  x.restore(); rr(10, 10, W - 20, H - 20, 24); x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 3; x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const kokakoImg = new Image();
const noteMat50 = new THREE.MeshStandardMaterial({ map: nz50Texture(), roughness: 0.45 });
kokakoImg.onload = () => { noteMat50.map.dispose(); noteMat50.map = nz50Texture(); noteMat50.needsUpdate = true; };
kokakoImg.src = 'kokako.png';
const noteMats = [noteMat50, noteMat50];
const noteEdge = new THREE.MeshStandardMaterial({ color: 0xd9cce8, roughness: 0.6 });
const noteBack = new THREE.MeshStandardMaterial({ color: 0x8a62bd, roughness: 0.55 });
// Warm 18-carat-style gold: less lemon-yellow, with enough roughness to keep the form readable.
const matGold = new THREE.MeshStandardMaterial({ color: 0xd6a84b, metalness: 1, roughness: 0.23, envMapIntensity: 1.35 });
const matGem = new THREE.MeshPhysicalMaterial({ color: 0xeaf6ff, metalness: 0, roughness: 0, transmission: 0.6, ior: 2.4, thickness: 2, clearcoat: 1 });

const geo = m => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setIndex(new THREE.BufferAttribute(m.idx, 1));
  g.computeVertexNormals();
  return g;
};
const flat = g => { const n = g.toNonIndexed(); n.computeVertexNormals(); return n; };  // crisp CAD shading
const mesh = (g, mat, name) => { const o = new THREE.Mesh(g, mat); o.castShadow = o.receiveShadow = true; if (name) o.userData.name = name; return o; };

const R = { frame: null, tray: null, lid: null, mech: [], cash: null };   // live objects
let LAY = null, MESH = null;

function rebuildScene(meshes, L) {
  MESH = meshes; LAY = L;
  clearHover(); dropGlowNow();
  world.clear();
  const frame = mesh(flat(geo(meshes.frame)), matFrame, 'Housing: holds the drawer + cassettes (PLA)'); frame.renderOrder = 2; frame.castShadow = false;
  world.add(frame); R.frame = frame;
  // sandwich surfaces: 6 mm plates touching the housing top and bottom. Their front edge is flush with
  // the front bar when the drawer is closed, so it only shows once it pops out.
  const sw = Math.max(L.Wf, L.Wt) + 60, back = Math.max(L.Lf, L.Ltray + L.closedGap) + 30, sl = back + L.setback;
  for (const [m, z] of [[surfTop, L.Tf + 3], [surfBot, -3]]) { m.scale.set(sw, sl, 6); m.position.set(0, L.setback - sl / 2, z); m.visible = showSurf; world.add(m); }

  const trayG = new THREE.Group();
  trayG.add(mesh(flat(geo(meshes.tray)), matPLA, 'Drawer + front push bar (PLA)'));
  if (meshes.lid && P.lid) { const lid = mesh(flat(geo(meshes.lid)), matLid, 'Sliding lid (PLA, optional)'); lid.renderOrder = 4; lid.castShadow = false; lid.position.z = L.Hd - P.lidT; trayG.add(lid); R.lid = lid; } else R.lid = null;
  // cargo: purple NZ $50 notes folded in half (cartoon), plus a gold ring
  const cargo = new THREE.Group();
  const NOTE = 'NZ $50, folded (cartoon, just showing what fits)';
  const k = Math.min(1, (P.W - 6) / 72, (P.L - 12) / 156), lw = 75 * k, nw = 72 * k, nT = 0.15;
  const two = P.L - 12 >= 2 * lw + 6;
  // one leaf of a folded note: a thin card showing one half (u0..u0+0.5) of the note face
  const leaf = u0 => {
    const g = new THREE.BoxGeometry(lw, nw, nT), uv = g.attributes.uv;
    for (let i = 16; i < 20; i++) uv.setX(i, u0 + uv.getX(i) * 0.5);   // +z face
    uv.needsUpdate = true;
    return mesh(g, [noteEdge, noteEdge, noteEdge, noteEdge, noteMats[1], noteBack], NOTE);
  };
  const folded = (open, y0, x0, rz) => {
    const n = new THREE.Group();
    const bot = leaf(0.5); bot.position.set(lw / 2, 0, nT / 2); n.add(bot);
    const hinge = new THREE.Group(); hinge.position.z = nT * 1.5; hinge.rotation.y = -open; n.add(hinge);
    const top = leaf(0); top.position.set(lw / 2, 0, nT / 2); hinge.add(top);
    n.rotation.z = -Math.PI / 2 + rz;          // fold at the front, note runs back into the drawer
    n.position.set(x0, y0, P.floor); cargo.add(n);
    return n;
  };
  const room = Math.max(0, P.H - 0.8);                                 // stay under the lid
  const openA = Math.min(0.2, Math.asin(Math.min(1, room / lw)));
  folded(openA, -6, -1.5, 0.04);
  const ringFits = P.H >= 6.2 && P.W >= 40;
  if (two) folded(ringFits ? 0 : openA * 0.6, -6 - lw - 5, 1.5, -0.05);
  // gold ring on the closed note (or the floor beside a single note)
  if (ringFits) {
    const ringR = Math.min(8.5, nw / 2 - 2), tube = 1.25;
    const ring = new THREE.Group();
    const band = mesh(new THREE.TorusGeometry(ringR, tube, 20, 72), matGold, 'Gold ring (just for show)'); ring.add(band);
    const gem = mesh(new THREE.OctahedronGeometry(2.3), matGem, 'Gold ring (just for show)'); gem.scale.z = 0.75; gem.position.set(ringR, 0, tube + 1.4); ring.add(gem);
    const seat = mesh(new THREE.CylinderGeometry(1.6, 1.1, 1.4, 12), matGold, 'Gold ring (just for show)'); seat.rotation.x = Math.PI / 2; seat.position.set(ringR, 0, tube + 0.4); ring.add(seat);
    const yR = two ? -6 - lw - 5 - lw * 0.55 : -6 - lw * 0.5, zR = two ? 3 * nT + tube : (openA > 0 ? Math.sin(openA) * lw + 0.4 : 3 * nT) + tube;
    ring.position.set(2, yR, P.floor + zR); ring.rotation.z = 0.6; cargo.add(ring);
  }
  trayG.add(cargo);
  trayG.position.z = L.zb; world.add(trayG); R.tray = trayG;

  R.mech = [];
  // PETG parts: smooth shading on curved surfaces, sharp only at real edges (> 35°), so the pin and spring read round
  const soft = g => toCreasedNormals(g, THREE.MathUtils.degToRad(35));
  const sliderG = soft(geo(meshes.slider)), sliderBG = soft(geo(meshes.sliderBm || meshes.slider)), digitG = soft(geo(meshes.digit)), casG = flat(geo(meshes.cassette)), casBG = flat(geo(meshes.cassettePlain || meshes.cassette));
  const lugG = flat(geo(meshes.lockPin));
  const springG = soft(geo(meshes.spring)); springG.translate(0, -M.bodyY0, 0);
  for (const s of [1, -1]) {
    const g = new THREE.Group();
    g.position.set(s * L.xc, -M.casL / 2, 0);
    if (s < 0) g.scale.x = -1;
    const AB = s > 0 ? 'A' : 'B';
    const cas = mesh(s > 0 ? casG : casBG, matCas, `Cassette ${AB}: dovetails into the housing (PLA)`); cas.renderOrder = 1; g.add(cas);
    const sl = new THREE.Group(); sl.add(mesh(s > 0 ? sliderG : sliderBG, matPETG, `Spring slider ${AB}: heart cam (PETG)`));
    const sp = mesh(springG, matPETG, `Spring slider ${AB}: spring (PETG)`); sp.position.y = M.bodyY0; sl.add(sp);
    // lock lug: stands up through the housing into the cassette end block
    const lug = mesh(lugG, matLug, `Lock lug ${AB}: push in after sliding the cassette in (PLA)`);
    lug.rotation.x = Math.PI / 2; lug.position.set(M.lockPin[0], M.lockPin[1] + M.lockS / 2, M.floorTop); g.add(lug);
    sl.position.z = M.sliderZ; g.add(sl);
    const dg = digitG.clone(); dg.userData.base = Float32Array.from(dg.attributes.position.array);
    const dm = mesh(dg, matPETG, `Finger clip ${AB}: pin rides the heart cam (PETG)`); dm.position.set(...M.digitOff); g.add(dm);
    world.add(g);
    R.mech.push({ g, sl, sp, dm, lug, cas, side: s });
  }
  surfTop.userData.name = 'Your top part (not printed)'; surfBot.userData.name = 'Your bottom part (not printed)';
  buildDims(L);
  applyState();
  frameCamera(false);
  if (layoutOn && layoutG.visible) { applyExplode(); buildLayout(); layoutT0 = -1e9; }   // slider moved while in print layout: re-lay instantly
}

// ------------------------------------------------------------------ measurements overlay
const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.className = 'labels';
canvas.parentElement.appendChild(labelRenderer.domElement);
const dims = new THREE.Group(); let showDims = false;
const dimMat = new THREE.LineBasicMaterial({ color: 0x8fd6f5, depthTest: false, transparent: true, opacity: 0.55 });
// every label sits off to the side, joined to what it measures by a thin leader with a dot on the part
const leadMat = new THREE.LineBasicMaterial({ color: 0x9fb4c4, depthTest: false, transparent: true, opacity: 0.35 });
function dim(a, b, text, tick = [0, 0, 3], off = [0, 0, 14], key) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), T = new THREE.Vector3(...tick);
  const pts = [A, B, A.clone().add(T), A.clone().sub(T), B.clone().add(T), B.clone().sub(T)];
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  g.setIndex([0, 1, 2, 3, 4, 5]);
  const l = new THREE.LineSegments(g, dimMat); l.renderOrder = 10; dims.add(l);
  label(A.clone().add(B).multiplyScalar(0.5), text, 'dim', off, key);
}
function label(pos, text, cls = 'dim', off = [0, 0, 14], key) {
  const at = pos.clone(), to = pos.clone().add(new THREE.Vector3(...off));
  const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([at, to]), leadMat); ln.renderOrder = 10; dims.add(ln);
  const dot = document.createElement('div'); dot.className = 'dimdot';
  const od = new CSS2DObject(dot); od.position.copy(at); dims.add(od);
  const d = document.createElement('div'); d.className = cls; d.textContent = text;
  if (key) { d.classList.add('edit'); d.title = 'Click to change this'; d.onclick = () => focusParam(key); }
  const o = new CSS2DObject(d); o.position.copy(to); o.center.set(off[0] < -0.1 ? 1 : off[0] > 0.1 ? 0 : 0.5, 0.5); dims.add(o);
}
function setDims() { dims.visible = showDims; dims.traverse(o => { if (o.isCSS2DObject) o.visible = showDims; }); }
function buildDims(L) {
  dims.traverse(o => { if (o.element) o.element.remove(); });
  dims.clear();
  const f = v => v.toFixed(1), hw = L.Wf / 2, ex = hw + 14;
  const sxr = L.sx;
  // labels parked well outside the part, each joined by one thin leader
  const out = Math.max(L.Wf, L.Wt) / 2;
  dim([-hw, -L.Lf - 10, L.Tf], [hw, -L.Lf - 10, L.Tf], `Housing ${f(L.Wf)} mm`, [0, 3, 0], [out * 0.55, -40, 0], 'W');
  dim([-L.Wt / 2, L.setback + 10, L.barZ1], [L.Wt / 2, L.setback + 10, L.barZ1], `Front bar ${f(L.Wt)} mm`, [0, 3, 0], [-out * 0.55, 44, 0], 'tbarExtra');
  dim([ex, 0, L.Tf], [ex, -L.Lf, L.Tf], `Length ${f(L.Lf)} mm`, [3, 0, 0], [48, -30, 0], 'L');
  dim([ex, 4, 0], [ex, 4, L.Tf], `Gap between your parts ${f(L.Tf)} mm`, [3, 0, 0], [52, 36, 0], 'H');
  dim([-ex, 0, L.Tf], [-ex, L.setback, L.Tf], `Set back ${f(L.setback)} mm from your edge`, [3, 0, 0], [-52, 36, 0], 'tbarT');
  dim([-sxr, -8, 0], [sxr, -8, 0], `Screw rows ${f(2 * sxr)} mm apart`, [0, 3, 0], [-out * 0.6, -50, -20], 'strip');
  if (L.hangOut > 0) dim([-hw - 6, -L.Lf, 0], [-hw - 6, -L.Lf - L.hangOut, 0], `Hangs out ${f(L.hangOut)} mm`, [3, 0, 0], [-46, -16, 0], 'hang');
  label(new THREE.Vector3(0, L.closedGap - L.Ltray / 2, L.zb + P.floor), `Inside ${f(P.W)} × ${f(P.L)} × ${f(P.H)} mm`, 'dim big', [out + 40, -20, 30], 'W');
  label(new THREE.Vector3(L.Wt / 4, L.setback, L.barZ0 + L.barH / 2), `Pops out ${f(L.popStroke)} mm`, 'dim', [out * 0.6, 54, -20]);
  world.add(dims); setDims();
}

// ------------------------------------------------------------------ hover glow + name tip
const tip = document.getElementById('tip');
const hovRay = new THREE.Raycaster(), hovNdc = new THREE.Vector2();
let hovObj = null, hovPending = null, hovLocal = null, tipPos = null, showTips = false;   // part-name labels are opt-in
const named = o => { while (o && !o.userData.name) o = o.parent; return o; };
const callout = document.getElementById('callout'), coLine = document.getElementById('co-line'), coDot = document.getElementById('co-dot');
// glow fades in/out over ~0.2 s; see-through things (your parts, x-ray housing, lid) get only a faint lift
const glowing = new Set();
function glowOn(o) {
  if (!o.userData.glow) {
    o.userData.baseMat = o.material;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const mats = list.map(m => { const c = m.clone(); c.emissive = new THREE.Color(0xff9a2a); c.emissiveIntensity = 0; return c; });
    const soft = o === surfTop || o === surfBot || list[0].transparent;
    o.material = Array.isArray(o.material) ? mats : mats[0];
    o.userData.glow = { k: 0, target: 1, mats, base: list.map(m => m.opacity), peak: soft ? 0.12 : 0.32, boost: soft ? 0.05 : 0.15 };
  }
  o.userData.glow.target = 1; glowing.add(o);
}
function glowOff(o) { if (o && o.userData.glow) o.userData.glow.target = 0; }
function stepGlow(dt) {
  for (const o of glowing) {
    const g = o.userData.glow, s = dt / 200;
    g.k = g.target > g.k ? Math.min(g.target, g.k + s) : Math.max(g.target, g.k - s);
    const e = g.k * g.k * (3 - 2 * g.k);
    g.mats.forEach((m, i) => { m.emissiveIntensity = e * g.peak; if (m.transparent) m.opacity = Math.min(1, g.base[i] + e * g.boost); });
    if (g.k === 0 && g.target === 0) { o.material = o.userData.baseMat; o.userData.glow = null; glowing.delete(o); }
  }
}
function clearHover() {
  glowOff(hovObj); hovObj = null;
  hovLocal = null; tip.style.opacity = 0; callout.style.opacity = 0;
}
function dropGlowNow() {   // materials are about to change (x-ray toggle / rebuild): restore instantly
  for (const o of glowing) { o.material = o.userData.baseMat; o.userData.glow = null; }
  glowing.clear();
}
// part names: "Name: what it does (material)" -> bold name + small description line
function tipHTML(s) {
  const i = s.indexOf(': ');
  return i < 0 ? `<b>${s}</b>` : `<b>${s.slice(0, i)}</b>${s.slice(i + 2)}`;
}
// the label is parked off to the side of the part and stays there; only the leader follows the part
function placeTip(sx, sy, r) {
  const right = sx > r.width / 2, tw = 240;
  const x = right ? Math.min(r.width - tw - 260, sx + 230) : Math.max(16, sx - 230 - tw);
  const y = Math.max(80, Math.min(r.height - 120, sy - 140));
  tipPos = { x: Math.max(16, x), y, right };
  tip.style.left = tipPos.x + 'px'; tip.style.top = tipPos.y + 'px';
}
const _v = new THREE.Vector3();
function updateCallout() {
  if (!hovObj || !hovLocal || !tipPos) return;
  const r = canvas.getBoundingClientRect();
  _v.copy(hovLocal); hovObj.localToWorld(_v); _v.project(camera);
  const sx = (_v.x + 1) / 2 * r.width, sy = (1 - _v.y) / 2 * r.height;
  const tb = tip.getBoundingClientRect(), ex = tipPos.right ? tipPos.x : tipPos.x + tb.width, ey = tipPos.y + tb.height / 2;
  coLine.setAttribute('x1', sx); coLine.setAttribute('y1', sy); coLine.setAttribute('x2', ex); coLine.setAttribute('y2', ey);
  coDot.setAttribute('cx', sx); coDot.setAttribute('cy', sy);
}
function glowMat(m) {
  const c = m.clone(); c.emissive = new THREE.Color(0xff9a2a); c.emissiveIntensity = 0.45;
  if (c.transparent) c.opacity = Math.min(1, c.opacity + 0.25);
  return c;
}
function doHover() {
  const e = hovPending; hovPending = null; if (!e) return;
  const r = canvas.getBoundingClientRect();
  hovNdc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  hovRay.setFromCamera(hovNdc, camera);
  const roots = [world, layoutG].filter(g => g.visible);
  const hits = hovRay.intersectObjects(roots, true).map(h => ({ o: named(h.object), p: h.point })).filter(h => h.o && h.o.visible && h.o.isMesh && h.o !== surfTop && h.o !== surfBot);   // your parts never catch the mouse
  // see-through things (x-rayed housing, lid, your parts) only win when nothing solid is behind them
  const soft = o => { const m = o.userData.baseMat && o.userData.glow ? o.userData.baseMat : o.material; return (Array.isArray(m) ? false : m.transparent) || o === surfTop || o === surfBot; };
  const hit = hits.find(h => !soft(h.o)) || hits[0] || null, pick = hit ? hit.o : null;
  if (pick !== hovObj) {
    glowOff(hovObj);
    hovObj = pick;
    if (pick) {
      glowOn(pick);
      hovLocal = pick.worldToLocal(hit.p.clone());
      tip.innerHTML = tipHTML(pick.userData.name);
      placeTip(e.clientX - r.left, e.clientY - r.top, r);
      if (showTips) { tip.style.opacity = 1; callout.style.opacity = 1; updateCallout(); }
    }
  }
  if (!pick) { hovLocal = null; tip.style.opacity = 0; callout.style.opacity = 0; }
}
canvas.addEventListener('pointermove', e => { if (!hovPending) requestAnimationFrame(doHover); hovPending = e; });
canvas.addEventListener('pointerleave', clearHover);

// ------------------------------------------------------------------ mechanism state
// rel  = pin position along the slider (cam coordinates), px = pin x in cam coordinates
// D    = drawer travel out of the closed (latched) position
const S = { rel: M.relLatch, px: -0.15, D: 0, label: 'closed · latched', trail: [] };
const inPath = [[4.75, 4.4], [3.4, 8.0], [-7.75, 17.3], [-7.75, 28.7]];
const outPath = [[4.75, 4.4], [7.0, 7.0], [7.1, 9.6], [4.26, 21.0], [4.26, 28.7]];
const along = (path, y) => {
  if (y <= path[0][1]) return path[0][0];
  // smooth (Catmull-Rom) through the same points: no sharp kinks as the pin follows the groove
  for (let i = 1; i < path.length; i++) if (y <= path[i][1]) {
    const p0 = path[Math.max(0, i - 2)][0], p1 = path[i - 1][0], p2 = path[i][0], p3 = path[Math.min(path.length - 1, i + 1)][0];
    const t = (y - path[i - 1][1]) / (path[i][1] - path[i - 1][1]);
    return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  }
  return path[path.length - 1][0];
};
const tipD = rel => M.tipProtrude(rel) - M.tipProtrude(M.relLatch);    // drawer travel while touching the sliders
const clamp01 = t => Math.max(0, Math.min(1, t));
const ease = t => t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
const springOut = t => 1 - Math.pow(1 - t, 3);

function applyState() {
  if (!LAY) return;
  R.tray.position.y = M.tipProtrude(M.relLatch) + S.D;
  const ys = M.pinCas[1] - S.rel;
  const Ls = M.springLen(S.rel);
  const defl = S.px - M.pinCas[0];
  for (const m of R.mech) {
    m.sl.position.y = ys;
    m.sp.scale.y = Ls / M.springFree;
    const g = m.dm.geometry, a = g.attributes.position.array, b = g.userData.base, span = M.pinY - M.footY1;
    for (let i = 0; i < a.length; i += 3) {
      const t = clamp01((b[i + 1] - M.footY1) / span);
      a[i] = b[i] + defl * t * t * (3 - t) / 2;
    }
    g.attributes.position.needsUpdate = true;   // the bend is gentle: keep the smooth normals
  }
  applyExplode();
  document.getElementById('st-state').textContent = S.label;
  document.getElementById('st-spring').textContent = `${Ls.toFixed(1)} / ${M.springFree.toFixed(1)} mm`;
  document.getElementById('st-flex').textContent = `${defl >= 0 ? '+' : ''}${defl.toFixed(1)} mm`;
  document.getElementById('cam-state').textContent = S.label.split(' · ')[0];
  S.trail.push([S.px, S.rel]); if (S.trail.length > 90) S.trail.shift();
  drawCam();
}

// ------------------------------------------------------------------ explode / x-ray
let explode = 0, explodeTarget = 0, ghost = true;
function applyExplode() {
  if (!LAY) return;
  const e = explode;
  R.frame.position.z = 55 * e;
  for (const m of R.mech) { m.g.position.z = -30 * e; m.dm.position.z = M.digitOff[2] + 22 * e; m.sl.position.z = M.sliderZ + 10 * e; m.lug.position.z = M.floorTop + 120 * e; }
  R.tray.position.z = LAY.zb - 70 * e;
  if (R.lid) R.lid.position.z = LAY.Hd - P.lidT + 30 * e;
  surfTop.position.z = LAY.Tf + 3 + 90 * e; surfBot.position.z = -3 - 110 * e;
}
function setGhost(on) {
  clearHover(); dropGlowNow();
  ghost = on;
  matFrame.transparent = on; matFrame.opacity = on ? 0.22 : 1; matFrame.depthWrite = !on;
  matCas.transparent = on; matCas.opacity = on ? 0.4 : 1; matCas.depthWrite = !on;
  matFrame.needsUpdate = matCas.needsUpdate = true;
  document.getElementById('b-ghost').classList.toggle('on', on);
}

// ------------------------------------------------------------------ sound
let actx = null, soundOn = true;
function ac() { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); return actx; }
// short, dry plastic "tick": a ~2 ms broadband transient plus a tiny high resonance that dies in ~15 ms.
// No low thump, no spring sweep.
function tickSound(gain = 0.5, pitch = 3600, delay = 0) {
  if (!soundOn) return; const a = ac(), t = a.currentTime + delay;
  const len = Math.floor(a.sampleRate * 0.02), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (a.sampleRate * 0.0016));
  const src = a.createBufferSource(); src.buffer = buf;
  const hp = a.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1100;
  const pk = a.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = pitch; pk.Q.value = 5; pk.gain.value = 16;
  const g = a.createGain(); g.gain.value = gain * 1.6;
  src.connect(hp).connect(pk).connect(g).connect(a.destination); src.start(t);
  // tiny plastic body resonance so the click has a "tock" of a snap, still well above a thump
  const o = a.createOscillator(), og = a.createGain(); o.type = 'triangle'; o.frequency.value = pitch * 0.55;
  og.gain.setValueAtTime(gain * 0.35, t); og.gain.exponentialRampToValueAtTime(1e-4, t + 0.022);
  o.connect(og).connect(a.destination); o.start(t); o.stop(t + 0.03);
}
const tickTick = (gain = 0.55, pitch = 3000, gap = 0.075) => { tickSound(gain, pitch); tickSound(gain * 0.85, pitch * 1.15, gap); };

// ------------------------------------------------------------------ motion sequencer
let queue = [], cur = null, demo = false;
const phase = (dur, fn, onStart) => ({ dur, fn, onStart });
const busy = () => !!cur || queue.length > 0;

function mode() {
  if (Math.abs(S.rel - M.relLatch) < 0.05 && Math.abs(S.D) < 0.05) return 'latched';
  if (Math.abs(S.rel - M.relOut) < 0.05) return S.D > tipD(M.relOut) + 1 ? 'open' : 'popped';
  return 'moving';
}

const bez = (a, b, c, d, t) => { const u = 1 - t; return [0, 1].map(k => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]); };
function seqRelease() {        // push a latched drawer: overtravel, unlatch, spring pops it out
  const r0 = S.rel;
  // pin leaves the latch pocket on one smooth Bezier: up, then round onto the release side
  const rel0 = [-0.15, r0], rel1 = [-0.15, 27.6], rel2 = [3.0, M.relOver], rel3 = [M.pinCas[0], M.relOver];
  queue.push(phase(380, t => {
    const [px, r] = bez(rel0, rel1, rel2, rel3, ease(t));
    S.rel = r; S.px = px; S.D = tipD(r); S.label = 'pressing';
  }));
  queue.push(phase(110, () => {}, () => tickTick(0.5, 3400)));        // unlatch: tick tick
  queue.push(phase(300, t => {
    const r = M.relOver + (M.relOut - M.relOver) * springOut(t);
    S.rel = r; S.px = along(outPath, r); S.D = tipD(r); S.label = 'spring pops out';
  }));
  queue.push(phase(10, () => { S.label = 'popped · ready to pull'; }, () => tickSound(0.35, 2600)));   // slider reaches its stop
}
function seqPull() {
  const D0 = S.D, D1 = Math.max(tipD(M.relOut) + 10, LAY.Ltray * 0.72);
  queue.push(phase(1100, t => { S.D = D0 + (D1 - D0) * ease(t); S.label = 'pulling out'; }));
  queue.push(phase(10, () => { S.label = 'open'; }));
}
function seqClose() {          // push an open drawer home: contact, compress, latch click, settle
  const D0 = S.D, Dc = tipD(M.relOut);
  if (D0 > Dc + 0.01) queue.push(phase(Math.min(1100, 200 + (D0 - Dc) * 6), t => { S.D = D0 + (Dc - D0) * ease(t); S.label = 'pushing in'; }));
  queue.push(phase(700, t => {
    const r = M.relOut + (M.relOver - M.relOut) * ease(t);
    S.rel = r; S.px = along(inPath, r); S.D = tipD(r); S.label = 'compressing spring';
  }, () => tickSound(0.15, 2200)));                                                      // bar meets the sliders
  // over the tooth and down into the latch pocket on one smooth Bezier (no sideways jump)
  const c0 = [-7.75, M.relOver], c1 = [-4.6, M.relOver], c2 = [-0.15, 27.3], c3 = [-0.15, M.relLatch];
  queue.push(phase(330, t => {
    const [px, r] = bez(c0, c1, c2, c3, springOut(t));
    S.rel = r; S.px = px; S.D = tipD(r); S.label = 'catching';
  }, () => tickTick(0.8, 3000)));                                                      // goes in: tick-tick
  queue.push(phase(10, () => { S.rel = M.relLatch; S.px = -0.15; S.D = 0; S.label = 'closed · latched'; }));
}
function push() {
  if (busy()) return;
  const m = mode();
  if (m === 'latched') seqRelease();
  else if (m === 'popped' || m === 'open') seqClose();
}
function pull() {
  if (busy()) return;
  const m = mode();
  if (m === 'popped') seqPull();
  else if (m === 'open') seqClose();
  else if (m === 'latched') { seqRelease(); seqPull(); }
}
function demoStep() {
  if (!demo || busy()) return;
  const m = mode();
  if (m === 'latched') { queue.push(phase(900, () => {})); seqRelease(); queue.push(phase(500, () => {})); seqPull(); queue.push(phase(1100, () => {})); }
  else if (m === 'popped') seqPull();
  else if (m === 'open') seqClose();
}

let last = performance.now();
function tick(now) {
  const dt = Math.min(250, now - last); last = now;
  grid.visible = camera.position.y > grid.position.y + 1;   // looking up from underneath: no grid in front of the model
  if (!cur && queue.length) { cur = queue.shift(); cur.t = 0; cur.onStart && cur.onStart(); }
  if (cur) {
    cur.t += dt; const t = clamp01(cur.t / cur.dur); cur.fn(t); applyState();
    if (t >= 1) cur = null;
  } else demoStep();
  if (Math.abs(explode - explodeTarget) > 1e-3) { explode += (explodeTarget - explode) * Math.min(1, dt / 120); applyExplode(); }
  stepLayout(now); stepGlow(dt);
  if (camTween) { camTween.t = Math.min(1, camTween.t + dt / 1100); const k = ease(camTween.t);
    camera.position.lerpVectors(camTween.p0, camTween.p1, k); controls.target.lerpVectors(camTween.t0, camTween.t1, k); if (camTween.t >= 1) camTween = null; }
  controls.update();
  updateCallout();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
  requestAnimationFrame(tick);
}

// ------------------------------------------------------------------ cam inset (2D)
const cc = document.getElementById('camc'), cx = cc.getContext('2d');
let camTris = null;
fetch('./mech_original.json').then(r => r.json()).then(({ slider: { v, t } }) => {
  const out = [];
  for (let k = 0; k < t.length; k += 3) {
    const p = [t[k], t[k + 1], t[k + 2]].map(i => [v[3 * i], v[3 * i + 1], v[3 * i + 2]]);
    const nz = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]);
    if (nz <= 1e-6) continue;                                   // only faces looking at the cam side
    const z = (p[0][2] + p[1][2] + p[2][2]) / 3, k01 = Math.max(0, Math.min(1, (z + 0.7) / 3.2));
    const c = Math.round(16 + k01 * 30);                        // floor #101317 → top #2e333b
    out.push([p.map(q => [q[0], q[1]]), `rgb(${c},${c + 3},${c + 7})`, z]);
  }
  out.sort((a, b) => a[2] - b[2]);                              // low first, top face painted last
  camTris = out; drawCam();
}).catch(() => {});
function drawCam() {
  const w = cc.width, h = cc.height, s = 14.5, ox = w / 2, oy = h - 46;
  const X = x => ox + x * s, Y = y => oy - (y - 2) * s;
  cx.clearRect(0, 0, w, h);
  if (camTris) {
    // your original slider, seen from the cam side: every up-facing triangle, shaded by height
    // (top face light, groove floor dark), so the groove is exactly the printed one
    cx.fillStyle = '#101317'; cx.fillRect(X(-11), Y(30.8), 22 * s, 30 * s);
    for (const [pts, col] of camTris) {
      cx.beginPath(); pts.forEach(([x, y], i) => i ? cx.lineTo(X(x), Y(y)) : cx.moveTo(X(x), Y(y))); cx.closePath();
      cx.fillStyle = cx.strokeStyle = col; cx.lineWidth = 1; cx.fill(); cx.stroke();
    }
  } else {
    const poly = P2 => { cx.beginPath(); P2.forEach(([x, y], i) => i ? cx.lineTo(X(x), Y(y)) : cx.moveTo(X(x), Y(y))); cx.closePath(); };
    cx.fillStyle = '#2a2f37'; cx.fillRect(X(-11), Y(30.8), 22 * s, 30 * s);
    cx.fillStyle = '#101317'; poly(M.camOuter); cx.fill();
    cx.fillStyle = '#2a2f37'; poly(M.camIsland); cx.fill();
  }
  // trail
  cx.strokeStyle = 'rgba(255,181,71,.55)'; cx.lineWidth = 3; cx.beginPath();
  // trail drawn as a smooth curve through the midpoints
  const tr = S.trail;
  if (tr.length > 1) {
    cx.moveTo(X(tr[0][0]), Y(tr[0][1]));
    for (let i = 1; i < tr.length - 1; i++) cx.quadraticCurveTo(X(tr[i][0]), Y(tr[i][1]), (X(tr[i][0]) + X(tr[i + 1][0])) / 2, (Y(tr[i][1]) + Y(tr[i + 1][1])) / 2);
    cx.lineTo(X(tr[tr.length - 1][0]), Y(tr[tr.length - 1][1]));
  }
  cx.lineJoin = 'round'; cx.lineCap = 'round'; cx.stroke();
  // finger rod direction hint
  cx.strokeStyle = 'rgba(90,209,255,.5)'; cx.lineWidth = 3; cx.setLineDash([6, 6]);
  cx.beginPath(); cx.moveTo(X(M.pinCas[0]), h); cx.lineTo(X(S.px), Y(S.rel)); cx.stroke(); cx.setLineDash([]);
  // pin
  cx.fillStyle = '#ffb547'; cx.beginPath(); cx.arc(X(S.px), Y(S.rel), M.pinR * s, 0, 7); cx.fill();
  cx.fillStyle = '#8a93a3'; cx.font = '20px JetBrains Mono, monospace';
  cx.fillText('pin', X(S.px) + 26, Y(S.rel) + 7);
  cx.fillText('← spring side', 10, h - 10);
}

// ------------------------------------------------------------------ camera presets
let firstFrame = true;
function frameCamera(force) {
  if (!LAY || (!force && !firstFrame)) return; firstFrame = false;
  view('iso');
}
function view(v) {
  const L = LAY, size = Math.max(L.Wf, L.Lf) * 1.9;
  // model (x, y, z) shows as three (x, z, -y): the drawer pulls out toward -z
  grid.position.y = -160;
  const tgt = new THREE.Vector3(0, L.Tf / 2, L.Lf / 2 - 40);
  const rel = { iso: [0.8, -0.42, -1.0], under: [0.2, -1.3, -0.35], top: [0.001, 1.6, 0.001] }[v];
  if (rel) camera.position.set(tgt.x + rel[0] * size, tgt.y + rel[1] * size, tgt.z + rel[2] * size);
  if (v === 'mech') { tgt.set(L.xc, L.Tf / 2, 40); camera.position.set(L.xc + 70, 150, -95); }
  controls.target.copy(tgt); camera.lookAt(tgt);
  if (v === 'top' || v === 'mech') setGhost(true);
}

// ------------------------------------------------------------------ build worker
let worker = null, jobId = 0, builds = 0;
const hqWait = new Map(); let hqId = 1e6;
// downloads are rebuilt at 3× curve resolution (smoother holes, countersinks, rounds) before saving
function buildHQ() {
  return new Promise((ok, no) => { const id = ++hqId; hqWait.set(id, { ok, no }); worker.postMessage({ id, hq: true, params: { ...P } }); });
}
async function withHQ(fn) {
  const busy = document.getElementById('busy'), was = busy.textContent;
  busy.textContent = 'building high-quality print files…'; busy.style.display = 'grid';
  try { await fn(await buildHQ()); } catch (e) { console.error(e); }
  busy.style.display = 'none'; busy.textContent = was;
}
function spawn() {
  worker = new Worker('./build.worker.js', { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.progress) return;
    if (data.hq) { const w = hqWait.get(data.id); hqWait.delete(data.id); if (w) data.error ? w.no(data.error) : w.ok(data.meshes); return; }
    document.getElementById('busy').style.display = 'none';
    if (data.error) { console.error(data.error); document.getElementById('busy').style.display = 'grid'; document.getElementById('busy').textContent = 'build error — see console'; return; }
    if (data.id !== jobId) return;
    rebuildScene(data.meshes, data.layout);
    if (++builds % 25 === 0 && !hqWait.size) { worker.terminate(); spawn(); }   // drop the WASM heap now and then
  };
}
spawn();
let deb = 0;
function changed() {
  try { localStorage.setItem('sdf-params-v5', JSON.stringify(P)); } catch {}
  showStats();
  clearTimeout(deb);
  deb = setTimeout(() => { document.getElementById('busy').style.display = 'grid'; worker.postMessage({ id: ++jobId, params: { ...P } }); }, 120);
}

function showStats() {
  const L = layout(P), bed = 256;
  const f = v => v.toFixed(1);
  // whole-unit outside size, next to the inside sliders
  const fullW = Math.max(L.Wf, L.Wt), fullD = L.setback + L.Lf + L.hangOut;
  const put = (k, t) => { const e = document.getElementById('full-' + k); if (e) e.textContent = t; };
  put('W', `· full ${f(fullW)}`); put('L', `· full ${f(fullD)}`); put('H', `· full ${f(L.Tf)}`);
  const over = Math.max(L.Wf, L.Lf) > bed || Math.hypot(L.Ltray + P.tbarT, L.Wt) > bed * Math.SQRT2 || Math.min(L.Ltray + P.tbarT, L.Wt) > bed;
  document.getElementById('stats').innerHTML =
    `drawer inside &nbsp; <span>${f(P.W)} × ${f(P.L)} × ${f(P.H)}</span><br>` +
    `drawer outer &nbsp;&nbsp; <span>${f(L.Wd)} × ${f(L.Ltray + P.tbarT)} × ${f(L.Hd)}</span><br>` +
    `housing &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; <span>${f(L.Wf)} × ${f(L.Lf)} × ${f(L.Tf)}</span><br>` +
    `front bar &nbsp;&nbsp;&nbsp;&nbsp; <span>${f(L.Wt)} × ${f(L.barH)}</span> tall <span style="color:var(--mute)">(min ${f(L.WtMin)})</span><br>` +
    (L.cheekOn ? `side cheeks &nbsp;&nbsp; <span>${f(L.cheekW)}</span> each, ${f(P.cheekGap)} gap<br>` : '') +
    (L.strip > P.strip + 0.01 ? `<span style="color:var(--mute)">screw strips packed to ${f(L.strip)} (countersink + 1.5 mm walls)</span><br>` : '') +
    `gap to surfaces <span>${f(L.Tf - L.barZ1)} top · ${f(L.zb)} bottom</span><br>` +
    ((web => web < 1.2 ? `<span class="warn">⚠ only ${f(web)} mm between screw head and cassette pocket: widen the strip</span><br>`
      : `screw head → pocket <span>${f(web)} mm</span> solid<br>`)(L.screwIn - (P.csFace === 'skin' ? P.screwD / 2 + 1.05 : P.headD / 2 + 0.2))) +
    `sandwich gap &nbsp;&nbsp; <span>${f(L.Tf)} mm</span> between your parts<br>` +
    (L.hangOut > 0 ? `drawer hangs out <span>${f(L.hangOut)} mm</span> behind the housing<br>` : '') +
    (P.hang > 0 && L.Lf <= L.LfMin + 0.01 ? `<span style="color:var(--mute)">housing can't go shorter than ${f(L.LfMin)} (spring cassette)</span><br>` : '') +
    `<b style="color:var(--acc)">set the housing front <span>${f(L.setback)} mm</span> back from your edge</b><br>` +
    `<span style="color:var(--mute)">→ closed: bar face flush with the edge · popped: sticks out <span>${f(L.popStroke)} mm</span> to grab</span><br>` +
    (L.Tf > L.bayTop + P.skin + 0.05 ? `<span style="color:var(--mute)">housing held at ${f(L.Tf)} by the mechanism (min 10.2)</span><br>` : '') +
    (over ? `<span class="warn">⚠ a part exceeds a 256 mm bed</span>` : `<span style="color:var(--ok)">✓ every part fits a 256 mm bed</span>`);
}

// ------------------------------------------------------------------ export
// print orientation: z from 0, centred on x/y
function orient(m, flip, name) {
  const pos = Float32Array.from(m.pos), idx = Uint32Array.from(m.idx);
  if (flip) for (let i = 0; i < pos.length; i += 3) { pos[i + 1] = -pos[i + 1]; pos[i + 2] = -pos[i + 2]; }   // 180° about X
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
  const c = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, mn[2]];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) pos[i + k] -= c[k];
  return { name, mesh: { pos, idx }, w: mx[0] - mn[0], d: mx[1] - mn[1] };
}
// slicer settings carried inside the 3MF: 0.12 mm layers, 15% gyroid where it's just bulk,
// extra walls / denser infill where parts wear or flex (rails, cam, springs, screw clamping)
const CFG = {
  housing: { layer: 0.12, walls: 3, infill: 15, shells: 5 },
  drawer: { layer: 0.12, walls: 3, infill: 15, shells: 5 },
  lid: { layer: 0.12, walls: 3, infill: 15, shells: 5 },
  cassette: { layer: 0.12, walls: 4, infill: 40, shells: 6 },
  lug: { layer: 0.12, walls: 4, infill: 100 },
  petg: { layer: 0.12, walls: 4, infill: 100 },
};
const cfgOf = file => file.startsWith('cassette') ? CFG.cassette : file.startsWith('lock_lug') ? CFG.lug : file.endsWith('PETG') ? CFG.petg : CFG[file];
function printParts(m = MESH) {
  const out = [];
  out.push({ ...orient(m.frame, true, 'Housing (PLA)'), file: 'housing', mat: 'pla' });
  out.push({ ...orient(m.tray, false, 'Drawer (PLA)'), file: 'drawer', mat: 'pla' });
  if (P.lid && m.lid) out.push({ ...orient(m.lid, false, 'Lid (PLA)'), file: 'lid', mat: 'pla' });
  out.push({ ...orient(m.cassette, false, 'Cassette A (PLA)'), file: 'cassette_A', mat: 'pla' });
  out.push({ ...orient(m.cassetteB, false, 'Cassette B (PLA)'), file: 'cassette_B', mat: 'pla' });
  out.push({ ...orient(m.sliderPrintA, false, 'Spring slider A (PETG)'), file: 'spring_slider_A_PETG', mat: 'petg' });
  out.push({ ...orient(m.sliderPrintB, false, 'Spring slider B (PETG)'), file: 'spring_slider_B_PETG', mat: 'petg' });
  out.push({ ...orient(m.digit, true, 'Finger clip A (PETG)'), file: 'finger_clip_A_PETG', mat: 'petg' });
  out.push({ ...orient(m.digitB, true, 'Finger clip B (PETG)'), file: 'finger_clip_B_PETG', mat: 'petg' });
  out.push({ ...orient(m.lugTree || m.lockPin, false, 'Lock lugs A + B, on a snap-off frame (PLA)'), file: 'lock_lugs', mat: 'pla' });
  for (const p of out) p.cfg = cfgOf(p.file);
  return out;
}
function pack(parts) {       // simple shelf packing on a 256 plate, 6 mm gaps
  const bed = 256, gap = 6; let x = 0, y = 0, rowH = 0;
  const sorted = parts.slice().sort((a, b) => b.d - a.d);
  for (const p of sorted) {
    if (x > 0 && x + p.w > bed) { x = 0; y += rowH + gap; rowH = 0; }
    p.x = x + p.w / 2; p.y = y + p.d / 2; x += p.w + gap; rowH = Math.max(rowH, p.d);
  }
  return sorted;
}
const tag = () => `${P.W}x${P.L}x${P.H}`;
function exportSet(filter, label) {
  if (!MESH) return;
  withHQ(hq => { const parts = pack(printParts(hq).filter(filter)); download(threeMF(parts, `Secret Drawer ${tag()} ${label}`), `secret_drawer_${tag()}_${label}.3mf`); });
}
// one STL for a whole plate: every part moved to its spot on the plate
function plateSTL(parts) {
  let nv = 0, nt = 0; for (const p of parts) { nv += p.mesh.pos.length; nt += p.mesh.idx.length; }
  const pos = new Float32Array(nv), idx = new Uint32Array(nt); let ov = 0, ot = 0;
  for (const p of parts) {
    const s = p.mesh.pos, b = ov / 3;
    for (let i = 0; i < s.length; i += 3) { pos[ov + i] = s[i] + p.x; pos[ov + i + 1] = s[i + 1] + p.y; pos[ov + i + 2] = s[i + 2]; }
    for (let i = 0; i < p.mesh.idx.length; i++) idx[ot + i] = p.mesh.idx[i] + b;
    ov += s.length; ot += p.mesh.idx.length;
  }
  return stl({ pos, idx });
}

// ------------------------------------------------------------------ print layout: explode, then the parts fly onto 4 print plates
const BED = 256;                                   // 256 × 256 print plate (A1 / P1 / X1 size)
const layoutG = new THREE.Group(); layoutG.rotation.x = -Math.PI / 2; layoutG.position.y = -150; layoutG.visible = false; scene.add(layoutG);
function plateTexture(n) {
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
  x.fillStyle = '#25282e'; x.fillRect(0, 0, 512, 512);
  x.strokeStyle = 'rgba(255,255,255,.06)'; x.lineWidth = 1;
  for (let i = 0; i <= 512; i += 512 / 8) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(512, i); x.stroke(); }
  x.strokeStyle = 'rgba(255,181,71,.5)'; x.lineWidth = 4; x.strokeRect(2, 2, 508, 508);
  x.fillStyle = 'rgba(255,255,255,.08)'; x.font = '800 120px Inter, sans-serif'; x.textAlign = 'center'; x.fillText(n, 256, 300);
  x.font = '600 18px Inter, sans-serif'; x.fillStyle = 'rgba(255,255,255,.25)'; x.fillText('Print plate · 256 × 256', 256, 490);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const matPLAsolid = new THREE.MeshStandardMaterial({ color: 0xeeebe4, roughness: 0.55 });
let layoutOn = false, layoutT0 = 0, layoutItems = [], camTween = null, layoutTimer = 0;
function sourceOf(file) {           // the assembled object a print part comes from (for the fly-out start)
  const A = R.mech.find(m => m.side > 0), B = R.mech.find(m => m.side < 0);
  return { housing: R.frame, drawer: R.tray, lid: R.lid, cassette_A: A.cas, cassette_B: B.cas, spring_slider_A_PETG: A.sl, spring_slider_B_PETG: B.sl,
    finger_clip_A_PETG: A.dm, finger_clip_B_PETG: B.dm, lock_lugs: A.lug }[file];
}
const FLIP = new Set(['housing', 'finger_clip_A_PETG', 'finger_clip_B_PETG']);
function clearLayout() {
  layoutG.traverse(o => { if (o.element) o.element.remove(); });
  layoutG.clear(); layoutItems = [];
}
// plates: what prints together. PETG all on one plate (swap filament once), PLA grouped round the drawer.
function platePlan(meshes = MESH) {
  const all = printParts(meshes), by = f => all.find(p => p.file === f);
  const plates = [
    { name: 'Housing', mat: 'pla', parts: [by('housing')] },
    { name: 'Drawer + cassettes + lugs', mat: 'pla', key: 'drawer', parts: [by('drawer'), by('cassette_A'), by('cassette_B'), by('lock_lugs')] },
    { name: 'Lid', mat: 'pla', parts: [by('lid')] },
    { name: 'PETG parts', mat: 'petg', warn: 'Springs + finger clips. Do not print in PLA', parts: [by('spring_slider_A_PETG'), by('spring_slider_B_PETG'), by('finger_clip_A_PETG'), by('finger_clip_B_PETG')] },
  ];
  return plates.map(pl => ({ ...pl, parts: pl.parts.filter(Boolean) })).filter(pl => pl.parts.length).map(pl => {
    // plate 2: a cassette either side of the drawer, the lug frame under cassette A; anything else is shelf-packed
    let parts = null;
    if (pl.key === 'drawer') {
      // nestled: the cassettes sit right beside the drawer body (3 mm gap), tucked under the wide front bar,
      // so the nozzle travels as little as possible between parts
      const [d, ca, cb, lg] = pl.parts, gp = 3, L = LAY || layout(P);
      const body = L.Wd / 2 + L.ridge, bar = P.tbarT;
      const x = body + gp + ca.w / 2, yTop = d.d / 2 - bar - gp;
      const need = Math.max(d.w, 2 * (x + ca.w / 2)), deep = bar + gp + ca.d + (lg ? gp + lg.d : 0);
      if (d && ca && cb && need <= BED - 4 && deep <= d.d && d.d <= BED - 4) {
        d.x = 0; d.y = 0;
        ca.x = -x; cb.x = x; ca.y = cb.y = yTop - ca.d / 2;
        if (lg) { lg.x = -(body + gp + lg.w / 2); lg.y = ca.y - ca.d / 2 - gp - lg.d / 2; }   // hugging the drawer body too
        parts = pl.parts;
      }
    }
    parts = parts || pack(pl.parts);                 // in bed coords, then centred on the plate
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of parts) { x0 = Math.min(x0, p.x - p.w / 2); x1 = Math.max(x1, p.x + p.w / 2); y0 = Math.min(y0, p.y - p.d / 2); y1 = Math.max(y1, p.y + p.d / 2); }
    const ox = BED / 2 - (x0 + x1) / 2, oy = BED / 2 - (y0 + y1) / 2;
    for (const p of parts) { p.x += ox; p.y += oy; }
    return { ...pl, parts, fits: x1 - x0 <= BED - 4 && y1 - y0 <= BED - 4 };
  });
}
function buildLayout() {
  clearLayout();
  const plates = platePlan(), cols = 2, rows = Math.ceil(plates.length / cols), pitch = BED + 70;
  layoutG.updateMatrixWorld(true);
  let k = 0;
  plates.forEach((pl, i) => {
    const cx = (i % cols - (cols - 1) / 2) * pitch, cy = ((rows - 1) / 2 - Math.floor(i / cols)) * pitch, n = i + 1;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(BED, BED, 3), [plateEdge, plateEdge, plateEdge, plateEdge, new THREE.MeshStandardMaterial({ map: plateTexture(n), roughness: 0.85 }), plateUnder]);   // top: opaque print surface, bottom: smoked window
    plate.position.set(cx, cy, -1.5); plate.receiveShadow = true; layoutG.add(plate);
    let H = 0;
    for (const p of pl.parts) {
      let h = 0; for (let j = 2; j < p.mesh.pos.length; j += 3) h = Math.max(h, p.mesh.pos[j]);
      H = Math.max(H, h);
      const m = mesh(flat(geo(p.mesh)), p.mat === 'petg' ? matPETG : matPLAsolid, `${p.name}: plate ${n} · ${p.w.toFixed(0)} × ${p.d.toFixed(0)} × ${h.toFixed(1)} mm`);
      const src = sourceOf(p.file), c = new THREE.Vector3();          // start where the exploded part is now
      if (src) { new THREE.Box3().setFromObject(src).getCenter(c); layoutG.worldToLocal(c); }
      const flip = FLIP.has(p.file);
      const start = c.clone().add(new THREE.Vector3(0, 0, flip ? h / 2 : -h / 2));
      m.position.copy(start); m.rotation.x = flip ? Math.PI : 0; m.visible = false; layoutG.add(m);
      layoutItems.push({ m, start, end: new THREE.Vector3(cx + p.x - BED / 2, cy + p.y - BED / 2, 0), rx: m.rotation.x, delay: k++ * 160 });
    }
    const d = document.createElement('div'); d.className = 'plate-tag' + (pl.mat === 'petg' ? ' petg' : ''); d.style.opacity = 0;
    d.innerHTML = `<span class="n">${n}</span>${pl.name} <span class="mat ${pl.mat}">${pl.mat.toUpperCase()}</span>` +
      `<button data-f="3mf" title="${pl.parts.length} part${pl.parts.length > 1 ? 's' : ''} · up to ${H.toFixed(1)} mm tall · settings included">⬇ 3MF</button><button data-f="stl" title="one STL with the parts in place">⬇ STL</button>` +
      (pl.warn ? `<div class="warn">${pl.warn}</div>` : '') + (pl.fits ? '' : `<div class="warn">too big for one 256 mm plate at this size</div>`);
    const fname = `secret_drawer_${tag()}_plate${n}_${pl.mat.toUpperCase()}`;
    for (const btn of d.querySelectorAll('button')) btn.onclick = () => withHQ(hq => {
      const P2 = platePlan(hq)[i];
      if (btn.dataset.f === 'stl') download(plateSTL(P2.parts), fname + '.stl');
      else download(threeMF(P2.parts, `Secret Drawer ${tag()} plate ${n}`), fname + '.3mf');
    });
    const lab = new CSS2DObject(d); lab.position.set(cx, cy + BED / 2 + 22, 0); layoutG.add(lab);
    layoutItems.push({ lab, d, delay: (k - 1) * 160 });
  });
}
const plateEdge = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.9 });
// underside of each plate: a dark smoked window, so from below you look up through it at the parts
const plateUnder = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.6, transparent: true, opacity: 0.28, depthWrite: false });
function stepLayout(now) {
  if (!layoutOn || !layoutItems.length) return;
  for (const it of layoutItems) {
    const t = clamp01((now - layoutT0 - it.delay) / 950), k = ease(t);
    if (!it.m) { it.d.style.opacity = t >= 1 ? 1 : 0; it.lab.visible = true; continue; }
    it.m.visible = true;
    it.m.position.lerpVectors(it.start, it.end, k); it.m.position.z += Math.sin(Math.PI * k) * 90;
    it.m.rotation.x = it.rx * (1 - k);
  }
}
function tweenCam(pos, tgt) { camTween = { t: 0, p0: camera.position.clone(), p1: pos, t0: controls.target.clone(), t1: tgt }; }
function setLayout(on) {
  clearTimeout(layoutTimer); clearHover();
  layoutOn = on; document.getElementById('b-layout').classList.toggle('on', on);
  if (on) {
    demo = false; const bd = document.getElementById('b-demo'); bd.classList.remove('on'); bd.textContent = '▶ Demo loop';
    explodeTarget = 1; document.getElementById('b-explode').classList.add('on');
    layoutTimer = setTimeout(() => {              // once the explode has opened up, send the parts out one by one
      if (!layoutOn || !MESH) return;
      buildLayout(); world.updateMatrixWorld(true);
      layoutG.visible = true; layoutT0 = performance.now();
      setTimeout(() => { if (layoutOn) world.visible = false; }, 150);
      // fit the 2 × 2 plate grid plus the tags
      const tf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), gw = (BED + 70) * 2, gh = (BED + 70) * 2 + 60;
      const dist = 1.08 * Math.max(gh / (2 * tf), gw / (2 * tf * camera.aspect));
      const dir = new THREE.Vector3(0, 0.8, 0.6).normalize();
      tweenCam(new THREE.Vector3(0, -150, 60).addScaledVector(dir, dist), new THREE.Vector3(0, -150, 60));
    }, 750);
  } else {
    world.visible = true; layoutG.visible = false; layoutG.traverse(o => { if (o.isCSS2DObject) o.visible = false; });
    clearLayout();
    explodeTarget = 0; document.getElementById('b-explode').classList.remove('on');
    const p0 = camera.position.clone(), t0 = controls.target.clone();
    view('iso'); const p = camera.position.clone(), t = controls.target.clone(); camera.position.copy(p0); controls.target.copy(t0); tweenCam(p, t);
  }
}

// ------------------------------------------------------------------ wiring
buildUI(); showStats(); setGhost(true);
document.getElementById('b-push').onclick = () => { ac(); push(); };
document.getElementById('b-pull').onclick = () => { ac(); pull(); };
document.getElementById('b-demo').onclick = e => { ac(); demo = !demo; e.target.classList.toggle('on', demo); e.target.textContent = demo ? '■ Stop demo' : '▶ Demo loop'; };
document.getElementById('b-ghost').onclick = () => setGhost(!ghost);
document.getElementById('b-explode').onclick = e => { explodeTarget = explodeTarget ? 0 : 1; e.target.classList.toggle('on', !!explodeTarget); };
document.getElementById('b-labels').onclick = e => { showTips = !showTips; e.target.classList.toggle('on', showTips); e.target.textContent = 'Hover part names: ' + (showTips ? 'on' : 'off'); clearHover(); };
document.getElementById('b-layout').onclick = () => setLayout(!layoutOn);
document.getElementById('b-dims').onclick = e => { showDims = !showDims; setDims(); e.target.classList.toggle('on', showDims); };
document.getElementById('b-surf').onclick = e => { showSurf = !showSurf; surfTop.visible = surfBot.visible = showSurf; e.target.classList.toggle('on', showSurf); };
document.getElementById('b-sound').onclick = e => { soundOn = !soundOn; e.target.classList.toggle('on', soundOn); e.target.textContent = soundOn ? '🔊 Clicks on' : '🔇 Clicks off'; if (soundOn) { ac(); tickTick(0.6); } };
// Only camera buttons carry data-v. Including every button in #views used to overwrite the
// Text labels toggle above, making it look clickable while silently calling view(undefined).
document.querySelectorAll('#views button[data-v]').forEach(b => b.onclick = () => view(b.dataset.v));
document.getElementById('dl-all').onclick = () => exportSet(() => true, 'all');
document.getElementById('dl-pla').onclick = () => exportSet(p => p.mat === 'pla', 'PLA');
document.getElementById('dl-petg').onclick = () => exportSet(p => p.mat === 'petg', 'PETG');
const stlBox = document.getElementById('dl-stl');
for (const [file, label] of [['housing', 'Housing'], ['drawer', 'Drawer'], ['lid', 'Lid'], ['cassette_A', 'Cassette A'], ['cassette_B', 'Cassette B'],
  ['spring_slider_A_PETG', 'Spring A · PETG'], ['spring_slider_B_PETG', 'Spring B · PETG'], ['finger_clip_A_PETG', 'Finger A · PETG'], ['finger_clip_B_PETG', 'Finger B · PETG'], ['lock_lugs', 'Lock lugs (both, snap-off frame)']]) {
  const b = document.createElement('button'); b.textContent = '⬇ ' + label;
  b.onclick = () => MESH && withHQ(hq => { const p = printParts(hq).find(q => q.file === file); if (p) download(stl(p.mesh), `secret_drawer_${tag()}_${file}.stl`); });
  stlBox.appendChild(b);
}
// click the drawer front in the 3D view to push it
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let downAt = null;
canvas.addEventListener('pointerdown', e => downAt = [e.clientX, e.clientY]);
canvas.addEventListener('pointerup', e => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 4) return;
  const r = canvas.getBoundingClientRect();
  ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (R.tray && ray.intersectObject(R.tray, true).length) { ac(); push(); }
});
function resize() {
  const r = canvas.parentElement.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false); labelRenderer.setSize(r.width, r.height); camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
changed();
requestAnimationFrame(tick);
// ------------------------------------------------------------------ render bake (for the Blender render)
// exports the assembled model as GLB (undeformed, latched) + the exact motion per frame as JSON
async function bake(fps = 30) {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const snd = soundOn; soundOn = false; demo = false; queue = []; cur = null;
  Object.assign(S, { rel: M.relLatch, px: -0.15, D: 0, label: 'closed · latched' }); explode = explodeTarget = 0; applyState();
  // record a scripted cycle with the real sequencer
  const hold = ms => queue.push(phase(ms, () => {}));
  hold(700); seqRelease(); hold(600); seqPull(); hold(1100); seqClose(); hold(900);
  const dt = 1000 / fps, frames = [];
  const A = R.mech.find(m => m.side > 0);
  while (queue.length || cur) {
    if (!cur) { cur = queue.shift(); cur.t = 0; }
    cur.t += dt; const t = clamp01(cur.t / cur.dur); cur.fn(t); applyState();
    if (t >= 1) cur = null;
    frames.push({ tray: R.tray.position.y, slider: A.sl.position.y, spring: A.sp.scale.y, defl: S.px - M.pinCas[0], label: S.label });
  }
  soundOn = snd;
  // name the nodes, restore the finger to its undeformed shape for the export
  R.frame.name = 'housing'; R.tray.name = 'drawer_group'; R.tray.children[0].name = 'drawer'; if (R.lid) R.lid.name = 'lid';
  R.tray.children.forEach(o => { if (o.isGroup) o.name = 'cargo'; });
  for (const m of R.mech) {
    const s = m.side > 0 ? 'A' : 'B';
    m.g.name = 'mech' + s; m.cas.name = 'cassette' + s; m.sl.name = 'slider' + s + '_group'; m.sl.children[0].name = 'slider' + s;
    m.sp.name = 'spring' + s; m.dm.name = 'finger' + s; m.lug.name = 'lug' + s;
    m.dm.geometry.attributes.position.array.set(m.dm.geometry.userData.base); m.dm.geometry.attributes.position.needsUpdate = true;
  }
  Object.assign(S, { rel: M.relLatch, px: -0.15, D: 0 });
  const wasSurf = showSurf, wasDims = dims.visible; surfTop.visible = surfBot.visible = false; dims.visible = false;
  R.tray.position.y = M.tipProtrude(M.relLatch);
  for (const m of R.mech) { m.sl.position.y = M.pinCas[1] - M.relLatch; m.sp.scale.y = 1; }
  const glb = await new GLTFExporter().parseAsync(world, { binary: true, onlyVisible: true });
  surfTop.visible = surfBot.visible = wasSurf; dims.visible = wasDims; applyState();
  const meta = { fps, frames, M: { footY1: M.footY1, pinY: M.pinY, pinCas: M.pinCas, springFree: M.springFree, bodyY0: M.bodyY0 },
    L: { setback: LAY.setback, Tf: LAY.Tf, Wf: LAY.Wf, Lf: LAY.Lf, zb: LAY.zb }, P: { ...P } };
  await fetch('/api/save?name=render_drawer.glb', { method: 'POST', body: glb });
  await fetch('/api/save?name=render_motion.json', { method: 'POST', body: JSON.stringify(meta) });
  return { frames: frames.length, glbBytes: glb.byteLength };
}
window.__sdf = { P, S, M, layout, get MESH() { return MESH; }, printParts, platePlan, buildHQ, push, pull, bake };
