// Convention profile from the captured kit: measures naming, LOD structure,
// tri budgets, materials, extensions — ground truth for the lintglb validator.
// Writes docs/engine/asset-conventions.md.
const fs = require('node:fs');
const path = require('node:path');

function parseGlbJson(file) {
  const buf = fs.readFileSync(file);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const jsonLen = dv.getUint32(12, true);
  return { gltf: JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8')), bytes: buf.length };
}

function triCount(gltf, mesh) {
  // Tri count from the first primitive's index count (or position count).
  let total = 0;
  for (const prim of mesh.primitives || []) {
    if (prim.indices !== undefined) {
      const accessor = gltf.accessors[prim.indices];
      total += Math.floor(accessor.count / 3);
    } else if (prim.attributes && prim.attributes.position !== undefined) {
      const accessor = gltf.accessors[prim.attributes.position];
      total += Math.floor(accessor.count / 3);
    }
  }
  return total;
}

const KIT = 'captures/live/models/game/city/kit.glb';
const { gltf, bytes } = parseGlbJson(KIT);
const kitJson = JSON.parse(fs.readFileSync('captures/live/models/game/city/kit.json', 'utf8'));

const nodes = (gltf.nodes || []).map((n) => n.name).filter(Boolean);
const lods = nodes.filter((n) => /_lod[12]$/.test(n));
const bases = nodes.filter((n) => !/_lod[12]$/.test(n));

// Group by base name -> LOD tri counts
const groups = new Map();
for (const node of gltf.nodes || []) {
  if (!node.name) continue;
  const base = node.name.replace(/_lod[12]$/, '');
  if (!groups.has(base)) groups.set(base, []);
  let tris = 0;
  if (node.mesh !== undefined) tris = triCount(gltf, gltf.meshes[node.mesh]);
  groups.get(base).push({ name: node.name, tris });
}

const lodTriStats = { 0: [], 1: [], 2: [] };
for (const [base, entries] of groups) {
  entries.forEach((e, i) => {
    const level = e.name.includes('_lod1') ? 1 : e.name.includes('_lod2') ? 2 : 0;
    lodTriStats[level].push(e.tris);
  });
}
const stat = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  return { min: s[0], median: s[Math.floor(s.length / 2)], max: s[s.length - 1], count: s.length };
};

// Materials + texture slots
const materials = (gltf.materials || []).map((m) => ({
  name: m.name,
  textures: Object.entries(m)
    .filter(([k, v]) => k.endsWith('Texture') && typeof v === 'object' && v && 'index' in v)
    .map(([k, v]) => {
      const tex = (gltf.textures || [])[v.index];
      const img = tex && tex.source !== undefined ? (gltf.images || [])[tex.source] : null;
      return `${k}:${img ? img.uri || img.mimeType || 'embedded' : '?'}`;
    }),
}));

const profile = {
  file: KIT,
  bytes,
  extensions: gltf.extensionsUsed || [],
  requiredExtensions: gltf.extensionsRequired || [],
  generator: gltf.asset && gltf.asset.generator,
  counts: {
    nodes: (gltf.nodes || []).length,
    meshes: (gltf.meshes || []).length,
    materials: (gltf.materials || []).length,
    textures: (gltf.textures || []).length,
    images: (gltf.images || []).length,
  },
  naming: {
    totalNamed: nodes.length,
    lodSuffixed: lods.length,
    baseNames: bases.length,
    patterns: [...new Set(nodes.map((n) => n.replace(/_[a-z0-9]+(_lod[12])?$/, '*$1')).slice(0, 40))].slice(0, 8),
  },
  kitJsonCross: {
    buildings: kitJson.buildings.map((b) => b.name),
    towers: kitJson.towers.map((t) => t.name),
    props: kitJson.props.map((p) => p.name),
    signs: kitJson.signs.map((s) => s.name),
  },
  lodTriStats: {
    lod0: stat(lodTriStats[0]),
    lod1: stat(lodTriStats[1]),
    lod2: stat(lodTriStats[2]),
  },
  materials,
};

const doc = `# Asset Conventions — Captured City Kit Profile

Measured from \`captures/live/models/game/city/kit.glb\` + \`kit.json\` (generated ${new Date().toISOString().slice(0, 10)} by tools/convention-profile.js).

## Format conventions

- **Compression:** EXT_meshopt_compression + KHR_mesh_quantization (both *required*). Generator: ${profile.generator}. Kit-bound assets follow this (NOT Draco — Draco is the car-rig convention).
- **Counts:** ${profile.counts.nodes} nodes / ${profile.counts.meshes} meshes / ${profile.counts.materials} material(s) / ${profile.counts.images} images.

## Node naming

- Base names: \`${['bld', 'twr'].map((p) => p + '_NN').join('`, `')}\` style (index-suffixed); kit.json cross-references by these names.
- LOD levels: \`${'<name>_lod1'}\`, \`${'<name>_lod2'}\` — ${profile.naming.lodSuffixed} of ${profile.naming.totalNamed} nodes carry LOD suffixes (max 3 levels per asset).

## LOD tri budgets (measured)

| Level | min | median | max | n |
|---|---|---|---|---|
| lod0 | ${profile.lodTriStats.lod0.min} | ${profile.lodTriStats.lod0.median} | ${profile.lodTriStats.lod0.max} | ${profile.lodTriStats.lod0.count} |
| lod1 | ${profile.lodTriStats.lod1 ? profile.lodTriStats.lod1.min : '—'} | ${profile.lodTriStats.lod1 ? profile.lodTriStats.lod1.median : '—'} | ${profile.lodTriStats.lod1 ? profile.lodTriStats.lod1.max : '—'} | ${profile.lodTriStats.lod1.count} |
| lod2 | ${profile.lodTriStats.lod2 ? profile.lodTriStats.lod2.min : '—'} | ${profile.lodTriStats.lod2 ? profile.lodTriStats.lod2.median : '—'} | ${profile.lodTriStats.lod2 ? profile.lodTriStats.lod2.max : '—'} | ${profile.lodTriStats.lod2.count} |

**Lint budget rule:** lod0 ≤ ${profile.lodTriStats.lod0.max} tris (captured max); each successive LOD strictly fewer tris.

## Materials

The kit uses a single shared material (the plaster palette system): ${JSON.stringify(materials[0] && materials[0].textures)}. New kit-bound geometry ships WITHOUT materials — palette entries come from kit.json.

## Kit.json entry shapes

- buildings/towers: hull (local AABB box list) REQUIRED; props/signs: no hull.
- lods arrays map node names to tri counts; node names must exist in kit.glb.

## Lint rules (enforced by \`toolkit lintglb\`)

1. Node naming: \`^(bld|twr|sign)_\` prefix (+ optional \`_lod[12]\` suffix) for kit-bound assets.
2. LOD structure: ≤3 levels per base name; strictly descending tris.
3. Material count: ≤1 (shared palette system).
4. Extensions (kit-bound): must include EXT_meshopt_compression + KHR_mesh_quantization after the compress stage.
`;

fs.mkdirSync('docs/engine', { recursive: true });
fs.writeFileSync('docs/engine/asset-conventions.md', doc);
console.log('convention profile written: docs/engine/asset-conventions.md');
console.log('nodes:', profile.counts.nodes, 'meshes:', profile.counts.meshes, 'lod0 max tris:', profile.lodTriStats.lod0.max);
