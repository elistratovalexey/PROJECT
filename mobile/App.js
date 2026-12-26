import React, { useEffect, useState } from 'react';
import { SafeAreaView, View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
const repo = require('./core/repo');
const { createApi } = require('./core/api');
const { createWebDAV } = require('./core/webdav');

const TABS = [['projects', 'Проекты'], ['plan', 'План'], ['people', 'Люди'], ['settings', 'Синхронизация']];

async function openDriver() {
  const db = await SQLite.openDatabaseAsync('projects.db');
  await db.execAsync('PRAGMA journal_mode = WAL;');
  return {
    async exec(sql) { await db.execAsync(sql); },
    async all(sql, p) { return db.getAllAsync(sql, p || []); },
    async run(sql, p) { await db.runAsync(sql, p || []); }
  };
}
const getSecret = () => SecureStore.getItemAsync('pm_secret').then((v) => v || '');
const setSecret = (v) => (v ? SecureStore.setItemAsync('pm_secret', v) : SecureStore.deleteItemAsync('pm_secret'));

function Timeline({ plan }) {
  if (!plan || !plan.tasks || !plan.tasks.length) return null;
  const a0 = new Date(plan.start_date).getTime();
  const a1 = Math.max(new Date(plan.deadline).getTime(), ...plan.tasks.map((t) => new Date(t.level_end).getTime()));
  const span = Math.max(1, a1 - a0);
  return (
    <View style={s.card}>
      <Text style={s.h2}>График работ</Text>
      {plan.tasks.map((t) => {
        const a = Math.max(0, (new Date(t.level_start).getTime() - a0) / span);
        const b = Math.max(a, (new Date(t.level_end).getTime() - a0) / span);
        return (
          <View key={t.id} style={{ marginBottom: 8 }}>
            <Text style={s.small}>{t.name}</Text>
            <View style={s.track}>
              <View style={[s.bar, { left: (a * 100) + '%', width: Math.max(2, (b - a) * 100) + '%', backgroundColor: t.critical ? '#dc2626' : '#2563eb' }]} />
            </View>
            <Text style={s.tiny}>{t.level_start} → {t.level_end} · {t.duration_days} дн · резерв {t.slack}</Text>
          </View>
        );
      })}
    </View>
  );
}

export default function App() {
  const [api, setApi] = useState(null);
  const [tab, setTab] = useState('projects');
  const [meta, setMeta] = useState({ stages: {}, roles: {} });
  const [projects, setProjects] = useState([]);
  const [resources, setResources] = useState([]);
  const [plan, setPlan] = useState(null);
  const [conflicts, setConflicts] = useState([]);
  const [cfg, setCfg] = useState({ sync_mode: 'off', sync_user: '', sync_root: 'ProjectManager', sync_interval: '15', device_name: '' });
  const [secret, setSecretState] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const d = await openDriver();
        await repo.init(d);
        const a = createApi({
          driver: d, platform: 'android', version: '2.0.0', getSecret, setSecret,
          makeStorage: async (st, sec) => {
            if (st.sync_mode !== 'webdav') throw new Error('На телефоне доступна синхронизация по WebDAV');
            if (!st.sync_user) throw new Error('Введите логин (почту Mail) и нажмите «Сохранить»');
            if (!sec) throw new Error('Введите пароль внешнего приложения и нажмите «Сохранить»');
            return createWebDAV({ user: st.sync_user, pass: sec, root: st.sync_root || 'ProjectManager' });
          }
        });
        setApi(() => a);
        setMeta(await a('meta'));
        setCfg(await a('settings.get'));
        const p = await a('projects.list'); setProjects(p);
        setResources(await a('resources.list'));
        if (p.length) setPlan(await a('plan', { id: p[0].id }));
      } catch (e) { setErr(e.message); }
    })();
  }, []);

  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const reload = () => run(async () => {
    const p = await api('projects.list'); setProjects(p);
    setResources(await api('resources.list'));
    if (p.length) setPlan(await api('plan', { id: (plan && plan.project.id) || p[0].id }));
  });
  const open = (id) => run(async () => { setPlan(await api('plan', { id })); setTab('plan'); });
  const persist = async () => {
    const payload = { sync_mode: cfg.sync_mode, sync_user: cfg.sync_user, sync_root: cfg.sync_root, sync_interval: cfg.sync_interval, device_name: cfg.device_name };
    if (secret) payload.secret = secret;
    await api('settings.set', payload);
    setCfg(await api('settings.get'));
  };
  const doSync = () => run(async () => { await persist(); const r = await api('sync.now'); setMsg('Принято ' + r.applied + ', отправлено ' + r.pushed); setSecretState(''); await reload(); });
  const saveCfg = () => run(async () => { await persist(); setSecretState(''); setMsg('Настройки сохранены на устройстве'); });
  useEffect(() => { if (api && tab === 'people') run(async () => setConflicts(await api('conflicts'))); }, [tab, api]);

  const tree = (parent = null, depth = 0) => projects.filter((p) => (p.parent_id || null) === parent).map((p) => (
    <View key={p.id} style={[s.item, { marginLeft: depth * 12 }]}>
      <Text style={s.itemTitle}>{p.name}</Text>
      <Text style={s.small}>Срок: {p.deadline} · приоритет {p.priority}</Text>
      <TouchableOpacity style={s.btn} onPress={() => open(p.id)}><Text style={s.btnText}>Открыть план</Text></TouchableOpacity>
      {tree(p.id, depth + 1)}
    </View>
  ));

  if (!api) return <SafeAreaView style={s.wrap}><ActivityIndicator style={{ marginTop: 40 }} />{!!err && <Text style={s.bad}>{err}</Text>}</SafeAreaView>;

  return (
    <SafeAreaView style={s.wrap}>
      <View style={s.header}><Text style={s.h1}>Project Manager</Text>{busy && <ActivityIndicator color="#2563eb" />}</View>
      <View style={s.tabs}>
        {TABS.map(([k, t]) => (
          <TouchableOpacity key={k} style={[s.tab, tab === k && s.tabActive]} onPress={() => setTab(k)}>
            <Text style={[s.tabText, tab === k && { color: '#fff' }]}>{t}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {!!err && <View style={s.errBox}><Text style={s.errText}>{err}</Text></View>}
      {!!msg && <View style={s.okBox}><Text style={s.okText}>{msg}</Text></View>}
      <ScrollView style={{ flex: 1 }}>
        <View style={s.pad}>
          {tab === 'projects' && (
            <>
              <TouchableOpacity style={s.btn} onPress={doSync}><Text style={s.btnText}>Синхронизировать с облаком</Text></TouchableOpacity>
              <View style={{ height: 8 }} />
              {tree()}
              {!projects.length && <Text style={s.small}>Проектов нет. Настройте синхронизацию или создайте демо-проект.</Text>}
              <TouchableOpacity style={[s.btn, s.grey]} onPress={() => run(async () => { await api('seed'); await reload(); })}><Text style={s.btnText}>Демо-данные</Text></TouchableOpacity>
            </>
          )}
          {tab === 'plan' && plan && (
            <>
              <View style={s.card}>
                <Text style={s.h2}>{plan.project.name}</Text>
                <Text style={s.small}>Финиш с учётом людей: {plan.finish_leveled}</Text>
                <Text style={s.small}>Жёсткий срок: {plan.deadline}</Text>
                <Text style={plan.deficit_days > 0 ? s.bad : s.good}>{plan.deficit_days > 0 ? 'Опоздание ' + plan.deficit_days + ' дн.' : 'Укладываемся в срок'}</Text>
              </View>
              <Timeline plan={plan} />
              <View style={s.card}>
                <Text style={s.h2}>Как успеть</Text>
                {plan.scenarios.map((x) => <Text key={x.key} style={s.small}>• {x.title}: {x.finish_date} (−{x.gain_days} дн){x.meets_deadline ? ' — в срок' : ''}</Text>)}
              </View>
              <View style={s.card}>
                <Text style={s.h2}>Рекомендации</Text>
                {plan.suggestions.map((t, i) => <Text key={i} style={s.small}>• {t}</Text>)}
              </View>
            </>
          )}
          {tab === 'people' && (
            <>
              <View style={s.card}>
                <Text style={s.h2}>Сотрудники</Text>
                {resources.map((r) => <Text key={r.id} style={s.small}>{r.name} — {(meta.roles || {})[r.role] || r.role}, {r.department || '—'}, ёмкость {r.capacity}</Text>)}
              </View>
              <View style={s.card}>
                <Text style={s.h2}>Пересечения</Text>
                {conflicts.map((c, i) => <Text key={i} style={s.bad}>{c.date} · {c.resource}: {c.load.toFixed(2)} / {c.capacity}</Text>)}
                {!conflicts.length && <Text style={s.good}>Пересечений нет</Text>}
              </View>
            </>
          )}
          {tab === 'settings' && (
            <View style={s.card}>
              <Text style={s.h2}>Облако Mail (WebDAV)</Text>
              <Text style={s.tiny}>Данные хранятся на устройстве, в облако уходят только изменения. Пароль — в защищённом хранилище Android.</Text>
              <View style={s.row}>
                <TouchableOpacity style={[s.chip, cfg.sync_mode === 'off' && s.chipActive]} onPress={() => { setCfg({ ...cfg, sync_mode: 'off' }); run(async () => { await api('settings.set', { sync_mode: 'off' }); setCfg(await api('settings.get')); }); }}><Text style={s.chipText}>Выключена</Text></TouchableOpacity>
                <TouchableOpacity style={[s.chip, cfg.sync_mode === 'webdav' && s.chipActive]} onPress={() => { setCfg({ ...cfg, sync_mode: 'webdav' }); run(async () => { await api('settings.set', { sync_mode: 'webdav' }); setCfg(await api('settings.get')); }); }}><Text style={s.chipText}>WebDAV</Text></TouchableOpacity>
              </View>
              <Text style={s.small}>Логин (почта)</Text>
              <TextInput style={s.input} value={cfg.sync_user} onChangeText={(v) => setCfg({ ...cfg, sync_user: v })} autoCapitalize="none" placeholder="name@mail.ru" />
              <Text style={s.small}>Пароль внешнего приложения</Text>
              <TextInput style={s.input} value={secret} onChangeText={setSecretState} secureTextEntry placeholder={cfg.has_secret ? 'сохранён' : 'из настроек Mail ID'} />
              <Text style={s.small}>Папка в облаке</Text>
              <TextInput style={s.input} value={cfg.sync_root} onChangeText={(v) => setCfg({ ...cfg, sync_root: v })} autoCapitalize="none" />
              <Text style={s.small}>Имя устройства</Text>
              <TextInput style={s.input} value={cfg.device_name} onChangeText={(v) => setCfg({ ...cfg, device_name: v })} placeholder="Телефон" />
              <TouchableOpacity style={s.btn} onPress={saveCfg}><Text style={s.btnText}>Сохранить</Text></TouchableOpacity>
              <TouchableOpacity style={[s.btn, s.grey]} onPress={() => run(async () => { await persist(); await api('sync.check'); setMsg('Облако доступно, настройки сохранены'); })}><Text style={s.btnText}>Проверить подключение</Text></TouchableOpacity>
              <TouchableOpacity style={[s.btn, s.grey]} onPress={doSync}><Text style={s.btnText}>Синхронизировать сейчас</Text></TouchableOpacity>
              <Text style={s.tiny}>Последняя: {cfg.last_sync || 'не было'} {cfg.sync_status || ''}</Text>
            </View>
          )}
          <View style={{ height: 40 }} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#f6f7f9' },
  header: { paddingHorizontal: 14, paddingTop: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  h1: { fontSize: 20, fontWeight: '700' }, h2: { fontSize: 16, fontWeight: '700', marginBottom: 6 },
  tabs: { flexDirection: 'row', padding: 8, gap: 6 },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: '#e5e7eb', alignItems: 'center' },
  tabActive: { backgroundColor: '#2563eb' }, tabText: { fontSize: 12, color: '#374151' },
  pad: { padding: 12 },
  card: { backgroundColor: '#fff', borderRadius: 10, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: '#e5e7eb' },
  item: { backgroundColor: '#fff', borderRadius: 10, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#e5e7eb' },
  itemTitle: { fontSize: 16, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', marginVertical: 6 },
  small: { fontSize: 13, color: '#374151', marginBottom: 2 }, tiny: { fontSize: 11, color: '#6b7280', marginTop: 4 },
  good: { color: '#15803d', fontWeight: '600' }, bad: { color: '#b91c1c', fontSize: 13 },
  btn: { backgroundColor: '#2563eb', padding: 10, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  grey: { backgroundColor: '#475569' }, btnText: { color: '#fff', fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 10, backgroundColor: '#fff', marginBottom: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, backgroundColor: '#e5e7eb' },
  chipActive: { backgroundColor: '#2563eb' }, chipText: { fontSize: 13, color: '#111827' },
  track: { height: 10, backgroundColor: '#e5e7eb', borderRadius: 5, marginTop: 3, overflow: 'hidden' },
  bar: { position: 'absolute', top: 0, bottom: 0, borderRadius: 5 },
  errBox: { backgroundColor: '#fee2e2', marginHorizontal: 12, padding: 10, borderRadius: 8 },
  errText: { color: '#991b1b', fontSize: 13 },
  okBox: { backgroundColor: '#dcfce7', marginHorizontal: 12, padding: 10, borderRadius: 8 },
  okText: { color: '#166534', fontSize: 13 }
});
