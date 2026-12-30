const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const vendorDir = path.join(rootDir, 'frontend', 'assets', 'vendor');

fs.mkdirSync(vendorDir, { recursive: true });

const copies = [
  {
    src: path.join(rootDir, 'node_modules', 'lucide', 'dist', 'umd', 'lucide.min.js'),
    dest: path.join(vendorDir, 'lucide.min.js')
  },
  {
    src: path.join(rootDir, 'node_modules', 'chart.js', 'dist', 'chart.umd.js'),
    dest: path.join(vendorDir, 'chart.umd.js')
  }
];

for (const item of copies) {
  if (!fs.existsSync(item.src)) {
    throw new Error(`Missing vendor source: ${item.src}. Run npm install first.`);
  }
  fs.copyFileSync(item.src, item.dest);
  console.log(`Copied ${path.basename(item.dest)}`);
}
