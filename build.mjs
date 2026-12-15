// Bundles src/ into one self-contained dist/index.html. --serve also previews it.
import { rolldown } from 'rolldown';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';

async function build() {
  const b = await rolldown({ input: 'src/app.jsx', transform: { define: { 'process.env.NODE_ENV': '"production"' }, jsx: { runtime: 'automatic' } } });
  const { output } = await b.generate({ format: 'iife', minify: true });
  const js = output[0].code.replace(/<\/script/gi, '<\\/script');
  const html = readFileSync('src/index.html', 'utf8')
    .replace('/*CSS*/', () => readFileSync('src/style.css', 'utf8'))
    .replace('/*JS*/', () => js);
  mkdirSync('dist', { recursive: true });
  writeFileSync('dist/index.html', html);
  mkdirSync('docs', { recursive: true });
  writeFileSync('docs/index.html', html); // GitHub Pages can serve this folder
  return html;
}
const html = await build();
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB`);
if (process.argv.includes('--serve')) {
  createServer(async (_, res) => {
    try { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(await build()); }
    catch (e) { console.error(e); res.end(`<pre>${String(e).replace(/</g, '&lt;')}</pre>`); }
  }).listen(5210, () => console.log('http://localhost:5210'));
}
