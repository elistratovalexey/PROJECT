const repo = require('./repo');
// Каждое устройство пишет только свой файл — конфликтов записи нет.
async function run(d, storage, dev) {
  await storage.ensure();
  const files = await storage.list();
  let applied = 0, pulled = 0;
  for (const f of files) {
    if (!/\.jsonl$/i.test(f)) continue;
    const text = await storage.get(f);
    if (!text) continue;
    for (const line of text.split('\n')) {
      const s = line.trim(); if (!s) continue;
      let op; try { op = JSON.parse(s); } catch (e) { continue; }
      pulled++; applied += await repo.applyRemote(d, op);
    }
  }
  const mine = await d.all('SELECT * FROM ops WHERE dev=? ORDER BY t', [dev]);
  const body = mine.map((o) => JSON.stringify({ id: o.id, t: o.t, dev: o.dev, e: o.e, k: o.k, op: o.op, v: JSON.parse(o.v) })).join('\n');
  await storage.put('ops/' + dev + '.jsonl', body ? body + '\n' : '');
  return { applied, pulled, pushed: mine.length, files: files.length };
}
module.exports = { run };
