import fs from 'node:fs';
const p = 'desktop/ui/index.html';
const s = fs.readFileSync(p, 'utf8');
const bad = /type\s*=\s*["']module["']/i.test(s) || /<script[^>]+src=/i.test(s);
if (bad || s.length < 100000) { console.error('Сборка не встроена:', { bad, size: s.length }); process.exit(1); }
console.log('OK: однофайловая сборка,', Math.round(s.length / 1024), 'КБ');