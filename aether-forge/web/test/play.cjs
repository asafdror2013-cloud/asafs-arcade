// usage: node test/play.cjs <seconds> <shotPrefix> [query] [shots=4] [w h]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [, , secs = '20', prefix = 'test/p', query = 'bot=1', shots = '4', w = '1280', h = '720'] = process.argv;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: +w, height: +h } });
  const logs = [];
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  page.on('console', m => { if (!/GPU stall|GL Driver/.test(m.text())) logs.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => logs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 6).join('\n')));
  await page.goto('file://' + path.resolve('../../g/aether-forge.html') + '?manual=1&' + query);
  await page.waitForFunction(() => window.__ready, null, { timeout: 60000 }).catch(() => logs.push('no __ready'));
  await page.evaluate(() => { window.__af.start(); });
  const total = Math.round(+secs * 60), n = +shots;
  const t0 = Date.now();
  for (let i = 1; i <= n; i++) {
    await page.evaluate(k => window.__af.step(k), Math.round(total / n));
    await page.screenshot({ path: `${prefix}${i}.png` });
    const st = await page.evaluate(() => { const a = window.__af, W = a.W, p = W.player; return { wave: W.wave, phase: W.phase, hp: Math.round(p.hp), dead: p.dead, ore: p.ore, enemies: a.Enemies.count(), kills: p.run.kills, parries: p.run.parries, forged: p.forgeCount, bot: a.bot.stats, state: p.state, weapon: p.weaponId }; });
    console.log('t=' + Math.round(i * +secs / n) + 's', JSON.stringify(st));
  }
  console.log('wall', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  console.log(logs.slice(0, 30).join('\n'));
  await browser.close();
})();
