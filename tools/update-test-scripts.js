const fs = require('node:fs');

const files = [
  'tools/run-verify.js',
  'tools/verify-boot.js',
  'tools/verify-drive.js',
  'tools/verify-drive2.js',
  'tools/verify-gameplay.js',
  'toolkit/lib/verify.js'
];

for (const f of files) {
  if (fs.existsSync(f)) {
    let content = fs.readFileSync(f, 'utf8');
    content = content.replace(/'text=THROUGH THE GLASS'/g, "'text=/THROUGH THE LOOKING GLASS|THROUGH THE GLASS/i'");
    content = content.replace(/"text=THROUGH THE GLASS"/g, "'text=/THROUGH THE LOOKING GLASS|THROUGH THE GLASS/i'");
    fs.writeFileSync(f, content, 'utf8');
    console.log('Updated verification selector in:', f);
  }
}
