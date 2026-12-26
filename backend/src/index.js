const path = require('path');
const fs = require('fs');
const express = require('express');
const { db, STAGES, ROLES } = require('./db');
const sched = require('./scheduler');
const { seed } = require('./seed');

const app = express();
app.use(express.json({ limit: '2mb' }));
const PORT = Number(process.env.PM_PORT || 3000);
const VERSION = (() => {
  try { return fs.readFileSync(path.join(__dirname, '..', '..', 'VERSION'), 'utf8').trim(); } catch { return '1.0.0'; }
})();
const wrap = (res, fn) => { try { res.json(fn()); } catch (e) { res.status(400).json({ error: e.message }); } };

function crud(table, allowed) {
  const r = express.Router();
  r.get('/', (req, res) => wrap(res, () => {
    const f = allowed.find((k) => req.query[k] !== undefined);
    return f ? db.prepare(`SELECT * FROM ${table} WHERE ${f}=?`).all(req.query[f])
             : db.prepare(`SELECT * FROM ${table}`).all();
  }));
  r.post('/', (req, res) => wrap(res, () => {
    const keys = Object.keys(req.body).filter((k) => allowed.includes(k));
    if (!keys.length) throw new Error('Нет допустимых полей');
    const sql = `INSERT INTO ${table}(${keys.join(',')}) VALUES(${keys.map(() => '?').join(',')})`;
    const id = db.prepare(sql).run(keys.map((k) => req.body[k])).lastInsertRowid;
    return db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id);
  }));
  r.patch('/:id', (req, res) => wrap(res, () => {
    const keys = Object.keys(req.body).filter((k) => allowed.includes(k));
    if (!keys.length) throw new Error('Нет допустимых полей');
    db.prepare(`UPDATE ${table} SET ${keys.map((k) => k + '=?').join(',')} WHERE id=?`)
      .run([...keys.map((k) => req.body[k]), req.params.id]);
    return db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(req.params.id);
  }));
  r.delete('/:id', (req, res) => wrap(res, () => ({ deleted: db.prepare(`DELETE FROM ${table} WHERE id=?`).run(req.params.id).changes })));
  return r;
}

app.use('/api/projects', crud('projects', ['parent_id', 'name', 'start_date', 'deadline', 'priority', 'status']));
app.use('/api/tasks', crud('tasks', ['project_id', 'parent_id', 'name', 'stage', 'duration_days', 'not_before', 'progress', 'status']));
app.use('/api/deps', crud('deps', ['pred_id', 'succ_id', 'type', 'lag']));
app.use('/api/resources', crud('resources', ['name', 'role', 'department', 'capacity']));
app.use('/api/assignments', crud('assignments', ['task_id', 'resource_id', 'units']));

app.get('/api/meta', (req, res) => res.json({ stages: STAGES, roles: ROLES, version: VERSION }));
app.get('/api/version', (req, res) => res.json({ version: VERSION }));
app.get('/api/plan/:id', (req, res) => wrap(res, () => sched.plan(Number(req.params.id))));
app.get('/api/conflicts', (req, res) => wrap(res, () => sched.globalConflicts()));
app.post('/api/seed', (req, res) => wrap(res, () => seed()));
// Зафиксировать выровненный план: даты становятся ограничениями "не ранее"
app.post('/api/plan/:id/apply', (req, res) => wrap(res, () => {
  const pl = sched.plan(Number(req.params.id));
  const upd = db.prepare('UPDATE tasks SET not_before=? WHERE id=?');
  const tx = db.transaction(() => pl.tasks.forEach((t) => upd.run(t.level_start, t.id)));
  tx();
  return { applied: pl.tasks.length, finish: pl.finish_leveled };
}));

const STATIC = process.env.PM_STATIC || path.join(__dirname, '..', '..', 'frontend', 'dist');
if (fs.existsSync(STATIC)) {
  app.use(express.static(STATIC));
  app.get(/^\/(?!api).*/, (req, res) => res.sendFile(path.join(STATIC, 'index.html')));
}
app.use((req, res) => res.status(404).json({ error: 'not found' }));
app.listen(PORT, () => console.log(`Project Manager v${VERSION} → http://localhost:${PORT}`));
