// Print-file export: binary STL per part, and a multi-object 3MF (plain core spec, opens in
// Bambu Studio / Orca / Prusa) with every part already laid flat and named.

export function stl(mesh) {
  const { pos, idx } = mesh, nt = idx.length / 3;
  const buf = new ArrayBuffer(84 + nt * 50), dv = new DataView(buf);
  dv.setUint32(80, nt, true);
  let o = 84;
  for (let t = 0; t < nt; t++) {
    const a = idx[3 * t] * 3, b = idx[3 * t + 1] * 3, c = idx[3 * t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const v of [nx, ny, nz]) { dv.setFloat32(o, v, true); o += 4; }
    for (const i of [a, b, c]) for (let k = 0; k < 3; k++) { dv.setFloat32(o, pos[i + k], true); o += 4; }
    o += 2;
  }
  return new Blob([buf], { type: 'model/stl' });
}

// objects: [{ name, mesh, x, y }] — mesh already print-oriented (z from 0), x/y = plate position
export function threeMF(objects, title = 'Secret Drawer') {
  const enc = new TextEncoder();
  const esc = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const f = v => { const s = v.toFixed(4); return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s; };
  const chunks = [`<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
 <metadata name="Title">${esc(title)}</metadata>
 <metadata name="Application">Secret Drawer Forge</metadata>
 <resources>
`];
  objects.forEach((o, i) => {
    const { pos, idx } = o.mesh, b = [];
    b.push(`  <object id="${i + 1}" name="${esc(o.name)}" type="model">\n   <mesh>\n    <vertices>\n`);
    for (let v = 0; v < pos.length; v += 3) b.push(`     <vertex x="${f(pos[v])}" y="${f(pos[v + 1])}" z="${f(pos[v + 2])}"/>\n`);
    b.push('    </vertices>\n    <triangles>\n');
    for (let t = 0; t < idx.length; t += 3) b.push(`     <triangle v1="${idx[t]}" v2="${idx[t + 1]}" v3="${idx[t + 2]}"/>\n`);
    b.push('    </triangles>\n   </mesh>\n  </object>\n');
    chunks.push(b.join(''));
  });
  chunks.push(' </resources>\n <build>\n');
  objects.forEach((o, i) => chunks.push(`  <item objectid="${i + 1}" transform="1 0 0 0 1 0 0 0 1 ${f(o.x)} ${f(o.y)} 0"/>\n`));
  chunks.push(' </build>\n</model>\n');
  const model = enc.encode(chunks.join(''));
  // per-part slicer settings (o.cfg): Bambu Studio / Orca read Metadata/model_settings.config,
  // PrusaSlicer reads Metadata/Slic3r_PE_model.config. Slicers that don't know them just ignore them.
  const head = '<?xml version="1.0" encoding="UTF-8"?>\n<config>\n', bbs = [head], pe = [head];
  objects.forEach((o, i) => {
    const c = o.cfg || {}, nt = o.mesh.idx.length / 3;
    bbs.push(`  <object id="${i + 1}">
    <metadata key="name" value="${esc(o.name)}"/>
    <metadata key="extruder" value="1"/>
`);
    if (c.layer) bbs.push(`    <metadata key="layer_height" value="${c.layer}"/>
`);
    if (c.walls) bbs.push(`    <metadata key="wall_loops" value="${c.walls}"/>
`);
    if (c.infill) bbs.push(`    <metadata key="sparse_infill_density" value="${c.infill}%"/>
    <metadata key="sparse_infill_pattern" value="gyroid"/>
`);
    if (c.shells) bbs.push(`    <metadata key="top_shell_layers" value="${c.shells}"/>
    <metadata key="bottom_shell_layers" value="${c.shells}"/>
`);
    bbs.push(`    <part id="1" subtype="normal_part">
      <metadata key="name" value="${esc(o.name)}"/>
    </part>
  </object>
`);
    pe.push(`  <object id="${i + 1}" instances_count="1">
    <metadata type="object" key="name" value="${esc(o.name)}"/>
`);
    if (c.layer) pe.push(`    <metadata type="object" key="layer_height" value="${c.layer}"/>
`);
    if (c.walls) pe.push(`    <metadata type="object" key="perimeters" value="${c.walls}"/>
`);
    if (c.infill) pe.push(`    <metadata type="object" key="fill_density" value="${c.infill}%"/>
    <metadata type="object" key="fill_pattern" value="gyroid"/>
`);
    if (c.shells) pe.push(`    <metadata type="object" key="top_solid_layers" value="${c.shells}"/>
    <metadata type="object" key="bottom_solid_layers" value="${c.shells}"/>
`);
    pe.push(`    <volume firstid="0" lastid="${nt - 1}">
      <metadata type="volume" key="name" value="${esc(o.name)}"/>
    </volume>
  </object>
`);
  });
  bbs.push('</config>\n'); pe.push('</config>\n');
  const files = [
    ['[Content_Types].xml', enc.encode(`<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`)],
    ['_rels/.rels', enc.encode(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`)],
    ['3D/3dmodel.model', model],
    ['Metadata/model_settings.config', enc.encode(bbs.join(''))],
    ['Metadata/Slic3r_PE_model.config', enc.encode(pe.join(''))],
  ];
  return new Blob([zip(files)], { type: 'model/3mf' });
}

// ---- minimal store-only ZIP
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = d => { let c = 0xFFFFFFFF; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  for (const [name, data] of files) {
    const nb = enc.encode(name), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(14, crc, true);
    h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(h.buffer), nb, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nb.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), nb);
    off += 30 + nb.length + data.length;
  }
  const csize = central.reduce((s, a) => s + a.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)]);
}

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
