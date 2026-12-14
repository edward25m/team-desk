// Turns src/team-desk.html (the page as published in Claude) into
// app/index.html + app/page.js for the desktop app: loads the desktop shim
// first, uses local copies of the Excel and PowerPoint libraries and the
// fonts so everything works offline, and moves the page's script into its
// own file so Electron can cache it compiled (faster start-up).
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

// 2. Excel and PowerPoint libraries, local. They are only used when you
//    import or download something, so they load after the page is drawn.
fs.mkdirSync(path.join(app, 'vendor'), { recursive: true });
fs.copyFileSync(path.join(nm, 'xlsx-js-style', 'dist', 'xlsx.bundle.js'), path.join(app, 'vendor', 'xlsx.bundle.js'));
fs.copyFileSync(path.join(nm, 'pptxgenjs', 'dist', 'pptxgen.bundle.js'), path.join(app, 'vendor', 'pptxgen.bundle.js'));
swap(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/xlsx-js-style@[^"]+"><\/script>/, '<script defer src="vendor/xlsx.bundle.js"></script>', 'the Excel library script');
swap(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/pptxgenjs@[^"]+"><\/script>/, '<script defer src="vendor/pptxgen.bundle.js"></script>', 'the PowerPoint library script');
// the background Excel reader also uses the local copy
html = html.replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/xlsx-js-style@[\d.]+\/dist\/xlsx\.bundle\.js/g, 'app://teamdesk/vendor/xlsx.bundle.js');
if (/cdn\.jsdelivr\.net/.test(html)) throw new Error('prepare: an online library link is left in the page');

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

// 4. the page's own script in its own file (Electron caches it compiled)
const open = html.lastIndexOf('<script>\n');
const close = html.lastIndexOf('</script>');
if (open < 0 || close < open) throw new Error('prepare: could not find the page script');
fs.writeFileSync(path.join(app, 'page.js'), html.slice(open + '<script>\n'.length, close));
html = html.slice(0, open) + '<script src="page.js"></script>' + html.slice(close + '</script>'.length);

// 5. icon for the window, slide backgrounds for PowerPoint downloads
fs.copyFileSync(path.join(root, 'build', 'icon.png'), path.join(app, 'icon.png'));
for (const k of ['title', 'content', 'end']) fs.copyFileSync(path.join(root, 'src', `bg-${k}.jpg`), path.join(app, `bg-${k}.jpg`));

fs.writeFileSync(path.join(app, 'index.html'), html);
console.log('prepare: app/index.html ready (' + Math.round(html.length / 1024) + ' KB + page.js)');
