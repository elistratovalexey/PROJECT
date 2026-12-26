import React, { useEffect, useState } from 'react';
import { SafeAreaView, View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator, Linking } from 'react-native';
import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system';
const pako = require('pako');
const repo = require('./core/repo');
const { createApi } = require('./core/api');
const { createWebDAV } = require('./core/webdav');
const basa = require('./core/basa');
const updater = require('./core/updater');

const TABS = [['plan', 'План'], ['works', 'Работы'], ['people', 'Люди'], ['settings', 'Настройки']];
const getSecret = () => SecureStore.getItemAsync('pm_secret').then((v) => v || '');
const setSecret = (v) => (v ? SecureStore.setItemAsync('pm_secret', v) : SecureStore.deleteItemAsync('pm_secret'));
function b64(bytes) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b1 = bytes[i], b2 = bytes[i + 1], b3 = bytes[i + 2];
    out += chars[b1 >> 2] + chars[((b1 & 3) << 4) | ((b2 || 0) >> 4)];
    out += b2 === undefined ? '=' : chars[((b2 & 15) << 2) | ((b3 || 0) >> 6)];
    out += b3 === undefined ? '=' : chars[b3 & 63];
  }
  return out;
}

export default function App() {
  const [api, setApi] = useState(null);
  const [tab, setTab] = useState('plan');
  const [meta, setMeta] = useState({ stages: {}, roles: {} });
  const [projects, setProjects] = useState([]);
  const [pid, setPid] = useState('');
  const [pick, setPick] = useState(false);
  const [data, setData] = useState(null);
  const [cfg, setCfg] = useState({ basa_dir: 'BasaProject', sync_mode: 'webdav', sync_user: '', sync_root: 'ProjectManager', sync_interval: '15', device_name: '' });
  const [secret, setSecretState] = useState('');
  const [upd, setUpd] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const db = await SQLite.openDatabaseAsync('projects.db');
        await db.execAsync('PRAGMA journal_mode = WAL;');
        const driver = {
          async exec(sql) { await db.execAsync(sql); },
          async all(sql, p) { return db.getAllAsync(sql, p || []); },
          async run(sql, p) { await db.runAsync(sql, p || []); }
        };
        await repo.init(driver);
        let basaDb = null;
        const basaDriver = () => {
          if (!basaDb) throw new Error('База не загружена — нажмите «Обновить из облака»');
          return { async all(sql, p) { return basaDb.getAllAsync(sql, p || []); } };
        };
        const a = createApi({
          driver, platform: 'android', version: '2.1.0', getSecret, setSecret,
          makeStorage: async (st, sec) => createWebDAV({ user: st.sync_user, pass: sec, root: st.sync_root || 'ProjectManager' }),
          basaRefresh: async () => {
            const st = await a('settings.get'); const sec = await getSecret();
            if (!st.sync_user || !sec) throw new Error('Заполните логин и пароль облака в настройках');
            const dav = createWebDAV({ user: st.sync_user, pass: sec, root: st.basa_dir || 'BasaProject' });
            const gz = await dav.getBinary('projects.db.gz');
            const raw = pako.ungzip(gz);
            const dir = FileSystem.documentDirectory;
            await FileSystem.writeAsStringAsync(dir + 'basa_projects.db', b64(raw), { encoding: FileSystem.EncodingType.Base64 });
            if (basaDb) await basaDb.closeAsync();
            basaDb = await SQLite.openDatabaseAsync('basa_projects.db', { useNewConnection: true }, dir);
            const list = await basa.listProjects(basaDriver());
            return { projects: list, size: raw.length, fetched: new Date().toISOString() };
          },
          basaProject: async (id) => basa.readProject(basaDriver(), id),
          updateInstall: async (info) => {
            const asset = updater.pickAsset(info.assets || [], 'android');
            if (!asset) throw new Error('В релизе нет APK');
            await Linking.openURL(asset.url);
            return { message: 'Открыта ссылка на APK — установите поверх текущего приложения' };
          }
        });
        setApi(() => a);
        setMeta(await a('meta'));
        setCfg(await a('settings.get'));
      } catch (e) { setErr(e.message); }
    })();
  }, []);

  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const persist = async () => {
    const payload = { basa_dir: cfg.basa_dir, sync_mode: cfg.sync_mode, sync_user: cfg.sync_user, sync_root: cfg.sync_root, sync_interval: cfg.sync_interval, device_name: cfg.device_name };
    if (secret) payload.secret = secret;
    await api('settings.set', payload);
    setCfg(await api('settings.get'));
  };
  const refresh = () => run(async () => {
    await persist();
    const r = await api('basa.refresh');
    setProjects(r.projects);
    setMsg('Проектов загружено: ' + r.projects.length);
    const id = pid || (r.projects[0] && r.projects[0].id);
    if (id) { setPid(id); setData(await api('basa.project', { id })); }
  });
  const open = (id) => run(async () => { setPid(id); setPick(false); setData(await api('basa.project', { id })); });

  const plan = data && data.plan, ds = data && data.dataset;
  const current = projects.find((p) => p.id === pid);

  if (!api) return <SafeAreaView style={s.wrap}><ActivityIndicator style={{ marginTop: 40 }} />{!!err && <Text style={s.bad}>{err}</Text>}</SafeAreaView>;

  return (
    <SafeAreaView style={s.wrap}>
      <View style={s.header}><Text style={s.h1}>Project Manager</Text>{busy && <ActivityIndicator color="#2563eb" />}</View>
      <View style={s.pad}>
        <TouchableOpacity style={s.select} onPress={() => setPick(!pick)}>
          <Text style={s.selectText}>{current ? current.name : 'Выберите проект'}</Text>
          <Text style={s.tiny}>{pick ? '▲' : '▼'}</Text>
        </TouchableOpacity>
        {pick && (
          <View style={s.dropdown}>
            {!projects.length && <Text style={s.small}>Список пуст — нажмите «Обновить из облака»</Text>}
            {projects.map((p) => (
              <TouchableOpacity key={p.id} style={s.option} onPress={() => open(p.id)}>
                <Text style={s.small}>{p.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <View style={s.row}>
          <TouchableOpacity style={[s.btn, { flex: 1 }]} onPress={refresh}><Text style={s.btnText}>Обновить из облака</Text></TouchableOpacity>
          <TouchableOpacity style={[s.btn, s.grey, { flex: 1 }]} onPress={() => run(async () => setUpd(await api('update.check')))}><Text style={s.btnText}>Обновление GitHub</Text></TouchableOpacity>
        </View>
      </View>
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
          {upd && (
            <View style={s.card}>
              <Text style={s.h2}>Обновление</Text>
              <Text style={s.small}>Установлено {upd.current}, в релизе {upd.version}</Text>
              <Text style={upd.has_update ? s.bad : s.good}>{upd.has_update ? 'Доступна новая версия' : 'Версия актуальна'}</Text>
              {upd.has_update && (
                <TouchableOpacity style={s.btn} onPress={() => run(async () => { const r = await api('update.install', upd); setMsg(r.message); })}>
                  <Text style={s.btnText}>Скачать APK</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          {tab === 'plan' && plan && (
            <>
              <View style={s.card}>
                <Text style={s.h2}>{plan.project.name}</Text>
                <Text style={s.small}>Финиш с учётом людей: {plan.finish_leveled}</Text>
                <Text style={s.small}>Срок: {plan.deadline}</Text>
                <Text style={plan.deficit_days > 0 ? s.bad : s.good}>{plan.deficit_days > 0 ? 'Опоздание ' + plan.deficit_days + ' дн.' : 'В срок'}</Text>
              </View>
              <View style={s.card}>
                <Text style={s.h2}>График</Text>
                {plan.tasks.map((t) => {
                  const a0 = new Date(plan.start_date).getTime();
                  const a1 = Math.max(new Date(plan.deadline).getTime(), ...plan.tasks.map((x) => new Date(x.level_end).getTime()));
                  const span = Math.max(1, a1 - a0);
                  const a = Math.max(0, (new Date(t.level_start).getTime() - a0) / span);
                  const b = Math.max(a, (new Date(t.level_end).getTime() - a0) / span);
                  return (
                    <View key={t.id} style={{ marginBottom: 8 }}>
                      <Text style={s.small}>{t.name}</Text>
                      <View style={s.track}><View style={[s.bar, { left: (a * 100) + '%', width: Math.max(2, (b - a) * 100) + '%', backgroundColor: t.critical ? '#dc2626' : '#2563eb' }]} /></View>
                      <Text style={s.tiny}>{t.level_start} → {t.level_end} · {t.duration_days} дн · резерв {t.slack}</Text>
                    </View>
                  );
                })}
              </View>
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
          {tab === 'works' && ds && (
            <View style={s.card}>
              <Text style={s.h2}>Работы ({ds.tasks.length})</Text>
              {ds.tasks.map((t) => (
                <View key={t.id} style={{ marginBottom: 6 }}>
                  <Text style={s.small}>{t.name}</Text>
                  <Text style={s.tiny}>{t.start_plan || '—'} → {t.end_plan || '—'} · {t.duration_days} дн · {t.progress}% · {t.responsible || '—'} · {t.status}</Text>
                </View>
              ))}
            </View>
          )}
          {tab === 'people' && ds && (
            <>
              <View style={s.card}>
                <Text style={s.h2}>Ответственные</Text>
                {ds.resources.map((r) => <Text key={r.id} style={s.small}>{r.name} — {(meta.roles || {})[r.role] || r.role}</Text>)}
              </View>
              <View style={s.card}>
                <Text style={s.h2}>Пересечения</Text>
                {(plan ? plan.conflicts : []).map((c, i) => <Text key={i} style={s.bad}>{c.date} · {c.name}: {c.units.toFixed(2)} / {c.capacity}</Text>)}
                {plan && !plan.conflicts.length && <Text style={s.good}>Пересечений нет</Text>}
              </View>
            </>
          )}
          {tab === 'settings' && (
            <View style={s.card}>
              <Text style={s.h2}>Облако Mail</Text>
              <Text style={s.small}>Логин (почта)</Text>
              <TextInput style={s.input} value={cfg.sync_user} onChangeText={(v) => setCfg({ ...cfg, sync_user: v })} autoCapitalize="none" placeholder="name@mail.ru" />
              <Text style={s.small}>Пароль внешнего приложения</Text>
              <TextInput style={s.input} value={secret} onChangeText={setSecretState} secureTextEntry placeholder={cfg.has_secret ? 'сохранён' : 'из Mail ID'} />
              <Text style={s.small}>Папка базы проектов</Text>
              <TextInput style={s.input} value={cfg.basa_dir} onChangeText={(v) => setCfg({ ...cfg, basa_dir: v })} autoCapitalize="none" />
              <Text style={s.small}>Имя устройства</Text>
              <TextInput style={s.input} value={cfg.device_name} onChangeText={(v) => setCfg({ ...cfg, device_name: v })} />
              <TouchableOpacity style={s.btn} onPress={() => run(async () => { await persist(); setSecretState(''); setMsg('Настройки сохранены'); })}><Text style={s.btnText}>Сохранить</Text></TouchableOpacity>
              <TouchableOpacity style={[s.btn, s.grey]} onPress={refresh}><Text style={s.btnText}>Загрузить базу проектов</Text></TouchableOpacity>
              <Text style={s.tiny}>Читается {'{папка}'}/projects.db.gz из Облака Mail. Пароль хранится только на устройстве.</Text>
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
  pad: { paddingHorizontal: 12, paddingTop: 8 },
  select: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 12 },
  selectText: { fontSize: 15, fontWeight: '600', flex: 1 },
  dropdown: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, marginTop: 4, maxHeight: 260 },
  option: { padding: 12, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  tabs: { flexDirection: 'row', padding: 8, gap: 6 },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: '#e5e7eb', alignItems: 'center' },
  tabActive: { backgroundColor: '#2563eb' }, tabText: { fontSize: 12, color: '#374151' },
  card: { backgroundColor: '#fff', borderRadius: 10, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: '#e5e7eb' },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 8 },
  small: { fontSize: 13, color: '#374151', marginBottom: 2 }, tiny: { fontSize: 11, color: '#6b7280' },
  good: { color: '#15803d', fontWeight: '600' }, bad: { color: '#b91c1c', fontSize: 13 },
  btn: { backgroundColor: '#2563eb', padding: 10, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  grey: { backgroundColor: '#475569' }, btnText: { color: '#fff', fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 10, backgroundColor: '#fff', marginBottom: 6 },
  track: { height: 10, backgroundColor: '#e5e7eb', borderRadius: 5, marginTop: 3, overflow: 'hidden' },
  bar: { position: 'absolute', top: 0, bottom: 0, borderRadius: 5 },
  errBox: { backgroundColor: '#fee2e2', marginHorizontal: 12, padding: 10, borderRadius: 8 },
  errText: { color: '#991b1b', fontSize: 13 },
  okBox: { backgroundColor: '#dcfce7', marginHorizontal: 12, padding: 10, borderRadius: 8 },
  okText: { color: '#166534', fontSize: 13 }
});
