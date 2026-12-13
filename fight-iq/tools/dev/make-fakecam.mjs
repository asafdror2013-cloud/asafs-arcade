// Dev: builds a fake webcam video (Y4M) of the fighter performing defences, plus the ground truth.
//   node tools/dev/make-fakecam.mjs <work-dir>     (needs the local server on :8766 and ffmpeg)
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';
import { build } from 'esbuild';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const work = path.resolve(process.argv[2]);
const frames = path.join(work, 'frames');
fs.rmSync(frames, { recursive: true, force: true }); fs.mkdirSync(frames, { recursive: true });
await build({ entryPoints: [path.join(ROOT, 'tools/dev/fakecam.js')], bundle: true, format: 'esm', outfile: path.join(ROOT, 'tools/out/fakecam.bundle.js'), logLevel: 'error' });
fs.writeFileSync(path.join(ROOT, 'tools/out/fakecam.html'), '<body style="margin:0"><script type="module" src="fakecam.bundle.js"></script>');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 640, height: 480 } });
await p.goto('http://127.0.0.1:8766/tools/out/fakecam.html');
await p.waitForFunction(() => window.READY, null, { timeout: 60000 }).catch(async () => { throw new Error('fakecam page failed'); });
const total = await p.evaluate(() => window.TOTAL), plan = await p.evaluate(() => window.PLAN);
const n = Math.ceil(total * 30);
for (let i = 0; i < n; i++) {
  const url = await p.evaluate((t) => window.renderAt(t), i / 30);
  fs.writeFileSync(path.join(frames, `f${String(i).padStart(4, '0')}.png`), Buffer.from(url.split(',')[1], 'base64'));
}
await b.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', path.join(frames, 'f%04d.png'), '-pix_fmt', 'yuv420p', path.join(work, 'fakecam.y4m')]);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', path.join(frames, 'f%04d.png'), '-pix_fmt', 'yuv420p', '-vf', 'scale=320:-2', path.join(work, 'fakecam.mp4')]);
fs.writeFileSync(path.join(work, 'fakecam.json'), JSON.stringify({ total, plan }));
console.log(`frames: ${n}, video: ${(fs.statSync(path.join(work, 'fakecam.y4m')).size / 1e6).toFixed(0)} MB`);
