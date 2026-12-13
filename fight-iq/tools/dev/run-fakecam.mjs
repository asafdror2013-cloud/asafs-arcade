// Dev: runs the real app (camera -> MediaPipe -> classifier) on the fake webcam video and lists
// what it detected against what the video shows.
//   node tools/dev/run-fakecam.mjs <work-dir> <site-url> [seconds]
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const work = path.resolve(process.argv[2]);
const site = process.argv[3];
const secs = +(process.argv[4] || 60);
const truth = JSON.parse(fs.readFileSync(path.join(work, 'fakecam.json'), 'utf8'));
const b = await chromium.launch({
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${path.join(work, 'fakecam.y4m')}`,
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
});
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
p.on('pageerror', (e) => errors.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await p.goto(`${site}index.html?auto=camera&test=detect&mp=/mp&model=/models/pose_landmarker_full.task`);
const t0 = Date.now();
let last = '';
while (Date.now() - t0 < 90000) {
  const st = await p.evaluate(() => ({ state: window.FIQ.state, msg: document.querySelector('#calib-msg').textContent, fps: window.FIQ.tracker && window.FIQ.tracker.fps, d: window.FIQ.tracker && window.FIQ.tracker.delegate }));
  const s = `${st.state} | ${st.msg} | ${st.d} ${Math.round(st.fps || 0)} fps`;
  if (s !== last) { console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', s); last = s; }
  if (st.state === 'monitor') break;
  await p.waitForTimeout(500);
}
await p.screenshot({ path: path.join(work, 'fakecam_calibrated.png') });
const tStart = await p.evaluate(() => performance.now());
await p.waitForTimeout(secs * 1000);
const out = await p.evaluate(() => ({ trace: window.FIQ.trace, log: window.FIQ.log, fps: window.FIQ.tracker.fps, infer: window.FIQ.tracker.inferMs, clock: window.FIQ.tracker.captureClock }));
console.log(`camera ${Math.round(out.fps)} fps, inference ${Math.round(out.infer)} ms, clock: ${out.clock}`);
const starts = out.log.filter((e) => e.kind === 'start' && e.onset >= tStart);
let prev = null;
const seq = [];
for (const e of starts) { if (prev && e.onset - prev.onset < 300 && e.type === prev.type) continue; seq.push(e); prev = e; }
console.log('detected (s since monitoring began, type, onset->reached ms):');
for (const e of seq) console.log(`  ${((e.onset - tStart) / 1000).toFixed(2).padStart(6)}  ${e.type.padEnd(10)} ${Math.round(e.reached - e.onset)} ms`);
console.log('video plays, each loop:', truth.plan.map((x) => x.id.slice(3)).join(' -> '));
fs.writeFileSync(path.join(work, 'trace.json'), JSON.stringify({ tStart, trace: out.trace, log: out.log, truth }));
console.log('errors:', errors.length ? errors.slice(0, 5) : 'none');
await b.close();
