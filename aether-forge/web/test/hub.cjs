const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const logs = [];
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  page.on('console', m => { if (!/GPU stall|GL Driver|ERR_FAILED/.test(m.text())) logs.push('[top] ' + m.type() + ': ' + m.text()); });
  page.on('pageerror', e => logs.push('PAGEERROR top: ' + e.message));
  await page.goto('file://' + path.resolve('../../index.html'));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test/hub1.png' });
  await page.click('#card-aether-forge');
  await page.waitForTimeout(6000);
  const frames = page.frames().map(f => f.url().split('/').slice(-2).join('/'));
  console.log('frames', frames);
  const gf = page.frames().find(f => f.url().includes('aether-forge'));
  if (gf) {
    gf.on && 0;
    const st = await gf.evaluate(() => ({ ready: !!window.__ready, hub: window.__ASAF_HUB__, title: document.title, screen: document.querySelector('.screen.on') && document.querySelector('.screen.on').id }));
    console.log('game', JSON.stringify(st));
  }
  await page.screenshot({ path: 'test/hub2.png' });
  console.log(logs.join('\n'));
  await browser.close();
})();
