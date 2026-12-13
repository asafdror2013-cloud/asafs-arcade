// Dev check: runs a short keyboard-mode session in Chromium with a bot that reacts to the
// opponent's attacks, then screenshots the session and the report.
//   node tools/dev/run-keys.mjs <out-dir> [base-url]
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] || '.';
const base = process.argv[3] || 'http://127.0.0.1:8766/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(base + 'index.html?auto=keys&rounds=1&roundSec=30&restSec=3&countdown=800&seed=11');
await page.waitForFunction(() => window.FIQ && window.FIQ.session, null, { timeout: 60000 });
// the bot: on time for most attacks, late for some, nothing for some, never reacts to feints
await page.evaluate(() => {
  const KEY = { SLIP_L: 'ArrowLeft', SLIP_R: 'ArrowRight', DUCK: 'ArrowDown', LEAN: 'ArrowUp', STEP_BACK: 'KeyX', PIVOT_L: 'KeyQ', PIVOT_R: 'KeyE', BLOCK: 'Space', CHECK: 'KeyK', CATCH: 'KeyL', PARRY: 'KeyU', FRAME: 'KeyF' };
  const seen = new Set(); let n = 0;
  const key = (type, code, shift = false) => window.dispatchEvent(new KeyboardEvent(type, { code, shiftKey: shift, bubbles: true }));
  window.BOT = [];
  setInterval(() => {
    const j = window.FIQ.judge; if (!j) return;
    for (const p of j.pending) {
      if (seen.has(p) || p.feint) continue;
      seen.add(p); n++;
      const plan = n % 7 === 3 ? 'none' : n % 5 === 4 ? 'late' : 'ok';
      window.BOT.push({ name: p.move.name, plan });
      if (plan === 'none') continue;
      const code = KEY[p.move.def[0]];
      const dur = p.tImpact - p.tTel;
      const press = p.tTel + (plan === 'late' ? dur + 120 : Math.min(dur * 0.45, 260));
      const counter = plan === 'ok' && n % 2 === 0;
      const rec = window.BOT[window.BOT.length - 1]; rec.planned = Math.round(press - p.tTel);
      setTimeout(() => { rec.actual = Math.round(performance.now() - p.tTel); key('keydown', code); }, Math.max(0, press - performance.now()));
      setTimeout(() => {
        key('keyup', code);
        if (counter) { key('keydown', 'Digit2', n % 4 === 0); setTimeout(() => key('keyup', 'Digit2'), 120); }
      }, Math.max(0, p.tImpact + 160 - performance.now()));
    }
  }, 15);
});
// screenshot mid-telegraph of an attack
await page.waitForFunction(() => window.FIQ.judge && window.FIQ.judge.pending.some((p) => !p.feint && performance.now() > p.tTel + 0.6 * (p.tImpact - p.tTel) && performance.now() < p.tImpact), null, { timeout: 30000, polling: 5 });
await page.screenshot({ path: `${out}/keys_telegraph.png` });
await page.waitForFunction(() => window.FIQ.state === 'report', null, { timeout: 120000 });
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/keys_report.png` });
const res = await page.evaluate(() => ({
  bot: window.BOT,
  results: window.FIQ.judge.results.map((r) => ({ name: r.name, kind: r.kind, outcome: r.outcome, rt: r.rt && Math.round(r.rt), answer: r.answer, counter: r.counter && { type: r.counter.type, latency: Math.round(r.counter.latency), dropped: r.counter.dropped } })),
  findings: window.FIQ.report.findings.map((f) => f.text),
}));
console.log(JSON.stringify(res, null, 1));
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
