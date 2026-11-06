// Bundles the game into one self-contained HTML file.
//   node tools/build.mjs            -> dist/airlander.html (full document, open it offline)
//   node tools/build.mjs --fragment -> dist/airlander-fragment.html (no <html>/<head>/<body> wrapper,
//                                      for hosts that supply their own document skeleton)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const fragment = process.argv.includes('--fragment');
const html = read('index.html');
const between = (a, b) => html.slice(html.indexOf(a) + a.length, html.indexOf(b));
const head = between('<!--HEAD-->', '<!--/HEAD-->').replace('<link rel="stylesheet" href="css/style.css">', `<style>\n${read('css/style.css')}\n</style>`);
const body = between('<!--BODY-->', '<!--/BODY-->');
const scripts = [...between('<!--SCRIPTS-->', '<!--/SCRIPTS-->').matchAll(/src="([^"]+)"/g)]
  .map(m => `<script>\n${read(m[1]).replace(/<\/script/gi, '<\\/script')}\n</script>`).join('\n');
const out = fragment
  ? `${head}\n${body}\n${scripts}\n`
  : `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n${head}\n</head>\n<body>\n${body}\n${scripts}\n</body>\n</html>\n`;
mkdirSync(new URL('dist/', root), { recursive: true });
const file = fragment ? 'dist/airlander-fragment.html' : 'dist/airlander.html';
writeFileSync(new URL(file, root), out);
console.log(`wrote ${file} (${(out.length / 1024).toFixed(0)} KB)`);
