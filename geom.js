// Secret Drawer Forge — parametric geometry.
//
// Everything is in millimetres, Z up. The push-to-open mechanism (cam slider + zig-zag spring,
// finger clip, channel cassette) is measured 1:1 from the reference design and is NOT scaled:
// only the drawer, lid and the housing around it follow the parameters.
//
// Housing ("frame") coordinates: x centred, y = 0 at the front edge running back to -Lf,
// z = 0 at the open face, z = Tf at the top skin.

// ---------------------------------------------------------------- mechanism constants
export const M = {
  // slider (local: x centred, body y 2.256..62.256, z -2.5..2.5)
  sliderW: 22, sliderH: 5, bodyY0: 2.256, bodyY1: 62.256, chamfer: 1,
  grooveFloor: -0.7,
  camOuter: [[6.656, 5.912], [9.0, 8.256], [9.0, 28.256], [7.4, 29.856], [0.1, 29.856], [-1.5, 28.256], [-1.5, 26.256],
    [-2.5, 26.256], [-2.5, 28.256], [-4.1, 29.856], [-7.4, 29.856], [-9.0, 28.256], [-9.0, 15.285], [-6.266, 13.091],
    [3.5, 5.256], [3.5, 3.256], [6.0, 3.256], [6.0, 5.256]],
  camIsland: [[-6.281, 24.984], [-5.5, 26.256], [-5.0, 26.256], [-5.0, 23.756], [1.0, 23.756], [1.0, 26.255], [1.5, 26.255],
    [2.455, 22.435], [5.867, 8.793], [-6.5, 18.856], [-6.5, 24.629]],
  // spring: 18 struts, r 0.6 (1.2 mm), bends at x ±9.4, pitch 3.54, end bar 1.2 thick
  springR: 0.6, springX: 9.4, springPitch: 3.54, springFree: 64.512, springStruts: 18,
  // finger ("digit"): local foot centre (0,-29.125), pin centre (-1.75, 30.875)
  footS: 5.8, footY0: -32.025, footY1: -26.225, rodX0: -2.9, rodX1: -0.6, rodZ0: 0.5, rodZ1: 2.5,
  pinX: -1.75, pinY: 30.875, pinR: 1.15,
  // cassette (local: x centred, y -55..55, z 0..6.6, floor top z 1)
  casW: 25, casL: 110, casH: 6.6, floorTop: 1.0, chanWaist: 11.191, chanEdge: 10.191,
  stopY: -33.691, pocket: [3.009, 9.009, -41.091, -35.091], pocketZ: 3.6, casScrew: [-5, -47],
  // placement inside the cassette
  sliderZ: 3.5, digitOff: [6.009, -8.966, 6.1], pinCas: [4.259, 21.909],
  rodTop: 8.6, rodGapTop: 9.0,
  lockPin: [6, -50], lockS: 3.0,           // square lock lug through housing into the cassette end block
  // cam states (pin position in slider coords): rel = pin y
  relOut: 4.4, relLatch: 24.906, relOver: 28.7,
};
M.tipProtrude = rel => M.pinCas[1] - rel + M.bodyY1 - M.casL / 2;   // slider tip beyond the housing front
M.springLen = rel => (M.pinCas[1] - rel + M.bodyY0) - M.stopY;
M.stroke = M.relLatch - M.relOut;

export const DEFAULTS = {
  W: 93, L: 175, H: 8,                 // drawer interior
  wall: 2.0, floor: 1.5,
  lid: true, lidT: 1.5, thumb: 22,
  tbarT: 3, tbarExtra: -12,
  cheeks: true,                        // fixed side pieces on the housing continue the front face (CD-case look)
  cheekGap: 0.2,              // front bar: thickness, extra width per side beyond the housing
  skin: 1.6, sideClr: 0.3,
  mountClr: 0.5,                       // drawer + front bar clearance above the bottom surface
  barTopClr: 0.5,                      // front bar clearance below the top surface
  hang: 0,                             // shorten the housing: drawer hangs out the back by this much
  logo: true,                          // Milky logo debossed 0.3 mm into the underside of cassette A
  openBack: true,                      // no back wall: reach in from behind and push the drawer out if a spring ever fails
  reversible: true,                    // front bar = tray height, so the drawer slides in either way up
  strip: 9, screwD: 4, headD: 8, screws: 3, csFace: 'both',   // countersunk on both faces: mount either way up
  casScrew: true,                      // extra mounting screw through each cassette, behind the spring
  tol: 0.2,
};

// ---------------------------------------------------------------- derived layout
export function layout(p) {
  const L = {};
  L.Wd = p.W + 2 * p.wall;                          // tray outer width (without ridges)
  L.Ltray = p.L + p.wall;                           // tray length behind the front bar
  L.Hd = p.floor + p.H + (p.lid ? p.lidT : 0);      // tray height
  L.ridge = 1.0; L.ridgeBase = 4.0;                 // guide rail on the tray sides: 4 mm root, 2 mm top, 45° flanks
  L.groove = L.ridge + 0.3;
  L.gw = 3.8;                                       // guide wall between bay and cassette (room for the dovetail)
  L.dove = 0.9;                                     // cassette dovetail: 0.9 wider per side at the top than the bottom
  // screw strip, packed tight: the screw sits as close to the cassette pocket as the countersink allows
  // (1.5 mm wall left), and the outer edge 1.5 mm past the countersink rim
  const rS = p.screwD / 2 + 0.15, rH = p.headD / 2 + 0.2, csWall = 1.5;
  L.screwIn = p.csFace === 'skin' ? rS + 0.9 + csWall : rH + csWall;   // top-only heads sit over solid skin, above the pocket
  L.screwOut = (p.csFace === 'open' ? rS : rH) + csWall;
  L.strip = Math.max(p.strip, L.screwIn + L.screwOut);
  L.bw = L.Wd / 2 + p.sideClr;                      // half bay width
  L.casPocketW = M.casW + 0.3;
  L.xc = L.bw + L.gw + L.casPocketW / 2;            // cassette centre x
  L.Wf = 2 * (L.bw + L.gw + L.casPocketW + L.strip);
  L.sx = L.bw + L.gw + L.casPocketW + L.screwIn;      // screw row x (each side)
  L.zb = p.mountClr;                                // tray bottom above the open face
  L.bayTop = L.zb + L.Hd + 0.4;
  L.Tf = Math.max(M.rodGapTop + 1.2, L.bayTop + p.skin);
  // full length: tray back clears a 2 mm back wall at full overtravel (slider tip at its innermost).
  // Shortened ("hang" > 0): no back wall, the drawer runs out of the back of the housing.
  const over = M.tipProtrude(M.relOver);
  L.LfMin = M.casL + 2;
  L.LfOpen = L.Ltray - over + 1.0;                  // housing length that just encloses the drawer
  if (p.hang > 0) { L.backWall = 0; L.Lf = Math.max(L.LfMin, L.LfOpen - p.hang); }
  else if (p.openBack) { L.backWall = 0; L.Lf = Math.max(L.LfMin, L.LfOpen); }   // open back, drawer 1 mm inside at full push
  else { L.backWall = 2; L.Lf = Math.max(L.LfMin, L.LfOpen + 2); }
  L.hangOut = Math.max(0, L.LfOpen - L.Lf);         // how far the closed drawer sticks out the back
  // front bar fills the height between the two mounting surfaces, minus clearances
  // never narrower than the two spring sliders it rests on (+2 mm each side)
  L.WtMin = 2 * (L.xc + M.sliderW / 2 + 2);
  L.Wt = Math.max(L.WtMin, L.Wf + 2 * p.tbarExtra);
  // fixed cheeks: the housing's front corners grow forward to the closed bar's face, 0.2 mm beside
  // its ends, and wrap round the housing sides. Need ≥ 4 mm each, so they cap the bar width.
  L.cheekW = p.cheeks ? (L.Wf - L.Wt) / 2 - p.cheekGap : 0;
  if (p.cheeks && L.cheekW < 4) { L.Wt = Math.max(L.WtMin, L.Wf - 2 * (4 + p.cheekGap)); L.cheekW = (L.Wf - L.Wt) / 2 - p.cheekGap; }
  L.cheekOn = p.cheeks && L.cheekW >= 3.99;
  L.barZ0 = L.zb;
  // reversible: bar exactly as tall as the tray, so its outside is symmetric and it fits either way up
  L.barZ1 = p.reversible ? L.zb + L.Hd : Math.max(L.zb + L.Hd, L.Tf - p.barTopClr);
  L.barH = L.barZ1 - L.barZ0;
  L.closedGap = M.tipProtrude(M.relLatch);          // front bar to housing front when closed
  L.popStroke = M.stroke;
  L.setback = L.closedGap + p.tbarT;                // mount the housing front this far behind your edge → bar flush when closed
  L.casDepth = M.casL + 0.2;
  L.pinLen = L.Tf - M.floorTop - 0.3;               // lock pin: sits on the cassette floor, 0.3 below the top face
  return L;
}

// ---------------------------------------------------------------- helpers
const area = P => { let a = 0; for (let i = 0; i < P.length; i++) { const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % P.length]; a += x1 * y2 - x2 * y1; } return a / 2; };
const ccw = P => (area(P) < 0 ? P.slice().reverse() : P);

export function build(W, p, opt = {}) {
  const { Manifold, CrossSection } = W;
  const L = layout(p);
  const parts = {};
  const seg = n => Math.round(n * (opt.hq ? 3 : 1));   // export builds: 3× finer curves
  const box = (x0, x1, y0, y1, z0, z1) => Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
  // extrude an (x,z) profile along y from y0 to y1
  const alongY = (prof, y0, y1) => new CrossSection([ccw(prof)]).extrude(y1 - y0).rotate([90, 0, 0]).translate([0, y1, 0]);
  // countersunk clearance hole through z0..z1; head recessed 0.3 below the face it enters from
  const rS = p.screwD / 2 + 0.15, rH = p.headD / 2 + 0.2, csD = rH - rS, REC = 0.3;
  const csHole = (x, y, z0, z1, face) => {
    const c = [Manifold.cylinder(z1 - z0 + 2, rS, rS, seg(32)).translate([x, y, z0 - 1])];
    if (face === 'bottom' || face === 'both') c.push(Manifold.cylinder(REC + 1, rH, rH, seg(48)).translate([x, y, z0 - 1]), Manifold.cylinder(csD, rH, rS, seg(48)).translate([x, y, z0 + REC - 0.001]));
    if (face === 'top' || face === 'both') c.push(Manifold.cylinder(REC + 1, rH, rH, seg(48)).translate([x, y, z1 - REC]), Manifold.cylinder(csD, rS, rH, seg(48)).translate([x, y, z1 - REC - csD + 0.001]));
    return c;
  };

  // ---------------- slider + spring (PETG)
  {
    const h = M.sliderH / 2, c = M.chamfer, w = M.sliderW / 2;
    const prof = [[-w + c, -h], [w - c, -h], [w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c]];
    let body = alongY(prof, M.bodyY0, M.bodyY1);
    const groove = new CrossSection([ccw(M.camOuter)]).subtract(new CrossSection([ccw(M.camIsland)]))
      .extrude(h - M.grooveFloor + 1).translate([0, 0, M.grooveFloor]);
    body = body.subtract(groove);
    parts.slider = body;
    parts.spring = springSolid(W, 1);
  }

  // ---------------- finger clip (PETG)
  {
    const foot = box(-M.footS / 2, M.footS / 2, M.footY0, M.footY1, -2.5, 2.5);
    const rod = box(M.rodX0, M.rodX1, M.footY1 - 0.01, M.pinY, M.rodZ0, M.rodZ1);
    const pin = Manifold.cylinder(5, M.pinR, M.pinR, seg(32)).translate([M.pinX, M.pinY, -2.5]);
    parts.digit = Manifold.union([foot, rod, pin]);
  }

  // The user's reference file wins for the PETG mechanism: when its meshes are supplied, the spring
  // slider and finger clip are the ORIGINAL geometry, untouched (spring bends have rounded nubs that
  // ride the V-rails; a flat rebuild is not the same spring). Split at the body edge only for animation.
  let origSlider = null;
  if (opt.orig) {
    const mk = o => new Manifold(new W.Mesh({ numProp: 3, vertProperties: Float32Array.from(o.v), triVerts: Uint32Array.from(o.t) }));
    origSlider = mk(opt.orig.slider);
    parts.slider = origSlider.intersect(box(-20, 20, M.bodyY0, 80, -5, 5));
    parts.spring = origSlider.intersect(box(-20, 20, -80, M.bodyY0, -5, 5));
    parts.digit = mk(opt.orig.digit);
  }

  // ---------------- cassette (PLA)
  {
    // dovetail: 0.9 mm wider per side at the top than at the bottom, so it slides in from the front
    // and can't drop out of the open face
    const hw = M.casW / 2;
    let cas = alongY([[-hw, 0], [hw, 0], [hw + L.dove, M.casH], [-(hw + L.dove), M.casH]], -M.casL / 2, M.casL / 2);
    const e = M.chanEdge, wst = M.chanWaist, f = M.floorTop;
    const chan = alongY([[-e, f], [e, f], [wst, f + 1], [wst, M.casH - 1], [e, M.casH], [e, M.casH + 1], [-e, M.casH + 1], [-e, M.casH], [-wst, M.casH - 1], [-wst, f + 1]],
      M.stopY, M.casL / 2 + 1);
    cas = cas.subtract(chan);
    const [px0, px1, py0, py1] = M.pocket;
    cas = cas.subtract(box(px0, px1, py0, py1, M.pocketZ, M.casH + 1));
    const [sx, sy] = M.casScrew;
    if (p.casScrew) {
      // mounting screw straight through the cassette end block (just behind the spring) and the housing
      cas = cas.subtract(Manifold.union(csHole(sx, sy, 0, M.casH, p.csFace !== 'skin' ? 'bottom' : null)));
    } else {
      cas = cas.subtract(Manifold.cylinder(M.casH + 2, 1.7, 1.7, seg(24)).translate([sx, sy, -1]));
      cas = cas.subtract(Manifold.cylinder(1.7, 3.4, 1.7, seg(24)).translate([sx, sy, -0.01]));      // M3 countersink, open face
    }
    // lock lug socket (blind, from the top) + 1.6 mm poke-out hole through the floor
    const [lx, ly] = M.lockPin, lh = M.lockS / 2 + 0.15;
    cas = cas.subtract(box(lx - lh, lx + lh, ly - lh, ly + lh, M.floorTop, M.casH + 1));
    cas = cas.subtract(Manifold.cylinder(3, 0.8, 0.8, seg(16)).translate([lx, ly, -1]));
    parts.cassette = cas;
  }

  // ---------------- lock lug (PLA): 3 × 3 square peg pushed down through the housing into the cassette
  {
    const a = M.lockS / 2, c = 0.4, len = L.pinLen;
    const prof = [[-a + c, 0], [a - c, 0], [a, c], [a, len - c], [a - c, len], [-a + c, len], [-a, len - c], [-a, c]];
    parts.lockPin = new CrossSection([ccw(prof)]).extrude(M.lockS);   // lying flat (prints strongest): x ±1.5, y 0..len, z 0..3
    // print version: both lugs on a thin frame with 0.6 mm snap-off tabs, so two tiny parts can't let go of the bed
    const pin = parts.lockPin, gap = 4, rail = 1.4, rh = 1.0, tab = 0.7, th = 0.6, m = 2.2;
    const xA = -(a + gap / 2), xB = a + gap / 2, X0 = xA - a - m - rail, X1 = xB + a + m + rail, Y0 = -m - rail, Y1 = len + m + rail;
    const frame = box(X0, X1, Y0, Y1, 0, rh).subtract(box(X0 + rail, X1 - rail, Y0 + rail, Y1 - rail, -1, rh + 1));
    const tabs = [];
    for (const [x, s] of [[xA, -1], [xB, 1]]) {
      tabs.push(box(x + s * a - (s > 0 ? 0 : m), x + s * a + (s > 0 ? m : 0), len / 2 - tab / 2, len / 2 + tab / 2, 0, th));   // side tab
      tabs.push(box(x - tab / 2, x + tab / 2, -m, 0.01, 0, th));                                                              // end tab
    }
    tabs.push(box(xA + a - 0.01, xB - a + 0.01, len / 2 - tab / 2, len / 2 + tab / 2, 0, th));                               // middle tab joining the two lugs
    parts.lugTree = Manifold.union([frame, pin.translate([xA, 0, 0]), pin.translate([xB, 0, 0]), ...tabs]);
  }

  // ---------------- drawer tray + front bar (PLA)
  {
    const { Wd, Ltray, Hd } = L, hw = Wd / 2, iw = p.W / 2;
    let tray = box(-hw, hw, -Ltray, 0, 0, Hd);
    tray = tray.add(box(-L.Wt / 2, L.Wt / 2, 0, p.tbarT, 0, L.barH));           // front bar (surface to surface)
    // guide ridges, 45° flanks
    const zm = Hd / 2, rb = L.ridgeBase / 2, rt = rb - L.ridge;
    for (const s of [1, -1]) {
      const prof = [[hw - 0.01, zm - rb], [hw + L.ridge, zm - rt], [hw + L.ridge, zm + rt], [hw - 0.01, zm + rb]].map(([x, z]) => [s * x, z]);
      tray = tray.add(alongY(prof, -Ltray, 0));
    }
    tray = tray.subtract(box(-iw, iw, -p.L, 0.01, p.floor, Hd + 1));          // pocket
    if (p.lid) {
      // dovetail lid groove: undercut 1.0 at the bottom of the lid band, 45° to the top
      const g = 1.0, z0 = Hd - p.lidT;
      const prof = [[-(iw + g), z0], [iw + g, z0], [iw + g - p.lidT, Hd], [iw + g - p.lidT, Hd + 1], [-(iw + g - p.lidT), Hd + 1], [-(iw + g - p.lidT), Hd]];
      tray = tray.subtract(alongY(prof, -Ltray - 1, 0.01));
    }
    // round the back wall's bottom and top back edges so a flexing drawer can't catch or scrape there
    {
      const X = L.Wt + 20, edge = (R, zc, up) => {
        const cyl = Manifold.cylinder(X, R, R, seg(48)).rotate([0, 90, 0]).translate([-X / 2, -Ltray + R, zc]);
        const blk = up ? box(-X / 2, X / 2, -Ltray - 1, -Ltray + R, zc, Hd + 1) : box(-X / 2, X / 2, -Ltray - 1, -Ltray + R, -1, zc);
        return blk.subtract(cyl);
      };
      tray = tray.subtract(edge(1.5, 1.5, false)).subtract(edge(1.0, Hd - 1.0, true));
    }
    parts.tray = tray;

    if (p.lid) {
      const g = 1.0, c = p.tol, t = p.lidT;
      const prof = [[-(iw + g - c), 0], [iw + g - c, 0], [iw + g - c - t, t], [-(iw + g - c - t), t]];
      let lid = alongY(prof, -Ltray, -c);
      if (p.thumb > 0) lid = lid.subtract(Manifold.cylinder(t + 2, p.thumb / 2, p.thumb / 2, seg(64)).translate([0, -(p.thumb / 2 + 12), -1]));
      // small finger notch along the front edge so the lid can be slid out
      parts.lid = lid;
    }
  }

  // ---------------- housing frame (PLA)
  {
    const { Wf, Lf, Tf, bw, xc } = L, hw = Wf / 2;
    let fr = box(-hw, hw, -Lf, 0, 0, Tf);
    const cut = [];
    const bayY0 = L.backWall ? -(Lf - L.backWall) : -Lf - 1;                   // open back when shortened
    cut.push(box(-bw, bw, bayY0, 1, -1, L.bayTop));                            // drawer bay
    // guide grooves (match the tray ridges + clearance)
    const zm = L.zb + L.Hd / 2, rb = L.ridgeBase / 2 + p.tol, rt = rb - L.groove;
    for (const s of [1, -1]) {
      const prof = [[bw - 0.01, zm - rb], [bw + L.groove, zm - rt], [bw + L.groove, zm + rt], [bw - 0.01, zm + rb]].map(([x, z]) => [s * x, z]);
      cut.push(alongY(prof, bayY0, 1));
    }
    for (const s of [1, -1]) {
      const cx = s * xc;
      const hb = z => L.casPocketW / 2 + L.dove * z / M.casH;                       // dovetail pocket half width
      cut.push(alongY([[-hb(-1), -1], [hb(-1), -1], [hb(M.casH + 0.1), M.casH + 0.1], [-hb(M.casH + 0.1), M.casH + 0.1]], -L.casDepth, 1).translate([cx, 0, 0]));
      const [sx, sy] = M.casScrew, hx = cx + s * sx, hy = sy - M.casL / 2;
      // finger flex gap, minus a solid boss around the cassette screw so it clamps into solid plastic
      const boss = Manifold.cylinder(M.rodGapTop + 1, p.headD / 2 + 1.6, p.headD / 2 + 1.6, seg(48)).translate([hx, hy, 0]);
      cut.push(box(cx - 11.6, cx + 11.6, -(M.casL / 2 + 47), 1, M.casH - 0.01, M.rodGapTop).subtract(boss));
      // lock lug hole straight through to the top face
      const lh = M.lockS / 2 + 0.15, [lx, ly] = M.lockPin, px = cx + s * lx, py = ly - M.casL / 2;
      cut.push(box(px - lh, px + lh, py - lh, py + lh, M.casH - 0.5, Tf + 1));
      if (p.casScrew) cut.push(...csHole(hx, hy, 0, Tf, p.csFace !== 'open' ? 'top' : null));   // through, with the cassette
      else cut.push(Manifold.cylinder(Tf - 0.8 + 1, 1.25, 1.25, seg(20)).translate([hx, hy, -1]));   // blind M3 pilot
    }
    // mounting screw holes with countersinks
    const n = Math.max(2, p.screws | 0), y0 = -8, y1 = -(Lf - 8);
    const sxr = L.sx;
    for (let i = 0; i < n; i++) {
      const y = y0 + (y1 - y0) * i / (n - 1);
      for (const s of [1, -1]) cut.push(...csHole(s * sxr, y, 0, Tf, p.csFace === 'both' ? 'both' : p.csFace === 'open' ? 'bottom' : 'top'));
    }
    fr = fr.subtract(Manifold.union(cut));
    if (L.cheekOn) {
      // cheeks run from the housing front to the closed bar face; bottom matches the bar's gap,
      // top is flush (keeps them printable skin-down). Outer front corner rounded so it wraps the side.
      const r = Math.min(3, L.cheekW - 0.5, L.setback - 0.5), x0 = L.Wt / 2 + p.cheekGap, x1 = hw;
      const sq = CrossSection.square([x1 - x0, L.setback - r]).translate([x0, -0.01]);
      const rc = CrossSection.hull([CrossSection.square([x1 - x0 - r, L.setback]).translate([x0, -0.01]), CrossSection.circle(r, seg(32)).translate([x1 - r, L.setback - r])]);
      const cs = CrossSection.union([sq, rc]);
      const ch = cs.extrude(Tf - L.barZ0).translate([0, 0, L.barZ0]);
      parts.frame = fr.add(ch).add(ch.mirror([1, 0, 0]));
    } else parts.frame = fr;
  }

  // printable versions: slider fused with its spring, and mirrored "B" copies of the mechanism
  const X = [1, 0, 0];
  // A / B labels: the reference's big letter is filled in and a half-size one is engraved further back,
  // between the cam and the housing front, so it stays hidden when the slider pops out.
  // The spring itself is untouched.
  const base = origSlider || parts.slider.add(parts.spring);
  const fill = Manifold.union([box(-4.6, 4.6, 35.4, 46.2, 2.05, 2.5), box(-4.6, 4.6, 35.4, 46.2, -2.5, -2.05)]);
  const plain = base.add(fill.intersect(box(-10, 10, 30.5, 60, -2.5, 2.5)));
  const engrave = (m, ch) => m.subtract(letter(W, ch).extrude(1).translate([0, 33.4 - 2.3, 2.5 - 0.35]));
  parts.sliderPrintA = engrave(plain, 'A');
  parts.sliderPrintB = engrave(plain.mirror(X), 'B');
  const bodyBox = box(-20, 20, M.bodyY0, 80, -5, 5);
  parts.slider = parts.sliderPrintA.intersect(bodyBox);
  parts.sliderBm = parts.sliderPrintB.mirror(X).intersect(bodyBox);   // B body in A coordinates (the view mirrors it back)
  parts.digitB = parts.digit.mirror(X);
  parts.cassetteB = parts.cassette.mirror(X);
  parts.cassettePlain = parts.cassette;                // viewer: side B is drawn by mirroring A, so it needs A without the logo
  // Milky logo (red areas), cassette A only: 0.3 mm into its underside, under the slider channel. Mirrored so it
  // reads the right way round when you look up at the underside (it prints face-down on the bed).
  if (p.logo && opt.logo) {
    const k = 18 / opt.logo.w, D = 0.3, m = (M.casW - 18) / 2;   // 18 mm wide; the gap past the carton's base = the side gaps
    const cy = M.casL / 2 - m - opt.logo.h * k / 2;                    // slid down to the cassette's front end
    const shape = new CrossSection(opt.logo.polys, 'EvenOdd').scale([k, k]).mirror([0, 1]).translate([0, cy]);
    parts.cassette = parts.cassette.subtract(shape.extrude(D + 1).translate([0, 0, -1]));
  }
  const out = {};
  for (const [k, m] of Object.entries(parts)) out[k] = toMesh(m);
  return { meshes: out, layout: L };
}

// stroke letters, 4.6 mm tall, 0.7 mm strokes, baseline at y = 0
function letter(W, ch) {
  const { CrossSection } = W, r = 0.35;
  const P = { A: [[[-1.6, 0], [0, 4.6], [1.6, 0]], [[-0.85, 1.55], [0.85, 1.55]]],
    B: [[[-1.3, 0], [-1.3, 4.6], [0.6, 4.6], [1.2, 4.0], [1.2, 3.05], [0.6, 2.4], [-1.3, 2.4]], [[0.6, 2.4], [1.45, 1.75], [1.45, 0.65], [0.8, 0], [-1.3, 0]]] }[ch];
  const c = ([x, y]) => CrossSection.circle(r, 12).translate([x, y]);
  const segs = [];
  for (const line of P) for (let i = 0; i < line.length - 1; i++) segs.push(CrossSection.hull([c(line[i]), c(line[i + 1])]));
  return CrossSection.union(segs);
}

// zig-zag spring, scale = compressed length / free length (only used for the printed shape: 1)
export function springSolid(W, scale = 1) {
  const { Manifold, CrossSection } = W;
  const r = M.springR, X = M.springX, pts = [[X, M.bodyY0 + 0.4]];
  const yL = j => -1.34 - 7.08 * j, yR = j => -4.88 - 7.08 * j;
  for (let j = 0; j < 8; j++) { pts.push([-X, yL(j)]); pts.push([X, yR(j)]); }
  pts.push([-X, yL(8)]);
  const barY = M.bodyY0 - M.springFree;          // -62.256
  pts.push([X, barY + 0.6]);
  const circ = ([x, y]) => CrossSection.circle(r, 20).translate([x, (y - M.bodyY0) * scale + M.bodyY0]);
  const strokes = [];
  for (let i = 0; i < pts.length - 1; i++) strokes.push(CrossSection.hull([circ(pts[i]), circ(pts[i + 1])]));
  strokes.push(CrossSection.square([20, 1.2]).translate([-10, (barY - M.bodyY0) * scale + M.bodyY0]));
  return CrossSection.union(strokes).extrude(M.sliderH).translate([0, 0, -M.sliderH / 2]);
}

function toMesh(m) {
  const g = m.getMesh();
  const np = g.numProp, vp = g.vertProperties, n = vp.length / np;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[3 * i] = vp[np * i]; pos[3 * i + 1] = vp[np * i + 1]; pos[3 * i + 2] = vp[np * i + 2]; }
  return { pos, idx: new Uint32Array(g.triVerts) };
}
