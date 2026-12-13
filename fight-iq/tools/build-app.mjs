// Bundles the app (src/app/main.js + three.js) into fight-iq/app.js.
// MediaPipe is not bundled: it is loaded from its CDN when the camera starts.
import path from 'path';
import { build } from 'esbuild';

export async function buildApp(ROOT, { minify = true } = {}) {
  const r = await build({
    entryPoints: [path.join(ROOT, 'src/app/main.js')], bundle: true, format: 'esm', target: 'es2020', minify,
    outfile: path.join(ROOT, 'app.js'), logLevel: 'warning', legalComments: 'none', metafile: true,
  });
  const bytes = Object.values(r.metafile.outputs)[0].bytes;
  console.log(`app.js: ${(bytes / 1024).toFixed(0)} KB`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  await buildApp(ROOT, { minify: !process.argv.includes('--dev') });
}
