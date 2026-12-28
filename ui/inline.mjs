import fs from 'node:fs';
import path from 'node:path';
const dir = path.resolve('../desktop/ui');
const idx = path.join(dir, 'index.html');
let html = fs.readFileSync(idx, 'utf8');
const jsFile = path.join(dir, 'app.js');
const cssFile = path.join(dir, 'app.css');
const js = fs.existsSync(jsFile) ? fs.readFileSync(jsFile, 'utf8') : '';
const css = fs.existsSync(cssFile) ? fs.readFileSync(cssFile, 'utf8') : '';
if (!js) { console.error('Не найден app.js'); process.exit(1); }
const safe = js.replace(/<\/script/gi, '<\\/script');
html = html.replace(/<script[^>]*src="\.\/app\.js"[^>]*><\/script>/, () => '<script>' + safe + '</script>');
if (css) html = html.replace(/<link[^>]*href="\.\/app\.css"[^>]*>/, () => '<style>' + css + '</style>');
if (html.includes('src="./app.js"')) { console.error('Скрипт не встроен'); process.exit(1); }
fs.writeFileSync(idx, html);
console.log('Встроено:', Math.round(js.length/1024), 'КБ JS,', Math.round(css.length/1024), 'КБ CSS');