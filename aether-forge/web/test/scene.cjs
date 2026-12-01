// usage: node test/scene.cjs <prefix> <script-json> [w h]
// script: [["title"], ["start"], ["run", secs], ["shot"], ["god", true], ["spawn","Brute"], ["eval","js"]]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [, , prefix, scriptJson, w = '1280', h = '720', query = 'bot=1'] = process.argv;
  const script = JSON.parse(scriptJson);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: +w, height: +h } });
  const logs = [];
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  page.on('console', m => { if (!/GPU stall|GL Driver|ERR_FAILED/.test(m.text())) logs.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => logs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 8).join('\n')));
  await page.goto('file://' + path.resolve('../../g/aether-forge.html') + '?manual=1&' + query);
  await page.waitForFunction(() => window.__ready);
  let n = 0;
  for (const [cmd, arg] of script) {
    if (cmd === 'start') await page.evaluate(() => window.__af.start());
    else if (cmd === 'run') await page.evaluate(k => window.__af.step(Math.round(k * 60)), arg);
    else if (cmd === 'god') await page.evaluate(v => window.__af.god(v), arg);
    else if (cmd === 'spawn') await page.evaluate(k => window.__af.spawn(k), arg);
    else if (cmd === 'eval') console.log('eval:', JSON.stringify(await page.evaluate(arg)));
    else if (cmd === 'wait') await page.waitForTimeout(arg * 1000);
    else if (cmd === 'shot') { await page.evaluate(() => window.__af.step(1)); await page.screenshot({ path: `${prefix}${++n}.png`, timeout: 120000 }); }
  }
  console.log(logs.slice(0, 30).join('\n'));
  await browser.close();
})();
