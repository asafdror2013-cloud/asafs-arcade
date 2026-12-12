// node tools/dev/shoot.mjs <out.png> <query>   — bundles sheet.js and screenshots it
import { build } from 'esbuild';
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'fs';
const [out, query = ''] = process.argv.slice(2);
const r = await build({ entryPoints: [new URL('./sheet.js', import.meta.url).pathname], bundle: true, write: false, format: 'iife', logLevel: 'error' });
const html = `<!doctype html><body style="margin:0;background:#000"><script>${r.outputFiles[0].text}</script></body>`;
const tmp = '/tmp/claude-0/s/451783233736/scratchpad/sheet.html';
fs.writeFileSync(tmp, html);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1820, height: 1800 } });
p.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text()); });
p.on('pageerror', (e) => console.log('pageerror:', e.message));
await p.goto('file://' + tmp + '?' + query);
await p.waitForFunction('window.DONE', null, { timeout: 60000 });
await p.screenshot({ path: out, fullPage: true });
await b.close();
console.log('wrote', out);
