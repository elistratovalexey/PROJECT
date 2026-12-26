// Облако Mail: https://webdav.cloud.mail.ru, логин = почта, пароль = пароль внешнего приложения.
function b64(str) {
  if (typeof Buffer !== 'undefined') return Buffer.from(str, 'utf8').toString('base64');
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c >= 0xd800 && c <= 0xdbff) { const c2 = str.charCodeAt(++i); const cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
      bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)); }
    else bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b1 = bytes[i], b2 = bytes[i + 1], b3 = bytes[i + 2];
    out += chars[b1 >> 2] + chars[((b1 & 3) << 4) | ((b2 || 0) >> 4)];
    out += b2 === undefined ? '=' : chars[((b2 & 15) << 2) | ((b3 || 0) >> 6)];
    out += b3 === undefined ? '=' : chars[b3 & 63];
  }
  return out;
}
function createWebDAV(cfg) {
  const base = (cfg.url || 'https://webdav.cloud.mail.ru').replace(/\/+$/, '');
  const root = String(cfg.root || 'ProjectManager').replace(/^\/+|\/+$/g, '');
  const auth = 'Basic ' + b64((cfg.user || '') + ':' + (cfg.pass || ''));
  const url = (p) => base + '/' + root + '/' + p;
  const req = (method, p, body, headers) => fetch(url(p), { method, headers: Object.assign({ Authorization: auth }, headers || {}), body });
  const err = (op, r) => new Error(op + ' → HTTP ' + r.status + (r.status === 401 ? ' (нужен пароль внешнего приложения, не пароль почты)' : ''));
  return {
    async check() { const r = await req('PROPFIND', '', null, { Depth: '0' }); if (![200, 207, 404].includes(r.status)) throw err('Проверка облака', r); return true; },
    async ensure() {
      for (const p of ['', 'ops/']) {
        const r = await req('MKCOL', p);
        if (![200, 201, 204, 301, 405].includes(r.status)) throw err('Создание папки ' + (p || root), r);
      }
    },
    async list() {
      const r = await req('PROPFIND', 'ops/', null, { Depth: '1' });
      if (r.status === 404) return [];
      if (![200, 207].includes(r.status)) throw err('Список файлов', r);
      const xml = await r.text(); const out = []; const re = /<[^>]*href[^>]*>([^<]+)<\/[^>]*href>/gi; let m;
      while ((m = re.exec(xml))) {
        const name = decodeURIComponent(m[1]).split('/').filter(Boolean).pop();
        if (name && /\.jsonl$/i.test(name)) out.push('ops/' + name);
      }
      return Array.from(new Set(out));
    },
    async getBinary(name) {
      const r = await req('GET', name);
      if (!r.ok) throw err('Чтение ' + name, r);
      return new Uint8Array(await r.arrayBuffer());
    },
    async get(name) { const r = await req('GET', name); if (r.status === 404) return ''; if (!r.ok) throw err('Чтение ' + name, r); return r.text(); },
    async put(name, text) { const r = await req('PUT', name, text, { 'Content-Type': 'application/json; charset=utf-8' }); if (![200, 201, 204].includes(r.status)) throw err('Запись ' + name, r); }
  };
}
module.exports = { createWebDAV, b64 };
