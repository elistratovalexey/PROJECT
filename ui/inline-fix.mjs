import fs from 'node:fs';
import path from 'node:path';
const dir = ['../desktop/ui', 'desktop/ui'].find((d) => fs.existsSync(path.join(d, 'index.html')));
if (!dir) { console.error('Не найден desktop/ui/index.html'); process.exit(1); }
const idx = path.join(dir, 'index.html');
let html = fs.readFileSync(idx, 'utf8');
console.log('До:', html.length, 'байт');
const readIf = (f) => { const p = path.join(dir, f.replace(/^\.?\//, '')); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; };
let inlined = 0;
html = html.replace(/<script\b([^>]*)>\s*<\/script>/gi, (m, attrs) => {
  const m2 = /src\s*=\s*["']([^"']+)["']/i.exec(attrs);
  if (!m2) return m;
  const code = readIf(m2[1]);
  if (code === null) { console.error('НЕ НАЙДЕН файл:', m2[1]); process.exit(1); }
  inlined++;
  return '<script>' + code.replace(/<\/script/gi, '<\\/script') + '<\/script>';
});
html = html.replace(/<link\b[^>]*>/gi, (m) => {
  if (/modulepreload/i.test(m)) return '';
  const h = /href\s*=\s*["']([^"']+)["']/i.exec(m);
  if (!h || !/\.css$/i.test(h[1])) return m;
  const css = readIf(h[1]);
  return css === null ? m : '<style>' + css + '</style>';
});
html = html.replace(/<script\b([^>]*)>/gi, (m, a) => '<script' + a.replace(/\s*type\s*=\s*["']module["']/gi, '').replace(/\s*crossorigin(=["'][^"']*["'])?/gi, '') + '>');
const left = /<script[^>]+src=/i.test(html);
console.log('Встроено скриптов:', inlined, '| остались внешние:', left);
if (left) process.exit(1);
fs.writeFileSync(idx, html);
console.log('После:', html.length, 'байт');