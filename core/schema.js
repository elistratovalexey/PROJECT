const SCHEMA = `
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,parent_id TEXT,name TEXT NOT NULL,start_date TEXT NOT NULL,deadline TEXT NOT NULL,priority INTEGER DEFAULT 5,status TEXT DEFAULT 'planned',_t INTEGER DEFAULT 0,_del INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY,project_id TEXT NOT NULL,parent_id TEXT,name TEXT NOT NULL,stage TEXT DEFAULT 'design',duration_days INTEGER DEFAULT 1,not_before TEXT,progress INTEGER DEFAULT 0,status TEXT DEFAULT 'pending',_t INTEGER DEFAULT 0,_del INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS deps(id TEXT PRIMARY KEY,pred_id TEXT NOT NULL,succ_id TEXT NOT NULL,type TEXT DEFAULT 'FS',lag INTEGER DEFAULT 0,_t INTEGER DEFAULT 0,_del INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS resources(id TEXT PRIMARY KEY,name TEXT NOT NULL,role TEXT NOT NULL,department TEXT,capacity REAL DEFAULT 1,_t INTEGER DEFAULT 0,_del INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS assignments(id TEXT PRIMARY KEY,task_id TEXT NOT NULL,resource_id TEXT NOT NULL,units REAL DEFAULT 1,_t INTEGER DEFAULT 0,_del INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS ops(id TEXT PRIMARY KEY,t INTEGER,dev TEXT,e TEXT,k TEXT,op TEXT,v TEXT);
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v TEXT);
CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_ops_dev ON ops(dev);
`;
const COLS = {
  projects: ['id', 'parent_id', 'name', 'start_date', 'deadline', 'priority', 'status'],
  tasks: ['id', 'project_id', 'parent_id', 'name', 'stage', 'duration_days', 'not_before', 'progress', 'status'],
  deps: ['id', 'pred_id', 'succ_id', 'type', 'lag'],
  resources: ['id', 'name', 'role', 'department', 'capacity'],
  assignments: ['id', 'task_id', 'resource_id', 'units']
};
const STAGES = {
  design: 'Конструирование', procure_long: 'Заказ комплектующих (длинный срок)',
  procure_short: 'Заказ комплектующих (короткий срок)', materials: 'Заказ материалов',
  manufacturing: 'Изготовление', assembly: 'Сборка', testing: 'Тестирование',
  transport: 'Транспортировка', installation: 'Монтаж', commissioning: 'ПНР',
  software: 'Написание программ', acceptance: 'Акт сдачи'
};
const ROLES = {
  designer: 'Конструктор', fitter: 'Слесарь', installer: 'Монтажник', purchaser: 'Закупщик',
  electronics: 'Электронщик', programmer: 'Программист', technologist: 'Технолог'
};
module.exports = { SCHEMA, COLS, STAGES, ROLES };
