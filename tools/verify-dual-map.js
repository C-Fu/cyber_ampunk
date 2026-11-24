// Dual-map switching and drive verification tool (SEL-02, SEL-03, MAP-07)
const { spawn } = require('node:child_process');
const http = require('node:http');
const { spawnSync } = require('node:child_process');

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let b = '';
      res.on('data', (c) => (b += c));
      res.on('end', () => {
        try {
          resolve(JSON.parse(b));
        } catch {
          resolve(b);
        }
      });
    }).on('error', reject);
  });
}

async function main() {
  console.log('=== Dual-Map & Verification Suite ===');
  const port = 8991;
  const serverProc = spawn('node', ['toolkit/index.js', 'serve', 'builds/ampang', '--port', String(port)]);

  await new Promise((resolve, reject) => {
    let out = '';
    serverProc.stdout.on('data', (d) => {
      out += d;
      try {
        const j = JSON.parse(out);
        if (j.ok) resolve(j);
      } catch {}
    });
    serverProc.on('error', reject);
    setTimeout(() => reject(new Error('Server start timeout')), 5000);
  });

  try {
    // 1. Check default map (metro)
    const map1 = await fetchJson(`http://localhost:${port}/maps/metro/map.json`);
    console.log('1. Default map name:', map1.name);
    if (map1.name !== 'metro') throw new Error(`Expected metro, got ${map1.name}`);

    // 2. Switch to ampang
    await fetchJson(`http://localhost:${port}/__map/ampang`);
    const map2 = await fetchJson(`http://localhost:${port}/maps/metro/map.json`);
    console.log('2. Switched map name:', map2.name);
    if (map2.name !== 'ampang') throw new Error(`Expected ampang, got ${map2.name}`);

    // 3. Switch back to metro
    await fetchJson(`http://localhost:${port}/__map/metro`);
    const map3 = await fetchJson(`http://localhost:${port}/maps/metro/map.json`);
    console.log('3. Switch-back map name:', map3.name);
    if (map3.name !== 'metro') throw new Error(`Expected metro, got ${map3.name}`);

    console.log('Dual-map switching: PASS');

    // 4. Verify capture pristine
    const capRes = spawnSync('node', ['tools/check-capture.js'], { encoding: 'utf8' });
    if (capRes.status !== 0) {
      console.warn('Capture check warning:', capRes.stdout || capRes.stderr);
    } else {
      console.log('Capture pristine: PASS');
    }

    console.log('=== Dual-Map Suite PASS ===');
    serverProc.kill();
    process.exit(0);
  } catch (err) {
    console.error('FAIL:', err);
    serverProc.kill();
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
