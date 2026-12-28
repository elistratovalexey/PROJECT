import fs from 'node:fs';
import path from 'node:path';
const dir = path.resolve('../desktop/ui');
const idx = path.join(dir, 'index.html');
let html = fs.readFileSync(idx, 'utf8');
const readIf = (f) => { const p = path.join(dir, f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''; };
html = html.replace(/<script\b([^>]*)><\/script>/gi, (m, attrs) => {
  const src = /src\s*=\s*["']([^"']+)["']/i.exec(attrs);
  if (!src) return m;
  const file = src[1].replace(/^\.?\//, '');
  const code = readIf(file);
  if (!code) { console.error('Нет файла бандла:', file); process.exit(1); }
  return '<script>' + code.replace(/<\/script/gi, '<\\/script') + '</script>';
});
html = html.replace(/<link\b[^>]*>/gi, (m) => {
  const href = /href\s*=\s*["']([^"']+)["']/i.exec(m);
  if (!href || !/\.css$/i.test(href[1])) return m;
  const css = readIf(href[1].replace(/^\.?\//, ''));
  return css ? '<style>' + css + '</style>' : m;
});
if (/type\s*=\s*["']module["']/i.test(html) || /<script[^>]+src=/i.test(html)) {
  console.error('Остались внешние или модульные скрипты'); process.exit(1);
}
fs.writeFileSync(idx, html);
console.log('OK: однофайловая сборка,', Math.round(html.length / 1024), 'КБ');