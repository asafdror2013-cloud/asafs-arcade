// Wraps the bundle into the single-file arcade page (g/aether-forge.html) with the arcade's
// copyright wrapper (copied verbatim from an existing arcade game, retargeted to this game).
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('../..');
const TITLE = 'Aether Forge';

export function assemble(js) {
  const ref = fs.readFileSync(path.join(ROOT, 'g/rift-breaker.html'), 'utf8');
  const a = ref.indexOf('<script>'), b = ref.indexOf('</script>') + '</script>'.length;
  let wrapper = ref.slice(a, b);
  wrapper = wrapper.replace('"id": "rift-breaker"', '"id": "aether-forge"').replace('"mark": "bc"', '"mark": "bc"');
  if (!wrapper.includes('"id": "aether-forge"')) throw new Error('wrapper id not replaced');
  const css = fs.readFileSync('src/ui.css', 'utf8').replace(/\n\s*/g, '\n');
  const icon = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%230a0816'/%3E%3Cpath d='M14 44 h36 l-4 8 h-28 z' fill='%23c58642'/%3E%3Cpath d='M20 34 h24 v10 h-24 z' fill='%233a3e4e'/%3E%3Cpath d='M32 6 L39 22 L32 32 L25 22 Z' fill='%2346e1ff' stroke='%23d8f8ff' stroke-width='2' stroke-linejoin='round'/%3E%3C/svg%3E";
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<!--
  © 2026 Asaf. All rights reserved.
  "${TITLE}" is free to play. You may not copy, edit, re-upload, sell, or present this game,
  or any part of it, as your own without Asaf's permission.
-->
<meta name="author" content="Asaf">
<meta name="copyright" content="© 2026 Asaf. All rights reserved.">
${wrapper}
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title>${TITLE}</title>
<meta name="description" content="Fight waves with combos, dashes and parries, mine glowing crystals, and forge your blade on a floating arena.">
<link rel="icon" href="${icon}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@700;800;900&family=Rajdhani:wght@500;600;700&display=swap" rel="stylesheet">
<style>
${css}
</style>
</head>
<body>
<div id="app"></div>
<script>
${js}
</script>
</body>
</html>
`;
  const out = path.join(ROOT, 'g/aether-forge.html');
  fs.writeFileSync(out, html);
  console.log('wrote', out, html.length, 'bytes');
}
