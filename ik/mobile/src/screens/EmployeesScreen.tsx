import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { api, Employee, Role } from '../api';
import { colors } from '../theme';
import { Badge, Button, Card, Empty, ErrorText, Header, Input, s } from '../ui';

const ROLE_LABEL: Record<Role, string> = { admin: 'Yönetici', hr: 'İK', manager: 'Müdür', employee: 'Çalışan' };

export default function EmployeesScreen({
  onBack, onAdd, onOpen,
}: { onBack: () => void; onAdd: () => void; onOpen: (e: Employee) => void }) {
  const [list, setList] = useState<Employee[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setList(await api.employees.list({ q: query || undefined }));
    } catch (e: any) {
      setError(e.message);
    }
  }, [query]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <View style={s.screen}>
      <Header
        title="Çalışanlar"
        onBack={onBack}
        right={<Pressable onPress={onAdd} hitSlop={10}><Text style={{ color: colors.primary, fontWeight: '700', fontSize: 16 }}>+ Ekle</Text></Pressable>}
      />
      <FlatList
        contentContainerStyle={s.content}
        data={list ?? []}
        keyExtractor={(e) => e.id}
        ListHeaderComponent={
          <>
            <Input placeholder="Ara (ad, e-posta, unvan)" value={query} onChangeText={setQuery} autoCapitalize="none" />
            <ErrorText text={error} />
          </>
        }
        ListEmptyComponent={list ? <Empty text="Çalışan bulunamadı" /> : null}
        renderItem={({ item: e }) => (
          <Pressable onPress={() => onOpen(e)}>
            <Card>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={[s.text, { fontWeight: '700', flex: 1 }]}>{e.first_name} {e.last_name}</Text>
                {e.role && <Badge text={ROLE_LABEL[e.role]} color={colors.primary} />}
              </View>
              <Text style={s.sub}>{[e.title, e.department_name, e.email].filter(Boolean).join(' · ')}</Text>
            </Card>
          </Pressable>
        )}
      />
    </View>
  );
}

export function AddEmployeeScreen({ onBack, onSaved }: { onBack: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    first_name: '', last_name: '', email: '', phone: '', title: '', hire_date: '', password: '',
  });
  const [role, setRole] = useState<Role>('employee');
  const [deps, setDeps] = useState<{ id: string; name: string }[]>([]);
  const [dep, setDep] = useState<string | null>(null);
  const [newDep, setNewDep] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  useEffect(() => { api.departments.list().then(setDeps).catch(() => {}); }, []);

  async function addDep() {
    if (!newDep.trim()) return;
    try {
      const { id } = await api.departments.create(newDep.trim());
      setDeps([...deps, { id, name: newDep.trim() }]);
      setDep(id);
      setNewDep('');
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function save() {
    setError(null);
    setSaving(true);
    try {
      await api.employees.create({
        first_name: f.first_name.trim(),
        last_name: f.last_name.trim(),
        email: f.email.trim() || undefined,
        phone: f.phone.trim() || undefined,
        title: f.title.trim() || undefined,
        hire_date: f.hire_date.trim() || undefined,
        department_id: dep ?? undefined,
        login: f.password ? { email: f.email.trim(), password: f.password, role } : undefined,
      });
      onSaved();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={s.screen}>
      <Header title="Yeni çalışan" onBack={onBack} />
      <FlatList
        data={[]}
        renderItem={null}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={s.content}
        ListHeaderComponent={
          <>
            <Input label="Ad *" value={f.first_name} onChangeText={set('first_name')} />
            <Input label="Soyad *" value={f.last_name} onChangeText={set('last_name')} />
            <Input label="E-posta" value={f.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" />
            <Input label="Telefon" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
            <Input label="Unvan" value={f.title} onChangeText={set('title')} />
            <Input label="İşe başlama (YYYY-AA-GG)" value={f.hire_date} onChangeText={set('hire_date')} placeholder="2026-12-01" />

            <Text style={s.label}>Birim</Text>
            <View style={[s.row, { flexWrap: 'wrap', gap: 8, marginBottom: 8 }]}>
              {deps.map((d) => (
                <Chip key={d.id} label={d.name} active={dep === d.id} onPress={() => setDep(dep === d.id ? null : d.id)} />
              ))}
            </View>
            <View style={[s.row, { gap: 8, marginBottom: 12 }]}>
              <View style={{ flex: 1 }}>
                <Input placeholder="Yeni birim adı" value={newDep} onChangeText={setNewDep} style={{ marginBottom: 0 }} />
              </View>
              <Button title="Ekle" variant="outline" onPress={addDep} style={{ marginBottom: 12 }} />
            </View>

            <Card>
              <Text style={s.h2}>Uygulama hesabı</Text>
              <Text style={[s.sub, { marginBottom: 10 }]}>
                Parola girerseniz çalışan bu e-posta ile uygulamaya giriş yapıp giriş-çıkış kaydedebilir.
              </Text>
              <Input label="Geçici parola (en az 8 karakter)" value={f.password} onChangeText={set('password')} secureTextEntry />
              <View style={[s.row, { flexWrap: 'wrap', gap: 8 }]}>
                {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                  <Chip key={r} label={ROLE_LABEL[r]} active={role === r} onPress={() => setRole(r)} />
                ))}
              </View>
            </Card>

            <ErrorText text={error} />
            <Button title="Kaydet" onPress={save} loading={saving} />
          </>
        }
      />
    </View>
  );
}

export function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1,
        borderColor: active ? colors.primary : colors.border,
        backgroundColor: active ? colors.primary : colors.card,
      }}
    >
      <Text style={{ color: active ? colors.primaryText : colors.text, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}
