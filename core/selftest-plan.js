// Проверка планировщика: сроки поставок не занимают исполнителя, работы — занимают.
const assert = require('assert');
const sched = require('./scheduler');

const start = '2026-11-13';
const mkProject = (deadline) => ({ name: 'Тест', start_date: start, deadline, priority: 5 });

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

// 1. Один закупщик на трёх поставках: поставки идут параллельно, финиш не сдвигается.
const wide = sched.plan({ project: mkProject('2027-12-31'), tasks, deps, alloc });
console.log('1) CPM', wide.finish_cpm, '| с людьми', wide.finish_leveled, '| срок', wide.deadline, '| дефицит', wide.deficit_days);
assert.strictEqual(wide.finish_leveled, wide.finish_cpm, 'поставки не должны выстраиваться в очередь по закупщику');
assert.strictEqual(wide.conflicts.length, 0, 'поставки не считаются перегрузкой человека');
assert.strictEqual(wide.deficit_days, 0, 'при достаточном сроке опоздания быть не должно');
assert.strictEqual(wide.deficit_cpm, 0);

// 2. Жёсткий срок: опоздание одинаково в обоих режимах, оно настоящее, а не от выравнивания.
const tight = sched.plan({ project: mkProject('2027-03-19'), tasks, deps, alloc });
console.log('2) жёсткий срок: дефицит с людьми', tight.deficit_days, '| дефицит CPM', tight.deficit_cpm);
assert.strictEqual(tight.finish_leveled, tight.finish_cpm, 'выравнивание не добавляет задержки на поставках');
assert.strictEqual(tight.deficit_days, tight.deficit_cpm, 'опоздание должно быть одинаковым в обоих режимах');
assert.ok(tight.deficit_days > 0, 'цепочка 20+90+15 рабочих дней физически не укладывается в срок');
assert.ok(tight.suggestions.some((s) => /Без выравнивания по людям/.test(s)) === false, 'нет ложного сообщения о вине людей');

// 3. Реальная конкуренция: два сборщика-задания на одного слесаря — сдвиг обязан появиться.
const work = [
  { id: 'a', name: 'Сборка 1', stage: 'assembly', duration_days: 40, progress: 0 },
  { id: 'b', name: 'Сборка 2', stage: 'assembly', duration_days: 40, progress: 0 }
];
const workAlloc = [
  { task_id: 'a', resource_id: 'r', units: 1, capacity: 1, name: 'Слесарь' },
  { task_id: 'b', resource_id: 'r', units: 1, capacity: 1, name: 'Слесарь' }
];
const contention = sched.plan({ project: mkProject('2027-01-15'), tasks: work, deps: [], alloc: workAlloc });
console.log('3) один слесарь: CPM', contention.finish_cpm, '| с людьми', contention.finish_leveled, '| дефицит', contention.deficit_days, '| пересечений', contention.conflicts.length);
assert.ok(contention.deficit_days > 0, 'реальная очередь за человека должна давать опоздание');
assert.ok(contention.conflicts.length > 0, 'перегрузка человека фиксируется');
assert.ok(new Date(contention.finish_leveled) > new Date(contention.finish_cpm), 'выравнивание сдвигает работы');
assert.ok(contention.scenarios.some((s) => s.key === 'overtime' && s.gain_days > 0), 'сверхурочные дают выигрыш');

// 4. Поставка и работа на одном человеке: работа не ждёт поставку.
const mixed = [
  { id: 'p', name: 'Закупка привода', stage: 'procure_long', duration_days: 90, progress: 0 },
  { id: 'w', name: 'Сборка стенда', stage: 'assembly', duration_days: 20, progress: 0 }
];
const mixedAlloc = [
  { task_id: 'p', resource_id: 'x', units: 1, capacity: 1, name: 'Снабженец' },
  { task_id: 'w', resource_id: 'x', units: 1, capacity: 1, name: 'Снабженец' }
];
const mix = sched.plan({ project: mkProject('2027-12-31'), tasks: mixed, deps: [], alloc: mixedAlloc });
console.log('4) поставка + работа на одном человеке: CPM', mix.finish_cpm, '| с людьми', mix.finish_leveled);
assert.strictEqual(mix.finish_leveled, mix.finish_cpm, 'поставка не блокирует работу того же человека');
assert.strictEqual(mix.conflicts.length, 0);

// 5. Выполненные работы не занимают людей.
const doneTasks = [
  { id: 'd1', name: 'Сборка 1', stage: 'assembly', duration_days: 40, progress: 100 },
  { id: 'd2', name: 'Сборка 2', stage: 'assembly', duration_days: 40, progress: 0 }
];
const done = sched.plan({ project: mkProject('2027-12-31'), tasks: doneTasks, deps: [], alloc: [
  { task_id: 'd1', resource_id: 'r', units: 1, capacity: 1, name: 'Слесарь' },
  { task_id: 'd2', resource_id: 'r', units: 1, capacity: 1, name: 'Слесарь' }] });
assert.strictEqual(done.finish_leveled, done.finish_cpm, 'завершённая работа не занимает исполнителя');
console.log('5) завершённые работы не создают очередь: OK');

// 6. Классификация этапов и календарь.
['procure_long', 'procure_short', 'materials', 'transport'].forEach((s) => assert.ok(sched.LEAD.has(s), 'этап поставки: ' + s));
['design', 'manufacturing', 'assembly', 'installation', 'commissioning'].forEach((s) => assert.ok(!sched.LEAD.has(s), 'рабочий этап: ' + s));
assert.strictEqual(sched.fmt(sched.addWd(sched.toDate('2026-11-13'), 5)), '2026-11-20', 'пять рабочих дней от пятницы');
assert.strictEqual(sched.wdBetween(sched.toDate('2026-11-13'), sched.toDate('2026-11-20')), 5);
console.log('6) этапы и рабочий календарь: OK');

console.log('ПЛАН: ВСЕ ПРОВЕРКИ ПРОШЛИ');