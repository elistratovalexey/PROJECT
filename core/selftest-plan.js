const assert = require('assert');
const sched = require('./scheduler');
const project = { name: 'Тест', start_date: '2026-11-13', deadline: '2027-03-19', priority: 5 };
const tasks = [
  { id: 't1', name: 'КД', stage: 'design', duration_days: 20, progress: 0 },
  { id: 't2', name: 'Закупка робота', stage: 'procure_long', duration_days: 90, progress: 0 },
  { id: 't3', name: 'Закупка сварки', stage: 'procure_long', duration_days: 60, progress: 0 },
  { id: 't4', name: 'Закупка рельсов', stage: 'procure_short', duration_days: 25, progress: 0 },
  { id: 't5', name: 'Сборка', stage: 'assembly', duration_days: 15, progress: 0 }
];
const deps = [
  { pred_id: 't1', succ_id: 't2', type: 'FS', lag: 0 },
  { pred_id: 't1', succ_id: 't3', type: 'FS', lag: 0 },
  { pred_id: 't1', succ_id: 't4', type: 'FS', lag: 0 },
  { pred_id: 't2', succ_id: 't5', type: 'FS', lag: 0 },
  { pred_id: 't3', succ_id: 't5', type: 'FS', lag: 0 },
  { pred_id: 't4', succ_id: 't5', type: 'FS', lag: 0 }
];
const alloc = [
  { task_id: 't1', resource_id: 'r1', units: 1, capacity: 1, name: 'Конструктор' },
  { task_id: 't2', resource_id: 'r2', units: 1, capacity: 1, name: 'Закупщик' },
  { task_id: 't3', resource_id: 'r2', units: 1, capacity: 1, name: 'Закупщик' },
  { task_id: 't4', resource_id: 'r2', units: 1, capacity: 1, name: 'Закупщик' },
  { task_id: 't5', resource_id: 'r3', units: 1, capacity: 1, name: 'Слесарь' }
];
const p = sched.plan({ project, tasks, deps, alloc });
console.log('CPM финиш', p.finish_cpm, '| с людьми', p.finish_leveled, '| срок', p.deadline);
console.log('дефицит с людьми', p.deficit_days, '| дефицит CPM', p.deficit_cpm, '| пересечений', p.conflicts.length);
assert.strictEqual(p.finish_leveled, p.finish_cpm, 'закупки не должны串行изоваться по закупщику');
assert.strictEqual(p.deficit_days, 0, 'ложное опоздание из-за выравнивания закупок');
assert.strictEqual(p.conflicts.length, 0, 'закупки не должны считаться перегрузкой человека');

const tasks2 = [
  { id: 'a', name: 'Сборка 1', stage: 'assembly', duration_days: 40, progress: 0 },
  { id: 'b', name: 'Сборка 2', stage: 'assembly', duration_days: 40, progress: 0 }
];
const alloc2 = [
  { task_id: 'a', resource_id: 'r', units: 1, capacity: 1, name: 'Слесарь' },
  { task_id: 'b', resource_id: 'r', units: 1, capacity: 1, name: 'Слесарь' }
];
const p2 = sched.plan({ project: Object.assign({}, project, { deadline: '2027-01-15' }), tasks: tasks2, deps: [], alloc: alloc2 });
assert.ok(p2.deficit_days > 0, 'реальная конкуренция за человека должна давать сдвиг');
assert.ok(p2.conflicts.length > 0, 'перегрузка должна фиксироваться');
console.log('работы одного слесаря: финиш', p2.finish_leveled, 'дефицит', p2.deficit_days, '— выравнивание работает');
console.log('ПЛАН: ВСЕ ПРОВЕРКИ ПРОШЛИ');