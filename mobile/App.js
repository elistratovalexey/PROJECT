import React, { useEffect, useState } from 'react';
import { SafeAreaView, View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'pm.serverUrl';
const TABS = [['projects', 'Проекты'], ['plan', 'План'], ['people', 'Люди'], ['settings', 'Настройки']];

function Timeline({ plan }) {
  if (!plan || !plan.tasks || !plan.tasks.length) return null;
  const t0 = new Date(plan.start_date).getTime();
  const t1 = Math.max(new Date(plan.deadline).getTime(), ...plan.tasks.map((t) => new Date(t.level_end).getTime()));
  const span = Math.max(1, t1 - t0);
  return (
    <View style={s.card}>
      <Text style={s.h2}>График работ</Text>
      {plan.tasks.map((t) => {
        const a = Math.max(0, (new Date(t.level_start).getTime() - t0) / span);
        const b = Math.max(a, (new Date(t.level_end).getTime() - t0) / span);
        return (
          <View key={t.id} style={{ marginBottom: 8 }}>
            <Text style={s.small}>{t.name}</Text>
            <View style={s.track}>
              <View style={[s.bar, { left: (a * 100) + '%', width: Math.max(2, (b - a) * 100) + '%', backgroundColor: t.critical ? '#dc2626' : '#2563eb' }]} />
            </View>
            <Text style={s.tiny}>{t.level_start} → {t.level_end} · {t.duration_days} дн · резерв {t.slack} дн</Text>
          </View>
        );
      })}
      <Text style={s.tiny}>Красный — критический путь (задерживать нельзя)</Text>
    </View>
  );
}

export default function App() {
  const [url, setUrl] = useState('');
  const [tab, setTab] = useState('settings');
  const [meta, setMeta] = useState({ stages: {}, roles: {} });
  const [projects, setProjects] = useState([]);
  const [resources, setResources] = useState([]);
  const [plan, setPlan] = useState(null);
  const [conflicts, setConflicts] = useState([]);
  const [pid, setPid] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    (async () => {
      const saved = await AsyncStorage.getItem(KEY);
      if (saved) { setUrl(saved); setTab('projects'); }
    })();
  }, []);

  const api = async (path, opts) => {
    const base = url.trim().replace(/\/+$/, '');
    if (!base) throw new Error('Сначала укажите адрес сервера на вкладке «Настройки».');
    let r;
    try {
      r = await fetch(base + '/api' + path, opts);
    } catch (e) {
      throw new Error('Нет связи с ' + base + '.\nПроверьте: 1) на сервере выполнено pm start; 2) телефон в той же Wi-Fi сети; 3) адрес — IP сервера (10.0.2.2 годится только для эмулятора); 4) порт открыт: sudo ufw allow 3000/tcp.');
    }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || ('Ошибка сервера HTTP ' + r.status));
    return d;
  };

  const loadAll = async () => {
    setBusy(true); setErr(''); setInfo('');
    try {
      const m = await api('/meta');
      setMeta(m);
      const [p, r] = await Promise.all([api('/projects'), api('/resources')]);
      setProjects(p); setResources(r);
      if (p.length && !pid) setPid(p[0].id);
      setInfo('Связь есть. Проектов: ' + p.length + ', людей: ' + r.length + ', сервер v' + (m.version || '?'));
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const openPlan = async (id) => {
    setBusy(true); setErr('');
    try { setPid(id); setPlan(await api('/plan/' + id)); setTab('plan'); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const loadConflicts = async () => {
    setBusy(true); setErr('');
    try { setConflicts(await api('/conflicts')); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const saveUrl = async () => {
    await AsyncStorage.setItem(KEY, url.trim());
    await loadAll();
  };

  const seed = async () => {
    setBusy(true); setErr('');
    try { await api('/seed', { method: 'POST' }); await loadAll(); setInfo('Демо-проект создан.'); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  useEffect(() => { if (url && tab === 'projects' && !projects.length) loadAll(); }, [tab, url]);
  useEffect(() => { if (tab === 'people') loadConflicts(); }, [tab]);
  useEffect(() => { if (tab === 'plan' && pid && !plan) openPlan(pid); }, [tab]);

  const tree = (parent = null, depth = 0) =>
    projects.filter((p) => (p.parent_id || null) === parent).map((p) => (
      <View key={p.id} style={[s.item, { marginLeft: depth * 12 }]}>
        <Text style={s.itemTitle}>{p.name}</Text>
        <Text style={s.small}>Срок: {p.deadline} · старт {p.start_date} · приоритет {p.priority}</Text>
        <TouchableOpacity style={s.btn} onPress={() => openPlan(p.id)}>
          <Text style={s.btnText}>Открыть план</Text>
        </TouchableOpacity>
        {tree(p.id, depth + 1)}
      </View>
    ));

  return (
    <SafeAreaView style={s.wrap}>
      <View style={s.header}>
        <Text style={s.h1}>Project Manager</Text>
        {busy ? <ActivityIndicator color="#2563eb" /> : <Text style={s.tiny}>{url ? url : 'адрес не задан'}</Text>}
      </View>

      <View style={s.tabs}>
        {TABS.map(([k, title]) => (
          <TouchableOpacity key={k} style={[s.tab, tab === k && s.tabActive]} onPress={() => setTab(k)}>
            <Text style={[s.tabText, tab === k && s.tabTextActive]}>{title}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {!!err && <View style={s.errBox}><Text style={s.errText}>{err}</Text></View>}
      {!!info && <View style={s.okBox}><Text style={s.okText}>{info}</Text></View>}

      <ScrollView style={{ flex: 1 }} refreshControl={<RefreshControl refreshing={busy} onRefresh={loadAll} />}>
        {tab === 'projects' && (
          <View style={s.pad}>
            {!projects.length && <Text style={s.small}>Проектов нет. Проверьте связь на вкладке «Настройки» или создайте демо-проект там же.</Text>}
            {tree()}
          </View>
        )}

        {tab === 'plan' && (
          <View style={s.pad}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
              {projects.map((p) => (
                <TouchableOpacity key={p.id} style={[s.chip, pid === p.id && s.chipActive]} onPress={() => openPlan(p.id)}>
                  <Text style={[s.chipText, pid === p.id && { color: '#fff' }]}>{p.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            {!plan && <Text style={s.small}>Выберите проект.</Text>}
            {plan && plan.project && (
              <>
                <View style={s.card}>
                  <Text style={s.h2}>{plan.project.name}</Text>
                  <Text style={s.small}>Старт: {plan.start_date}</Text>
                  <Text style={s.small}>Финиш по плану: {plan.finish_leveled}</Text>
                  <Text style={s.small}>Жёсткий срок: {plan.deadline}</Text>
                  <Text style={plan.deficit_days > 0 ? s.bad : s.good}>
                    {plan.deficit_days > 0 ? 'Опоздание ' + plan.deficit_days + ' раб. дн.' : 'Укладываемся в срок'}
                  </Text>
                </View>
                <Timeline plan={plan} />
                <View style={s.card}>
                  <Text style={s.h2}>Как успеть в срок</Text>
                  {(plan.scenarios || []).map((x) => (
                    <View key={x.key} style={s.row}>
                      <Text style={[s.small, { flex: 1 }]}>{x.title}</Text>
                      <Text style={s.tiny}>{x.finish_date}</Text>
                      <Text style={[s.tiny, x.meets_deadline ? s.good : s.bad]}> −{x.gain_days} дн</Text>
                    </View>
                  ))}
                </View>
                <View style={s.card}>
                  <Text style={s.h2}>Рекомендации</Text>
                  {(plan.suggestions || []).map((t, i) => <Text key={i} style={s.small}>• {t}</Text>)}
                </View>
                <View style={s.card}>
                  <Text style={s.h2}>Задачи</Text>
                  {(plan.tasks || []).map((t) => (
                    <View key={t.id} style={s.row}>
                      <Text style={[s.small, { flex: 1 }, t.critical && s.bad]}>{t.name}</Text>
                      <Text style={s.tiny}>{t.stage_ru}</Text>
                    </View>
                  ))}
                </View>
              </>
            )}
          </View>
        )}

        {tab === 'people' && (
          <View style={s.pad}>
            <View style={s.card}>
              <Text style={s.h2}>Сотрудники и отделы</Text>
              {resources.map((r) => (
                <View key={r.id} style={s.row}>
                  <Text style={[s.small, { flex: 1 }]}>{r.name}</Text>
                  <Text style={s.tiny}>{(meta.roles || {})[r.role] || r.role} · {r.department || '—'} · {r.capacity}</Text>
                </View>
              ))}
              {!resources.length && <Text style={s.small}>Список пуст.</Text>}
            </View>
            <View style={s.card}>
              <Text style={s.h2}>Пересечения проектов</Text>
              {conflicts.map((c, i) => (
                <View key={i} style={{ marginBottom: 6 }}>
                  <Text style={s.bad}>{c.date} · {c.resource} ({c.role})</Text>
                  <Text style={s.tiny}>Загрузка {c.load.toFixed(2)} при ёмкости {c.capacity}</Text>
                  <Text style={s.tiny}>{(c.items || []).join('; ')}</Text>
                </View>
              ))}
              {!conflicts.length && <Text style={s.good}>Пересечений нет.</Text>}
            </View>
          </View>
        )}

        {tab === 'settings' && (
          <View style={s.pad}>
            <View style={s.card}>
              <Text style={s.h2}>Адрес сервера</Text>
              <TextInput style={s.input} value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false}
                placeholder="http://192.168.1.50:3000" keyboardType="url" />
              <View style={s.row}>
                <TouchableOpacity style={[s.btn, { flex: 1 }]} onPress={saveUrl}><Text style={s.btnText}>Сохранить и проверить</Text></TouchableOpacity>
                <TouchableOpacity style={[s.btn, s.btnGrey, { flex: 1 }]} onPress={seed}><Text style={s.btnText}>Демо-данные</Text></TouchableOpacity>
              </View>
              <Text style={s.tiny}>IP сервера узнайте командой hostname -I. На сервере должно быть выполнено pm start. Телефон и сервер — в одной сети. 10.0.2.2 работает только в эмуляторе Android.</Text>
            </View>
            <View style={s.card}>
              <Text style={s.h2}>Подсказка</Text>
              <Text style={s.small}>1. На сервере: pm start && pm status</Text>
              <Text style={s.small}>2. Открыть порт: sudo ufw allow 3000/tcp</Text>
              <Text style={s.small}>3. Здесь ввести http://IP:3000 и нажать «Сохранить и проверить»</Text>
              <Text style={s.small}>4. Если проектов нет — нажать «Демо-данные»</Text>
            </View>
          </View>
        )}
        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#f6f7f9' },
  header: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  h1: { fontSize: 20, fontWeight: '700' },
  h2: { fontSize: 16, fontWeight: '700', marginBottom: 6 },
  tabs: { flexDirection: 'row', paddingHorizontal: 8, gap: 6, marginBottom: 6 },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: '#e5e7eb', alignItems: 'center' },
  tabActive: { backgroundColor: '#2563eb' },
  tabText: { fontSize: 13, color: '#374151' },
  tabTextActive: { color: '#fff', fontWeight: '600' },
  pad: { padding: 12 },
  card: { backgroundColor: '#fff', borderRadius: 10, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: '#e5e7eb' },
  item: { backgroundColor: '#fff', borderRadius: 10, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#e5e7eb' },
  itemTitle: { fontSize: 16, fontWeight: '600', marginBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  small: { fontSize: 13, color: '#374151' },
  tiny: { fontSize: 11, color: '#6b7280' },
  good: { color: '#15803d', fontWeight: '600', fontSize: 13 },
  bad: { color: '#b91c1c', fontWeight: '600', fontSize: 13 },
  btn: { backgroundColor: '#2563eb', padding: 10, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  btnGrey: { backgroundColor: '#475569' },
  btnText: { color: '#fff', fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 10, backgroundColor: '#fff', fontSize: 15 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, backgroundColor: '#e5e7eb', marginRight: 6 },
  chipActive: { backgroundColor: '#2563eb' },
  chipText: { fontSize: 13, color: '#374151' },
  track: { height: 10, backgroundColor: '#e5e7eb', borderRadius: 5, marginTop: 3, overflow: 'hidden' },
  bar: { position: 'absolute', top: 0, bottom: 0, borderRadius: 5 },
  errBox: { backgroundColor: '#fee2e2', marginHorizontal: 12, padding: 10, borderRadius: 8, marginBottom: 6 },
  errText: { color: '#991b1b', fontSize: 13 },
  okBox: { backgroundColor: '#dcfce7', marginHorizontal: 12, padding: 10, borderRadius: 8, marginBottom: 6 },
  okText: { color: '#166534', fontSize: 13 }
});
