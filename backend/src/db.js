const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DATA_DIR = process.env.PM_DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new Database(path.join(DATA_DIR, 'projects.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS projects(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  parent_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  deadline TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 5,
  status TEXT NOT NULL DEFAULT 'planned'
);
CREATE TABLE IF NOT EXISTS tasks(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  parent_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'design',
  duration_days INTEGER NOT NULL DEFAULT 1,
  not_before TEXT,
  progress INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending'
);
CREATE TABLE IF NOT EXISTS deps(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pred_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  succ_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'FS',
  lag INTEGER NOT NULL DEFAULT 0,
  UNIQUE(pred_id, succ_id)
);
CREATE TABLE IF NOT EXISTS resources(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  department TEXT,
  capacity REAL NOT NULL DEFAULT 1.0
);
CREATE TABLE IF NOT EXISTS assignments(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  resource_id INTEGER NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  units REAL NOT NULL DEFAULT 1.0,
  UNIQUE(task_id, resource_id)
);
CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_deps_succ ON deps(succ_id);
CREATE INDEX IF NOT EXISTS idx_assign_res ON assignments(resource_id);
`);

const STAGES = {
  design: 'Конструирование',
  procure_long: 'Заказ комплектующих (длинный срок)',
  procure_short: 'Заказ комплектующих (короткий срок)',
  materials: 'Заказ материалов',
  manufacturing: 'Изготовление',
  assembly: 'Сборка',
  testing: 'Тестирование',
  transport: 'Транспортировка',
  installation: 'Монтаж',
  commissioning: 'ПНР',
  software: 'Написание программ',
  acceptance: 'Акт сдачи'
};
const ROLES = {
  designer: 'Конструктор', fitter: 'Слесарь', installer: 'Монтажник',
  purchaser: 'Закупщик', electronics: 'Электронщик', programmer: 'Программист',
  technologist: 'Технолог'
};
module.exports = { db, STAGES, ROLES, DATA_DIR };
