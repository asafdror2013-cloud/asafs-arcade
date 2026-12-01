// usage: node test/soak.cjs <seconds> [query]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [, , secs = '300', query = 'bot=1'] = process.argv;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const logs = [];
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  page.on('console', m => { if (!/GPU stall|GL Driver|ERR_FAILED/.test(m.text())) logs.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => logs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 8).join('\n')));
  await page.goto('file://' + path.resolve('../../g/aether-forge.html') + '?manual=1&dpr=0.5&' + query);
  await page.waitForFunction(() => window.__ready);
  const res = await page.evaluate(async total => {
    const a = window.__af, W = a.W;
    const log = [];
    let runs = 0, maxWave = 0, deaths = 0;
    a.start();
    let lastPhase = '';
    for (let f = 0; f < total * 60; f += 60) {
      a.step(60);
      maxWave = Math.max(maxWave, W.wave);
      if (W.phase !== lastPhase) { log.push(Math.round(f / 60) + 's ' + W.phase + ' w' + W.wave + ' hp' + Math.round(W.player.hp)); lastPhase = W.phase; }
      if (W.lastSummary) { deaths++; log.push('summary ' + JSON.stringify(W.lastSummary)); W.lastSummary = null; runs++; a.start(); }
    }
    const p = W.player;
    return { audio: a.Sfx.state(), maxWave, deaths, wave: W.wave, phase: W.phase, hp: p.hp, ore: p.ore, build: p.build, weapon: p.weaponId, bot: a.bot.stats, enemies: a.Enemies.count(), log: log.slice(-40) };
  }, +secs);
  console.log(JSON.stringify(res, null, 1));
  console.log(logs.slice(0, 40).join('\n'));
  await browser.close();
})();
