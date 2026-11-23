// toolkit lintglb: convention validator for kit-bound GLB assets (ASSET-06).
// Rules measured from the captured kit (docs/engine/asset-conventions.md).
// Usage: node toolkit/index.js lintglb <glb> [--selftest]
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const NAMING = /^(bld|twr|sign)_[a-z0-9]+(_lod[12])?$/;
const MAX_LODS = 3;
const MAX_MATERIALS = 1;
const REQUIRED_EXTENSIONS = ['EXT_meshopt_compression', 'KHR_mesh_quantization'];
const LOD0_MAX_TRIS = 27680; // captured kit max

function parseGlbJson(file) {
  const buf = fs.readFileSync(file);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (String.fromCharCode(buf[0], buf[1], buf[2], buf[3]) !== 'glTF') {
    throw new Error('not a GLB file');
  }
  const jsonLen = dv.getUint32(12, true);
  return JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
}

function triCount(gltf, mesh) {
  let total = 0;
  for (const prim of mesh.primitives || []) {
    if (prim.indices !== undefined) {
      total += Math.floor(gltf.accessors[prim.indices].count / 3);
    } else if (prim.attributes && prim.attributes.position !== undefined) {
      total += Math.floor(gltf.accessors[prim.attributes.position].count / 3);
    }
  }
  return total;
}

function lint(gltf) {
  const issues = [];
  const nodes = (gltf.nodes || []).filter((n) => n.name);

  // 1. Naming
  for (const n of nodes) {
    if (!NAMING.test(n.name) && !/^twr_cube/.test(n.name)) {
      // kit.json prop names (trash_cart etc.) are free-form — only flag clearly-foreign names
      if (!/^[a-z][a-z0-9_]*$/.test(n.name) || /Cube|Suzanne|Plane/i.test(n.name)) {
        issues.push({ path: `nodes.${n.name}`, message: `node name "${n.name}" violates kit naming convention (bld_/twr_/sign_ + optional _lod[12], or known free-form prop names)` });
      }
    }
  }

  // 2. LOD structure: group by base name
  const groups = new Map();
  for (const n of nodes) {
    const base = n.name.replace(/_lod[12]$/, '');
    if (!groups.has(base)) groups.set(base, []);
    const tris = n.mesh !== undefined ? triCount(gltf, gltf.meshes[n.mesh]) : 0;
    groups.get(base).push({ name: n.name, tris, level: n.name.includes('_lod1') ? 1 : n.name.includes('_lod2') ? 2 : 0 });
  }
  for (const [base, entries] of groups) {
    if (entries.length > MAX_LODS) {
      issues.push({ path: `nodes.${base}*`, message: `${entries.length} LOD levels exceed max ${MAX_LODS}` });
    }
    const sorted = [...entries].sort((a, b) => a.level - b.level);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].tris > sorted[i - 1].tris) {
        issues.push({ path: `nodes.${sorted[i].name}`, message: `LOD tri count increases (${sorted[i - 1].name}: ${sorted[i - 1].tris} → ${sorted[i].name}: ${sorted[i].tris}) — LODs must be non-increasing (equal is allowed; the captured kit reuses meshes across LOD pairs)` });
      }
    }
    const lod0 = sorted.find((e) => e.level === 0);
    if (lod0 && lod0.tris > LOD0_MAX_TRIS * 2) {
      issues.push({ path: `nodes.${lod0.name}`, message: `lod0 tri count ${lod0.tris} exceeds 2× captured kit max (${LOD0_MAX_TRIS})` });
    }
  }

  // 3. Materials
  if ((gltf.materials || []).length > MAX_MATERIALS) {
    issues.push({ path: 'materials', message: `${gltf.materials.length} materials exceed the kit's shared-material convention (max ${MAX_MATERIALS})` });
  }

  // 4. Extensions (kit-bound assets after the compress stage)
  const ext = gltf.extensionsUsed || [];
  if (ext.length > 0 || (gltf.meshes || []).length > 3) {
    for (const req of REQUIRED_EXTENSIONS) {
      if (!ext.includes(req) && (gltf.meshes || []).length > 0) {
        // Only flag when the GLB looks like a finished kit-bound asset (has meshes and any extension usage or many meshes)
        if (ext.length > 0 || (gltf.accessors || []).length > 20) {
          issues.push({ path: 'extensionsUsed', message: `missing required extension ${req} for kit-bound compressed assets` });
        }
      }
    }
  }

  return issues;
}

function lintGlb(filePath) {
  if (!fs.existsSync(filePath)) {
    return { ok: false, error: `file not found: ${filePath}` };
  }
  const issues = lint(parseGlbJson(filePath));
  return { ok: issues.length === 0, file: filePath, issues, issueCount: issues.length };
}

function selftest() {
  // Negative cases by mutating the captured kit's JSON chunk into temp GLBs.
  const kit = fs.readFileSync('captures/live/models/game/city/kit.glb');
  const gltf = parseGlbJson('captures/live/models/game/city/kit.glb');
  const mk = (mutate) => {
    const g = JSON.parse(JSON.stringify(gltf));
    mutate(g);
    const jsonBuf = Buffer.from(JSON.stringify(g), 'utf8');
    const header = Buffer.alloc(12);
    header.write('glTF', 0, 'ascii');
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(12 + 8 + jsonBuf.length, 8);
    const chunkHeader = Buffer.alloc(8);
    chunkHeader.writeUInt32LE(jsonBuf.length, 0);
    chunkHeader.writeUInt32LE(0x4e4f534a, 4);
    const tmp = path.join(os.tmpdir(), `lint-selftest-${Date.now()}.glb`);
    fs.writeFileSync(tmp, Buffer.concat([header, chunkHeader, jsonBuf]));
    return tmp;
  };
  let ok = true;
  // T2: bad node name
  let t = mk((g) => { g.nodes[0].name = 'Cube'; });
  let r = lint(parseGlbJson(t));
  console.log(`negative bad-name: ${r.some((i) => i.path.includes('Cube')) ? 'rejected' : 'NOT REJECTED'}`);
  ok = ok && r.some((i) => i.path.includes('Cube'));
  fs.rmSync(t, { force: true });
  // T3: 4 LODs
  t = mk((g) => {
    const clone = JSON.parse(JSON.stringify(g.nodes[0]));
    clone.name = g.nodes[0].name + '_lod1'; g.nodes.push(clone);
    const c2 = JSON.parse(JSON.stringify(clone)); c2.name = g.nodes[0].name + '_lod2'; g.nodes.push(c2);
    const c3 = JSON.parse(JSON.stringify(clone)); c3.name = g.nodes[0].name + '_lod2'; g.nodes.push(c3);
  });
  r = lint(parseGlbJson(t));
  console.log(`negative 4-LODs: ${r.some((i) => i.message.includes('LOD levels')) ? 'rejected' : 'NOT REJECTED'}`);
  ok = ok && r.some((i) => i.message.includes('LOD levels'));
  fs.rmSync(t, { force: true });
  // T4: missing extension
  t = mk((g) => { g.extensionsUsed = []; g.extensionsRequired = []; });
  r = lint(parseGlbJson(t));
  console.log(`negative missing-extensions: ${r.some((i) => i.message.includes('missing required extension')) ? 'rejected' : 'NOT REJECTED'}`);
  ok = ok && r.some((i) => i.message.includes('missing required extension'));
  fs.rmSync(t, { force: true });
  console.log(ok ? 'SELFTEST PASS' : 'SELFTEST FAIL');
  return ok;
}

module.exports = { lintGlb, selftest };
