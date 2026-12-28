const repo = require('./repo');
const sched = require('./scheduler');
const sync = require('./sync');
const { STAGES, ROLES, COLS } = require('./schema');
const DEFAULTS = { basa_dir: 'BasaProject', sync_mode: 'off', sync_user: '', sync_root: 'ProjectManager', sync_folder: '', sync_interval: '15', device_name: '' };

async function settings(d) {
  const o = {};
  for (const k of Object.keys(DEFAULTS)) o[k] = await repo.getMeta(d, k, DEFAULTS[k]);
  return o;
}
async function dataset(d, pid) {
  const projects = await repo.list(d, 'projects');
  const project = projects.find((p) => p.id === pid);
  if (!project) throw new Error('Проект не найден');
  const tasks = (await repo.list(d, 'tasks')).filter((t) => t.project_id === pid);
  const ids = new Set(tasks.map((t) => t.id));
  const deps = await repo.list(d, 'deps');
  const resources = await repo.list(d, 'resources');
  const alloc = (await repo.list(d, 'assignments')).filter((a) => ids.has(a.task_id)).map((a) => {
    const r = resources.find((x) => x.id === a.resource_id) || {};
    return { task_id: a.task_id, resource_id: a.resource_id, units: Number(a.units) || 1, name: r.name, role: r.role, capacity: Number(r.capacity) || 1 };
  });
  return { project, projects, tasks, deps, alloc, resources };
}
async function conflictsAll(d) {
  const projects = await repo.list(d, 'projects');
  const resources = await repo.list(d, 'resources');
  const asg = await repo.list(d, 'assignments');
  const agg = new Map();
  for (const p of projects) {
    const pl = sched.plan(await dataset(d, p.id));
    for (const t of pl.tasks) {
      for (const a of asg.filter((x) => x.task_id === t.id)) {
        const r = resources.find((x) => x.id === a.resource_id); if (!r) continue;
        const cur = new Date(t.level_start + 'T00:00:00Z'), end = new Date(t.level_end + 'T00:00:00Z');
        while (cur <= end) {
          if (cur.getUTCDay() !== 0 && cur.getUTCDay() !== 6) {
            const day = cur.toISOString().slice(0, 10), k = r.id + ':' + day;
            const item = agg.get(k) || { resource: r.name, role: ROLES[r.role] || r.role, date: day, capacity: Number(r.capacity) || 1, load: 0, items: [] };
            item.load += Number(a.units) || 1; item.items.push(p.name + ' / ' + t.name); agg.set(k, item);
          }
          cur.setUTCDate(cur.getUTCDate() + 1);
        }
      }
    }
  }
  return Array.from(agg.values()).filter((x) => x.load > x.capacity + 1e-9).sort((a, b) => a.date.localeCompare(b.date));
}
async function delTask(d, id, dev) {
  await repo.remove(d, 'tasks', id, dev);
  for (const a of (await repo.list(d, 'assignments')).filter((x) => x.task_id === id)) await repo.remove(d, 'assignments', a.id, dev);
  for (const x of (await repo.list(d, 'deps')).filter((y) => y.pred_id === id || y.succ_id === id)) await repo.remove(d, 'deps', x.id, dev);
}
async function delProject(d, id, dev) {
  await repo.remove(d, 'projects', id, dev);
  for (const t of (await repo.list(d, 'tasks')).filter((x) => x.project_id === id)) await delTask(d, t.id, dev);
  for (const p of (await repo.list(d, 'projects')).filter((x) => x.parent_id === id)) await delProject(d, p.id, dev);
}
async function seed(d, dev) {
  if ((await repo.list(d, 'projects')).length) return { skipped: true };
  const p = await repo.save(d, 'projects', { name: 'Автоматизированная линия №1', start_date: '2026-01-15', deadline: '2026-06-30', priority: 9 }, dev);
  await repo.save(d, 'projects', { parent_id: p.id, name: 'КД и электрика', start_date: '2026-01-15', deadline: '2026-03-01', priority: 8 }, dev);
  const T = {}; const add = async (k, name, stage, dur) => { T[k] = (await repo.save(d, 'tasks', { project_id: p.id, name, stage, duration_days: dur }, dev)).id; };
  await add('design', 'Разработка КД', 'design', 20); await add('el', 'Схема электрики', 'design', 12);
  await add('servo', 'Заказ сервоприводов', 'procure_long', 40); await add('ctrl', 'Заказ контроллеров', 'procure_long', 35);
  await add('metal', 'Заказ металла', 'materials', 10); await add('mech', 'Изготовление механики', 'manufacturing', 25);
  await add('soft', 'Программа ПЛК', 'software', 30); await add('asm', 'Сборка', 'assembly', 15);
  await add('test', 'Заводские испытания', 'testing', 7); await add('tr', 'Транспортировка', 'transport', 3);
  await add('inst', 'Монтаж на объекте', 'installation', 10); await add('pnr', 'ПНР', 'commissioning', 10);
  await add('act', 'Акт сдачи', 'acceptance', 2);
  const dep = async (a, b, type, lag) => { await repo.save(d, 'deps', { pred_id: T[a], succ_id: T[b], type: type || 'FS', lag: lag || 0 }, dev); };
  await dep('design', 'servo', 'SS', 10); await dep('design', 'mech'); await dep('el', 'ctrl'); await dep('metal', 'mech');
  await dep('servo', 'asm'); await dep('ctrl', 'asm'); await dep('mech', 'asm'); await dep('el', 'soft');
  await dep('asm', 'test'); await dep('soft', 'test'); await dep('test', 'tr'); await dep('tr', 'inst');
  await dep('inst', 'pnr'); await dep('pnr', 'act');
  const R = {}; const res = async (k, name, role, dp) => { R[k] = (await repo.save(d, 'resources', { name, role, department: dp, capacity: 1 }, dev)).id; };
  await res('des', 'Иванов И.И.', 'designer', 'КБ'); await res('el', 'Смирнов А.М.', 'electronics', 'КБ');
  await res('buy', 'Козлов К.К.', 'purchaser', 'Снабжение'); await res('fit', 'Петров П.П.', 'fitter', 'Цех');
  await res('ins', 'Сидоров С.С.', 'installer', 'Цех'); await res('prg', 'Кузнецов Д.С.', 'programmer', 'IT');
  await res('tech', 'Васильев О.Н.', 'technologist', 'Цех');
  const asg = async (t, r, u) => { await repo.save(d, 'assignments', { task_id: T[t], resource_id: R[r], units: u }, dev); };
  await asg('design', 'des', 1); await asg('el', 'el', 1); await asg('servo', 'buy', 0.5); await asg('ctrl', 'buy', 0.5);
  await asg('metal', 'buy', 0.3); await asg('mech', 'fit', 1); await asg('mech', 'tech', 0.5); await asg('soft', 'prg', 1);
  await asg('asm', 'fit', 1); await asg('asm', 'el', 0.5); await asg('test', 'tech', 1); await asg('inst', 'ins', 1);
  await asg('pnr', 'prg', 0.5); await asg('pnr', 'el', 0.5);
  return { seeded: true, project: p.id };
}
function createApi(opts) {
  const d = opts.driver;
  return async function call(method, args) {
    args = args || {};
    const dev = await repo.deviceId(d);
    if (method === 'meta') return { stages: STAGES, roles: ROLES, version: opts.version || '2.0.0', device: dev, platform: opts.platform || 'desktop' };
    if (method === 'settings.get') {
      const s = await settings(d);
      s.has_secret = !!(opts.getSecret && await opts.getSecret());
      s.last_sync = await repo.getMeta(d, 'last_sync', '');
      s.sync_status = await repo.getMeta(d, 'sync_status', '');
      return s;
    }
    if (method === 'settings.set') {
      for (const k of Object.keys(args)) {
        if (k === 'secret') { if (opts.setSecret) await opts.setSecret(args[k]); }
        else if (Object.prototype.hasOwnProperty.call(DEFAULTS, k)) await repo.setMeta(d, k, args[k]);
      }
      return settings(d);
    }
    if (method === 'sync.check') {
      const s = await settings(d); const st = await opts.makeStorage(s, await opts.getSecret());
      if (st.check) await st.check();
      return { ok: true };
    }
    if (method === 'sync.now') {
      const s = await settings(d);
      if (s.sync_mode === 'off') throw new Error('Синхронизация не настроена: вкладка «Синхронизация» → WebDAV → логин и пароль → «Сохранить»');
      const st = await opts.makeStorage(s, await opts.getSecret());
      const r = await sync.run(d, st, dev);
      await repo.setMeta(d, 'last_sync', new Date().toISOString());
      await repo.setMeta(d, 'sync_status', 'принято ' + r.applied + ', отправлено ' + r.pushed);
      return r;
    }
    if (method === 'basa.create') { if (!opts.basaWrite) throw new Error('Недоступно'); return opts.basaWrite('create', args); }
    if (method === 'basa.parent') { if (!opts.basaWrite) throw new Error('Недоступно'); return opts.basaWrite('parent', args); }
    if (method === 'basa.links') { if (!opts.basaWrite) throw new Error('Недоступно'); return opts.basaWrite('links', args); }
    if (method === 'basa.link.add') { if (!opts.basaWrite) throw new Error('Недоступно'); return opts.basaWrite('link.add', args); }
    if (method === 'basa.link.del') { if (!opts.basaWrite) throw new Error('Недоступно'); return opts.basaWrite('link.del', args); }
    if (method === 'basa.resp.list') { if (!opts.basaResp) throw new Error('Недоступно'); return opts.basaResp('list', args); }
    if (method === 'basa.resp.add') { if (!opts.basaResp) throw new Error('Недоступно'); return opts.basaResp('add', args); }
    if (method === 'basa.resp.update') { if (!opts.basaResp) throw new Error('Недоступно'); return opts.basaResp('update', args); }
    if (method === 'basa.resp.del') { if (!opts.basaResp) throw new Error('Недоступно'); return opts.basaResp('del', args); }    if (method === 'basa.update') {
      if (!opts.basaWrite) throw new Error('Запись недоступна на этой платформе');
      return opts.basaWrite('update', args);
    }
    if (method === 'basa.delete') {
      if (!opts.basaWrite) throw new Error('Запись недоступна на этой платформе');
      return opts.basaWrite('delete', args);
    }
    if (method === 'basa.fields') { if (!opts.basaFields) throw new Error('Недоступно'); return opts.basaFields('list', args); }
    if (method === 'basa.field.add') { if (!opts.basaFields) throw new Error('Недоступно'); return opts.basaFields('add', args); }
    if (method === 'basa.field.hide') { if (!opts.basaFields) throw new Error('Недоступно'); return opts.basaFields('hide', args); }    if (method === 'basa.sync') {
      if (!opts.basaSync) throw new Error('Синхронизация недоступна на этой платформе');
      return opts.basaSync();
    }
    if (method === 'basa.refresh') {
      if (!opts.basaRefresh) throw new Error('Чтение базы недоступно на этой платформе');
      return opts.basaRefresh();
    }
    if (method === 'basa.project') {
      if (!opts.basaProject) throw new Error('Чтение базы недоступно');
      const ds = await opts.basaProject(args.id);
      return { dataset: ds, plan: sched.plan(ds) };
    }
    if (method === 'update.check') return require('./updater').check(opts.version || '0.0.0');
    if (method === 'update.install') {
      if (!opts.updateInstall) throw new Error('Установка обновления недоступна');
      return opts.updateInstall(args);
    }
    if (method === 'plan') return sched.plan(await dataset(d, args.id));
    if (method === 'conflicts') return conflictsAll(d);
    const m = /^([a-z]+)\.(list|save|del)$/.exec(method);
    if (m && COLS[m[1]]) {
      const e = m[1];
      if (m[2] === 'list') {
        const rows = await repo.list(d, e);
        return args.project_id ? rows.filter((r) => r.project_id === args.project_id) : rows;
      }
      if (m[2] === 'save') return repo.save(d, e, args.row || args, dev);
      if (m[2] === 'del') {
        if (e === 'projects') { await delProject(d, args.id, dev); return { deleted: args.id }; }
        if (e === 'tasks') { await delTask(d, args.id, dev); return { deleted: args.id }; }
        if (e === 'resources') {
          for (const a of (await repo.list(d, 'assignments')).filter((x) => x.resource_id === args.id)) await repo.remove(d, 'assignments', a.id, dev);
        }
        return repo.remove(d, e, args.id, dev);
      }
    }
    throw new Error('Неизвестная команда: ' + method);
  };
}
module.exports = { createApi, settings, dataset, seed, DEFAULTS };
