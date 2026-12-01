// usage: node test/shot.cjs <html> <out.png> [query] [w] [h]
const { chromium } = require('playwright');
(async () => {
  const [, , html, out, query = '', w = '1280', h = '720'] = process.argv;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: +w, height: +h } });
  const logs = [];
  page.on('console', m => logs.push(m.type() + ': ' + m.text()));
  page.on('pageerror', e => logs.push('PAGEERROR: ' + e.message + '\n' + e.stack));
  await page.goto('file://' + require('path').resolve(html) + (query ? '?' + query : ''));
  try { await page.waitForFunction(() => window.__ready, null, { timeout: 60000 }); } catch (e) { logs.push('timeout waiting for __ready'); }
  await page.screenshot({ path: out });
  console.log(logs.join('\n'));
  await browser.close();
})();
