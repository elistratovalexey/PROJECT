import React, { useEffect, useState } from 'react';
import { SafeAreaView, View, Text, TextInput, Button, FlatList, ScrollView, StyleSheet } from 'react-native';
import Constants from 'expo-constants';

const DEFAULT_URL = Constants.expoConfig?.extra?.apiUrl || 'http://10.0.2.2:3000';

export default function App() {
  const [url, setUrl] = useState(DEFAULT_URL);
  const [projects, setProjects] = useState([]);
  const [plan, setPlan] = useState(null);
  const [err, setErr] = useState('');
  const get = async (p) => {
    const r = await fetch(url.replace(/\/$/, '') + '/api' + p);
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || 'HTTP ' + r.status);
    return d;
  };
  const load = async () => {
    try { setErr(''); setProjects(await get('/projects')); } catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); }, []);
  const open = async (id) => { try { setPlan(await get('/plan/' + id)); } catch (e) { setErr(e.message); } };

  return (
    <SafeAreaView style={s.wrap}>
      <Text style={s.h}>Project Manager</Text>
      <View style={s.row}>
        <TextInput style={s.in} value={url} onChangeText={setUrl} autoCapitalize="none" placeholder="http://IP-сервера:3000" />
        <Button title="Обновить" onPress={load} />
      </View>
      {!!err && <Text style={s.err}>{err}</Text>}
      <FlatList
        data={projects}
        keyExtractor={(i) => String(i.id)}
        renderItem={({ item }) => (
          <Text style={s.item} onPress={() => open(item.id)}>
            {item.name}{'\n'}<Text style={s.sub}>срок: {item.deadline} · приоритет {item.priority}</Text>
          </Text>
        )}
        ListEmptyComponent={<Text style={s.sub}>Проектов нет. Нажмите «Обновить» после настройки адреса.</Text>}
      />
      {plan && (
        <ScrollView style={s.plan}>
          <Text style={s.h2}>{plan.project.name}</Text>
          <Text>Финиш с ресурсами: {plan.finish_leveled} · срок: {plan.deadline}</Text>
          <Text style={plan.deficit_days > 0 ? s.err : s.ok}>
            {plan.deficit_days > 0 ? 'Опоздание: ' + plan.deficit_days + ' дн.' : 'В срок'}
          </Text>
          {(plan.suggestions || []).map((t, i) => <Text key={i} style={s.sub}>• {t}</Text>)}
          {(plan.tasks || []).map((t) => (
            <Text key={t.id} style={t.critical ? s.crit : s.sub}>
              {t.name}: {t.level_start} → {t.level_end} ({t.duration_days} дн., резерв {t.slack})
            </Text>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  wrap: { flex: 1, padding: 12, backgroundColor: '#f6f7f9' },
  h: { fontSize: 20, fontWeight: '700', marginBottom: 8 },
  h2: { fontSize: 16, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 8 },
  in: { flex: 1, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 6, padding: 6, backgroundColor: '#fff' },
  item: { padding: 10, backgroundColor: '#fff', borderRadius: 8, marginBottom: 6, fontSize: 16 },
  sub: { fontSize: 12, color: '#475569' },
  err: { color: '#b91c1c', marginVertical: 4 },
  ok: { color: '#15803d', fontWeight: '600' },
  crit: { fontSize: 12, color: '#b91c1c' },
  plan: { maxHeight: '55%', backgroundColor: '#fff', padding: 10, borderRadius: 8 }
});
