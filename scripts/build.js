const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist');
fs.mkdirSync(out, { recursive: true });
for (const file of ['index.html', 'app.js']) {
  fs.copyFileSync(path.join(root, file), path.join(out, file));
}
console.log('CampusFind frontend copied to dist/.');
