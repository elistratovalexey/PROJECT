// Единая точка команд интерфейса. Локальные данные + мост к базе Basa_project.
const repo = require('./repo');
const sched = require('./scheduler');

let DICT = { stages: {}, roles: {} };
try { const s = require('./schema'); DICT = { stages: s.STAGES || s.stages || {}, roles: s.ROLES || s.roles || {} }; } catch (e) {}
if (!Object.keys(DICT.stages).length) DICT.stages = {
  design: 'Конструирование', materials: 'Заказ материалов', procure_long: 'Заказ комплектующих (длинный срок)',
  procure_short: 'Заказ комплектующих (короткий срок)', manufacturing: 'Изготовление', assembly: 'Сборка',
  testing: 'Тестирование', transport: 'Транспортировка', installation: 'Монтаж', commissioning: 'ПНР',
  software: 'Написание программ', acceptance: 'Акт сдачи'
};
if (!Object.keys(DICT.roles).length) DICT.roles = {
  designer: 'Конструктор', technologist: 'Технолог', fitter: 'Слесарь', installer: 'Монтажник',
  purchaser: 'Снабженец', electronics: 'Электронщик', programmer: 'Программист'
};

const DEFAULTS = { basa_dir: 'BasaProject', sync_mode: 'off', sync_user: '', sync_root: 'ProjectManager', sync_folder: '', sync_interval: '15', device_name: '' };
const SET_KEYS = Object.keys(DEFAULTS);

function createApi(opts) {
  const d = opts.driver;
  const need = (name) => { if (!opts[name]) throw new Error('Команда недоступна в этой сборке: ' + name); return opts[name]; };

  async function ensureSettings() { await d.exec('CREATE TABLE IF NOT EXISTS pm_settings(k TEXT PRIMARY KEY, v TEXT)'); }
  async function hasTable(t) { try { return (await d.all("SELECT name FROM sqlite_master WHERE type='table' AND name=?", [t])).length > 0; } catch (e) { return false; } }
  async function readSettings() {
    await ensureSettings();
    const out = Object.assign({}, DEFAULTS);
    if (await hasTable('meta')) {
      try { (await d.all('SELECT k,v FROM meta')).forEach((r) => { if (SET_KEYS.includes(r.k) && r.v) out[r.k] = r.v; }); } catch (e) {}
    }
    try { (await d.all('SELECT k,v FROM pm_settings')).forEach((r) => { if (SET_KEYS.includes(r.k) && r.v !== null && r.v !== '') out[r.k] = r.v; }); } catch (e) {}
    if (!out.device_name) { try { out.device_name = require('os').hostname(); } catch (e) { out.device_name = 'Устройство'; } }
    return out;
  }
  async function writeSettings(patch) {
    await ensureSettings();
    const meta = await hasTable('meta');
    for (const k of SET_KEYS) {
      if (patch[k] === undefined) continue;
      const v = String(patch[k] == null ? '' : patch[k]);
      await d.run('INSERT INTO pm_settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', [k, v]);
      if (meta) { try { await d.run('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', [k, v]); } catch (e) {} }
    }
    if (patch.secret !== undefined && opts.setSecret) await opts.setSecret(String(patch.secret || ''));
  }

  async function localDataset(projectId) {
    const projects = await repo.list(d, 'projects');
    const project = projects.find((p) => String(p.id) === String(projectId)) || projects[0];
    if (!project) throw new Error('Проект не найден');
    const tasks = (await repo.list(d, 'tasks')).filter((t) => String(t.project_id) === String(project.id));
    const ids = new Set(tasks.map((t) => t.id));
    const deps = (await repo.list(d, 'deps')).filter((x) => ids.has(x.pred_id) && ids.has(x.succ_id));
    const resources = await repo.list(d, 'resources');
    const alloc = (await repo.list(d, 'assignments')).filter((a) => ids.has(a.task_id));
    return { project, tasks, deps, resources, alloc };
  }

  function enrich(ds, plan) {
    const byId = new Map((ds.resources || []).map((r) => [r.id, r]));
    const nameOf = (c) => c.name || c.resource || c.res_name ||
      (byId.get(c.resource_id) || {}).name || (byId.get(c.res_id) || {}).name || '—';
    const conflicts = (plan.conflicts || []).map((c) => Object.assign({}, c, { name: nameOf(c) }));
    const per = new Map();
    conflicts.forEach((c) => {
      const k = c.name;
      const cur = per.get(k) || { name: k, days: 0, max: 0, capacity: c.capacity || 1, first: c.date, last: c.date, tasks: new Set() };
      cur.days += 1; cur.max = Math.max(cur.max, Number(c.units) || 0);
      if (c.date && (!cur.first || c.date < cur.first)) cur.first = c.date;
      if (c.date && (!cur.last || c.date > cur.last)) cur.last = c.date;
      (Array.isArray(c.tasks) ? c.tasks : []).forEach((t) => cur.tasks.add(t));
      per.set(k, cur);
    });
    plan.conflicts = conflicts;
    plan.overload = Array.from(per.values()).map((x) => ({
      name: x.name, days: x.days, max: x.max, capacity: x.capacity, first: x.first, last: x.last, tasks: Array.from(x.tasks)
    })).sort((a, b) => b.days - a.days);
    plan.suggestions = (plan.suggestions || []).map((s) => String(s).replace(/undefined/g, '—'));
    return plan;
  }

  return async function api(method, args) {
    args = args || {};
    if (method === 'meta') return { version: opts.version || '3.4.0', platform: opts.platform || 'desktop', stages: DICT.stages, roles: DICT.roles };

    if (method === 'settings.get') {
      const s = await readSettings();
      s.has_secret = !!(opts.getSecret && (await opts.getSecret()));
      return s;
    }
    if (method === 'settings.set') { await writeSettings(args); const s = await readSettings(); s.has_secret = !!(opts.getSecret && (await opts.getSecret())); return s; }

    if (method === 'plan') return enrich(await localDataset(args.id), sched.plan(await localDataset(args.id)));

    if (method === 'basa.refresh') return need('basaRefresh')();
    if (method === 'basa.sync') return need('basaSync')();
    if (method === 'basa.project') { const ds = await need('basaProject')(args.id); return { dataset: ds, plan: enrich(ds, sched.plan(ds)) }; }
    if (method === 'basa.update') return need('basaWrite')('update', args);
    if (method === 'basa.create') return need('basaWrite')('create', args);
    if (method === 'basa.delete') return need('basaWrite')('delete', args);
    if (method === 'basa.parent') return need('basaWrite')('parent', args);
    if (method === 'basa.links') return need('basaWrite')('links', args);
    if (method === 'basa.link.add') return need('basaWrite')('link.add', args);
    if (method === 'basa.link.del') return need('basaWrite')('link.del', args);
    if (method === 'basa.fields') return need('basaFields')('list', args);
    if (method === 'basa.field.add') return need('basaFields')('add', args);
    if (method === 'basa.field.hide') return need('basaFields')('hide', args);
    if (method === 'basa.resp.list') return need('basaResp')('list', args);
    if (method === 'basa.resp.add') return need('basaResp')('add', args);
    if (method === 'basa.resp.update') return need('basaResp')('update', args);
    if (method === 'basa.resp.del') return need('basaResp')('del', args);
    if (method === 'basa.resp.import') return need('basaResp')('import', args);

    if (method === 'update.check') return require('./updater').check(opts.version || '0.0.0');
    if (method === 'update.install') return need('updateInstall')(args);

    const m = /^(projects|tasks|deps|resources|assignments)\.(list|save|delete)$/.exec(method);
    if (m) {
      const entity = m[1], op = m[2];
      const dev = await repo.deviceId(d);
      if (op === 'list') return repo.list(d, entity);
      if (op === 'save') return repo.save(d, entity, args.row || args, dev);
      const fn = repo.remove || repo.del || repo.delete;
      if (!fn) throw new Error('Удаление не поддерживается ядром');
      return fn(d, entity, args.id, dev);
    }
    throw new Error('Неизвестная команда: ' + String(method));
  };
}
module.exports = { createApi, DEFAULTS };