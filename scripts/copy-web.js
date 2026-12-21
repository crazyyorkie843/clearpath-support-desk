// Copies the web app (the files GitHub Pages serves) into a folder for the desktop or Android build.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const dest = path.resolve(process.argv[2]);
const files = ['index.html', 'styles.css', 'app.js', 'platform.js', 'db.js', 'csv.js', 'board.js', 'playbook.js', 'manifest.webmanifest', 'sw.js'];
fs.rmSync(dest, { recursive: true, force: true });
fs.mkdirSync(path.join(dest, 'icons'), { recursive: true });
for (const f of files) fs.copyFileSync(path.join(root, f), path.join(dest, f));
for (const f of fs.readdirSync(path.join(root, 'icons'))) fs.copyFileSync(path.join(root, 'icons', f), path.join(dest, 'icons', f));
console.log('Copied web app to', dest);
