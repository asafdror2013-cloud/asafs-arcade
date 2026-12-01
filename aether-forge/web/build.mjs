// Bundles the browser game. usage: node build.mjs [test]
import * as esbuild from 'esbuild';
import fs from 'node:fs';
const mode = process.argv[2] || 'game';
const entry = mode === 'test' ? 'src/test_render.js' : 'src/main.js';
const res = await esbuild.build({ entryPoints: [entry], bundle: true, minify: mode !== 'test', format: 'iife', target: 'es2019', write: false, legalComments: 'none', loader: { '.json': 'json' } });
const js = res.outputFiles[0].text;
if (mode === 'test') {
  fs.writeFileSync('test/render.html', `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;overflow:hidden;background:#000}</style></head><body><script>${js}</script></body></html>`);
  console.log('test/render.html', js.length);
} else {
  const { assemble } = await import('./assemble.mjs');
  assemble(js);
}
