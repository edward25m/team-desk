// Turns src/team-desk.html (the page as published in Claude) into
// app/index.html for the desktop app: loads the desktop shim first and uses
// local copies of the Excel library and fonts so everything works offline.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const app = path.join(root, 'app');
const nm = path.join(root, 'node_modules');
let html = fs.readFileSync(path.join(root, 'src', 'team-desk.html'), 'utf8');

function swap(re, to, what) {
  if (!re.test(html)) throw new Error('prepare: could not find ' + what + ' in src/team-desk.html');
  html = html.replace(re, to);
}
function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b); else fs.copyFileSync(a, b);
  }
}

// 1. desktop shim before anything else
swap(/<head>/, '<head>\n<script src="td-shim.js"></script>', '<head>');

// 2. Excel library
fs.mkdirSync(path.join(app, 'vendor'), { recursive: true });
fs.copyFileSync(path.join(nm, 'xlsx-js-style', 'dist', 'xlsx.bundle.js'), path.join(app, 'vendor', 'xlsx.bundle.js'));
swap(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/xlsx-js-style@[^"]+"><\/script>/, '<script src="vendor/xlsx.bundle.js"></script>', 'the Excel library script');

// 3. fonts
const fonts = [['figtree', ['400', '500', '600', '700', '800']], ['bricolage-grotesque', ['500', '700']]];
const links = [];
for (const [name, weights] of fonts) {
  const from = path.join(nm, '@fontsource', name);
  const to = path.join(app, 'fonts', name);
  copyDir(path.join(from, 'files'), path.join(to, 'files'));
  for (const w of weights) {
    const css = w + '.css';
    if (!fs.existsSync(path.join(from, css))) continue;
    fs.copyFileSync(path.join(from, css), path.join(to, css));
    links.push(`<link rel="stylesheet" href="fonts/${name}/${css}">`);
  }
}
html = html.replace(/<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com">\s*/, '');
swap(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>/, links.join('\n'), 'the Google Fonts link');

// 4. icon for the window
fs.copyFileSync(path.join(root, 'build', 'icon.png'), path.join(app, 'icon.png'));

fs.writeFileSync(path.join(app, 'index.html'), html);
console.log('prepare: app/index.html ready (' + Math.round(html.length / 1024) + ' KB)');
