// Самопроверка ядра: локальная база, синхронизация, адаптер Basa_project, обновление.
const assert = require('assert');
const drv = require('./driver-node');
const repo = require('./repo');
const sched = require('./scheduler');
const sync = require('./sync');
const basa = require('./basa');
const updater = require('./updater');
const { createApi } = require('./api');

(async () => {
  // 1. Локальное ядро: проект → работы → связи → план
  const d = drv.open(':memory:');
  await repo.init(d);
  const dev = await repo.deviceId(d);
  const p = await repo.save(d, 'projects', { name: 'Тестовая линия', start_date: '2026-01-15', deadline: '2026-06-30', priority: 9 }, dev);
  const t1 = await repo.save(d, 'tasks', { project_id: p.id, name: 'КД', stage: 'design', duration_days: 20 }, dev);
  const t2 = await repo.save(d, 'tasks', { project_id: p.id, name: 'Закупка', stage: 'procure_long', duration_days: 40 }, dev);
  const t3 = await repo.save(d, 'tasks', { project_id: p.id, name: 'Сборка', stage: 'assembly', duration_days: 15 }, dev);
  await repo.save(d, 'deps', { pred_id: t1.id, succ_id: t2.id, type: 'FS', lag: 0 }, dev);
  await repo.save(d, 'deps', { pred_id: t2.id, succ_id: t3.id, type: 'FS', lag: 0 }, dev);
  const r1 = await repo.save(d, 'resources', { name: 'Иванов', role: 'designer', capacity: 1 }, dev);
  await repo.save(d, 'assignments', { task_id: t1.id, resource_id: r1.id, units: 1 }, dev);
  const api = createApi({ driver: d, version: 'test', getSecret: async () => '', makeStorage: async () => ({}) });
  const pl = await api('plan', { id: p.id });
  assert.strictEqual(pl.tasks.length, 3, 'работ должно быть 3');
  assert.ok(pl.scenarios.length >= 3, 'сценарии не рассчитаны');
  console.log('ядро: финиш', pl.finish_leveled, 'дефицит', pl.deficit_days, 'критических', pl.critical_path.length);

  // 2. Синхронизация журналов между двумя устройствами
  const files = new Map();
  const mem = { async ensure() {}, async list() { return Array.from(files.keys()); },
                async get(n) { return files.get(n) || ''; }, async put(n, t) { files.set(n, t); } };
  const d2 = drv.open(':memory:');
  await repo.init(d2);
  const dev2 = await repo.deviceId(d2);
  await sync.run(d, mem, dev);
  const res = await sync.run(d2, mem, dev2);
  assert.ok(res.applied > 0, 'операции не применились на втором устройстве');
  assert.strictEqual((await repo.list(d2, 'projects')).length, 1, 'проект не доехал');
  console.log('синхронизация: применено', res.applied, 'отправлено', res.pushed);

  // 3. Адаптер базы Basa_project
  const b = drv.open(':memory:');
  await b.exec(`
    CREATE TABLE projects(id INTEGER PRIMARY KEY, name TEXT, contract_date TEXT);
    CREATE TABLE plan_fact(id INTEGER PRIMARY KEY, project_id INTEGER, number INTEGER, name TEXT,
      work_type TEXT, status TEXT, responsible TEXT, subproject TEXT, start_plan TEXT, end_plan TEXT,
      duration_qty REAL, duration_unit TEXT, progress INTEGER);
    CREATE TABLE plan_fact_links(id INTEGER PRIMARY KEY, project_id INTEGER, work_id INTEGER,
      depends_on INTEGER, link_type TEXT, lag_days INTEGER);
    CREATE TABLE responsibles(id INTEGER PRIMARY KEY, name TEXT, position TEXT);
  `);
  await b.run("INSERT INTO projects(id,name,contract_date) VALUES(1,'Линия №1','15.01.2026')");
  await b.run("INSERT INTO responsibles(id,name,position) VALUES(1,'Иванов','Конструктор')");
  await b.run("INSERT INTO responsibles(id,name,position) VALUES(2,'Петров','Слесарь')");
  await b.run("INSERT INTO plan_fact(id,project_id,number,name,work_type,responsible,start_plan,end_plan,duration_qty,duration_unit,progress) VALUES(1,1,1,'Разработка КД','Конструирование','Иванов','15.01.2026','12.02.2026',20,'Рабочие дни',50)");
  await b.run("INSERT INTO plan_fact(id,project_id,number,name,work_type,responsible,start_plan,end_plan,duration_qty,duration_unit,progress) VALUES(2,1,2,'Заказ приводов','Закупка','Петров','12.02.2026','10.04.2026',8,'Недели',0)");
  await b.run("INSERT INTO plan_fact(id,project_id,number,name,work_type,responsible,start_plan,end_plan,duration_qty,duration_unit,progress) VALUES(3,1,3,'Сборка','Сборка','Петров','10.04.2026','30.04.2026',15,'Календарные дни',0)");
  await b.run("INSERT INTO plan_fact_links(id,project_id,work_id,depends_on,link_type,lag_days) VALUES(1,1,2,1,'FS',0)");
  await b.run("INSERT INTO plan_fact_links(id,project_id,work_id,depends_on,link_type,lag_days) VALUES(2,1,3,2,'FS',2)");
  const list = await basa.listProjects(b);
  assert.strictEqual(list.length, 1, 'проекты не прочитаны');
  const ds = await basa.readProject(b, list[0].id);
  assert.strictEqual(ds.tasks.length, 3, 'работы plan_fact не прочитаны');
  assert.strictEqual(ds.deps.length, 2, 'связи не прочитаны');
  assert.strictEqual(ds.resources.length, 2, 'ответственные не прочитаны');
  assert.strictEqual(ds.tasks[0].stage, 'design', 'Конструирование должно быть design');
  assert.strictEqual(ds.tasks[1].duration_days, 40, 'недели → 40 рабочих дней');
  assert.strictEqual(ds.tasks[2].duration_days, 11, '15 календарных → 11 рабочих');
  assert.strictEqual(ds.resources[0].role, 'designer');
  assert.strictEqual(ds.resources[1].role, 'fitter');
  const bp = sched.plan(ds);
  assert.strictEqual(bp.tasks.length, 3);
  console.log('Basa-адаптер: работ', ds.tasks.length, 'связей', ds.deps.length, 'финиш', bp.finish_leveled, 'срок', bp.deadline);

  // 4. Обновление через GitHub (без сети)
  assert.ok(updater.cmp('2.1.0', '2.0.9') > 0, 'сравнение версий');
  assert.strictEqual(updater.cmp('2.1.0', '2.1.0'), 0);
  assert.ok(updater.pickAsset([{ name: 'ProjectManager-2.1.0.deb' }, { name: 'Setup.exe' }], 'linux').name.endsWith('.deb'));
  assert.ok(updater.pickAsset([{ name: 'ProjectManager Setup 2.1.0.exe' }], 'win32').name.endsWith('.exe'));
  assert.ok(updater.pickAsset([{ name: 'project-manager-2.1.0.apk' }], 'android').name.endsWith('.apk'));
  console.log('обновление: OK');

  // 5. Дерево работ
  const tree = require('./tree');
  const tt = [
    { id: 'a', name: 'Корень', number: 1, parent_id: null, progress: 50 },
    { id: 'b', name: 'Дочерняя', number: 2, parent_id: 'a', progress: 0 },
    { id: 'c', name: 'Внучка', number: 3, parent_id: 'b', progress: 100 },
    { id: 'd', name: 'Сирота', number: 4, parent_id: 'нет-такого', progress: 0 }
  ];
  const roots = tree.build(tt, { group: false });
  assert.strictEqual(roots.length, 2, 'корней должно быть 2');
  const flat = tree.flatten(roots, new Set());
  assert.strictEqual(flat.length, 4);
  assert.strictEqual(flat[1].depth, 1);
  assert.strictEqual(flat[2].depth, 2);
  assert.strictEqual(tree.flatten(roots, new Set(['a'])).length, 2, 'свёрнутая ветка скрывает потомков');
  assert.strictEqual(roots[0].agg.count, 3);
  const cyc = tree.build([{ id: 'x', name: 'X', parent_id: 'y' }, { id: 'y', name: 'Y', parent_id: 'x' }], { group: false });
  assert.strictEqual(tree.flatten(cyc, new Set()).length, 2, 'цикл не должен ломать дерево');
  console.log('дерево: OK');

  console.log('ALL TESTS PASSED');
})().catch((e) => { console.error('FAIL:', e.message); process.exit(1); });
