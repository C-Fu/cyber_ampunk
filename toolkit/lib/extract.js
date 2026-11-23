// toolkit extract: structured JSON summaries of captured asset/data files (CLI-01).
// Branches: bundle (.js under assets/), GLB (.glb), map/kit JSON data files.
const fs = require('node:fs');
const path = require('node:path');

const MAX_BYTES = 50 * 1024 * 1024; // size guard — captured files max ~9.4 MB

function extractBundle(file) {
  const buf = fs.readFileSync(file);
  const s = buf.toString('latin1');
  const version = (s.match(/["'](\d+\.\d+\.\d+)["']/) || [])[1] || null;
  let assetPaths = 0;
  for (const re of [/models\//g, /audio\//g, /textures\//g, /maps\//g, /hdri\//g, /fonts\//g]) {
    let m; while ((m = re.exec(s)) !== null) assetPaths++;
  }
  return {
    format: 'bundle',
    bytes: buf.length,
    versionMarker: version,
    assetPathLiterals: assetPaths,
    chunks: (s.match(/from"\.\/([A-Za-z0-9_-]+)-[A-Za-z0-9_-]{8}\.js"/g) || []).length,
  };
}

function collectTextureSlots(obj, prefix = '') {
  // Texture refs live at any depth (e.g. pbrMetallicRoughness.baseColorTexture).
  const out = [];
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'Texture' && typeof v === 'object' && v && 'index' in v) {
      out.push({ slot: prefix.slice(0, -1), texture: v.index });
    } else if (k.endsWith('Texture') && typeof v === 'object' && v && 'index' in v) {
      out.push({ slot: prefix + k.replace('Texture', ''), texture: v.index });
    } else if (typeof v === 'object' && v && !Array.isArray(v)) {
      out.push(...collectTextureSlots(v, prefix + k + '.'));
    }
  }
  return out;
}

function extractGlb(file) {
  const buf = fs.readFileSync(file);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'glTF' || dv.getUint32(4, true) !== 2) {
    return { error: `not a GLB v2 file (magic: ${magic})` };
  }
  let off = 12;
  const jsonLen = dv.getUint32(off, true);
  const gltf = JSON.parse(buf.slice(off + 8, off + 8 + jsonLen).toString('utf8'));
  const nodeNames = (gltf.nodes || []).map((n) => n.name).filter(Boolean);
  return {
    format: 'glb',
    bytes: buf.length,
    gltfVersion: gltf.asset && gltf.asset.version,
    generator: gltf.asset && gltf.asset.generator,
    counts: {
      scenes: (gltf.scenes || []).length,
      nodes: (gltf.nodes || []).length,
      meshes: (gltf.meshes || []).length,
      materials: (gltf.materials || []).length,
      textures: (gltf.textures || []).length,
      images: (gltf.images || []).length,
    },
    extensionsUsed: gltf.extensionsUsed || [],
    extensionsRequired: gltf.extensionsRequired || [],
    nodeNames: nodeNames.slice(0, 20),
    lodNodeCount: nodeNames.filter((n) => /lod/i.test(n)).length,
    materials: (gltf.materials || []).map((m) => ({
      name: m.name,
      textureSlots: collectTextureSlots(m).map(({ slot, texture }) => {
        const tex = (gltf.textures || [])[texture];
        const img = tex && tex.source !== undefined ? (gltf.images || [])[tex.source] : null;
        return { slot, texture, image: img ? (img.uri || img.mimeType || 'embedded') : null };
      }),
    })),
  };
}

function extractMapData(file) {
  const buf = fs.readFileSync(file);
  const j = JSON.parse(buf.toString('utf8'));
  const base = path.basename(file);
  if (base === 'map.json' || (j && typeof j === 'object' && 'buildings' in j && 'roads' in j)) {
    const arrayLengths = {};
    for (const [k, v] of Object.entries(j)) {
      if (Array.isArray(v)) arrayLengths[k] = v.length;
    }
    return {
      format: 'map',
      bytes: buf.length,
      name: j.name,
      keys: Object.keys(j),
      arrayLengths,
      strides: { buildings: 5, towers: 5, props: 5, signs: 6, lamps: 4, wires: 7, screens: 7, fillers: 7, landmarksPlacements: 6 },
    };
  }
  if (base === 'kit.json' || (j && typeof j === 'object' && 'palette' in j)) {
    return {
      format: 'kit',
      bytes: buf.length,
      keys: Object.keys(j),
      paletteEntries: (j.palette || []).length,
      buildings: (j.buildings || []).length,
      towers: (j.towers || []).length,
      props: (j.props || []).length,
      signs: (j.signs || []).length,
    };
  }
  return { format: 'json', bytes: buf.length, keys: j && typeof j === 'object' ? Object.keys(j) : [] };
}

function extract(filePath) {
  if (!fs.existsSync(filePath)) {
    return { ok: false, error: `file not found: ${filePath}` };
  }
  const stat = fs.statSync(filePath);
  if (stat.size > MAX_BYTES) {
    return { ok: false, error: `file too large (${stat.size} bytes > ${MAX_BYTES})` };
  }
  const ext = path.extname(filePath).toLowerCase();
  let summary;
  if (ext === '.glb') summary = extractGlb(filePath);
  else if (ext === '.js') summary = extractBundle(filePath);
  else if (ext === '.json') summary = extractMapData(filePath);
  else summary = { format: ext.replace('.', '') || 'unknown', bytes: stat.size };

  if (summary.error) return { ok: false, file: filePath, error: summary.error };
  return { ok: true, file: filePath, ...summary };
}

module.exports = { extract };
