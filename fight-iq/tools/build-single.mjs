// Packs the whole trainer into ONE html file: dist/FightIQ.html.
// Inlines app.js (three.js + the app), the Blender models (base64) and the icon,
// so it opens by double-click (file://) with no server. Only the webcam pose model
// (MediaPipe, ~25 MB) is still fetched from its CDN when the camera starts.
import fs from 'fs';
import path from 'path';

export function buildSingle(ROOT) {
  const read = (f) => fs.readFileSync(path.join(ROOT, f));
  let html = read('index.html').toString();
  let js = read('app.js').toString();
  // keep the inline script from ending early
  js = js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

  const icon = 'data:image/svg+xml;base64,' + read('icon.svg').toString('base64');
  const assets = ['arena.glb', 'fighter.glb'].map((f) =>
    `<script type="application/octet-stream" data-asset="${f}">${read('assets/' + f).toString('base64')}</script>`).join('\n');

  const swap = (a, b) => { if (!html.includes(a)) throw new Error('index.html changed: ' + a); html = html.replace(a, () => b); };
  swap('<link rel="manifest" href="manifest.webmanifest">\n', '');
  swap('href="icon.svg"', `href="${icon}"`);
  swap('<script type="module" src="app.js"></script>', `${assets}\n<script type="module">\n${js}\n</script>`);

  fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
  const out = path.join(ROOT, 'dist/FightIQ.html');
  fs.writeFileSync(out, html);
  console.log(`dist/FightIQ.html: ${(fs.statSync(out).size / 1024 / 1024).toFixed(1)} MB`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  buildSingle(path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'));
}
