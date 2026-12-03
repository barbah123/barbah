import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Linking, Platform, Pressable, Text, View } from 'react-native';
import { api, can, Employee, Invite, Me, Role } from '../api';
import { InviteCard } from './EmployeeDetailScreen';
import { DateField, yearsAgo } from '../DateField';
import { colors } from '../theme';
import { Badge, Button, Card, Chip, Empty, ErrorText, Header, Input, ROLE_LABEL, s } from '../ui';


export default function EmployeesScreen({
  me, onBack, onAdd, onOpen,
}: { me: Me; onBack: () => void; onAdd: () => void; onOpen: (e: Employee) => void }) {
  const isHR = me.role === 'admin' || me.role === 'hr';
  const canAdd = can(me, 'employees');
  const [list, setList] = useState<Employee[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  const canReport = can(me, 'report');
  const [busy, setBusy] = useState(false);

  /** Çalışan raporunu Excel (CSV) olarak açar; İK isterse hassas bilgileri de ekler (denetim kaydına yazılır). */
  async function download(sensitive: boolean) {
    setBusy(true); setError(null);
    try { const { url } = await api.reports.employeesLink(sensitive); await Linking.openURL(url); }
    catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }
  function excel() {
    if (!(isHR && can(me, 'employees'))) return download(false);
    const q = 'Kimlik numarası, engel derecesi, hesap numarası ve IBAN da eklensin mi? Eklenirse bu dışa aktarım denetim kaydına yazılır.';
    if (Platform.OS === 'web') return download(window.confirm(`Çalışan raporu\n\n${q}\n\nTamam: hassas bilgilerle · İptal: hassas bilgiler olmadan`));
    Alert.alert('Çalışan raporu', q, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Hassas bilgiler olmadan', onPress: () => download(false) },
      { text: 'Hassas bilgilerle', style: 'destructive', onPress: () => download(true) },
    ]);
  }

  const load = useCallback(async () => {
    try {
      const all = await api.employees.list({ q: query || undefined });
      // Müdür yalnızca kendisine bağlı ekibi yönetir
      setList(isHR ? all : all.filter((e) => e.manager_id === me.id));
    } catch (e: any) {
      setError(e.message);
    }
  }, [query, isHR, me.id]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <View style={s.screen}>
      <Header
        title={isHR ? 'Çalışanlar' : 'Ekibim'}
        onBack={onBack}
        right={canAdd && <Pressable onPress={onAdd} hitSlop={10}><Text style={{ color: colors.primary, fontWeight: '700', fontSize: 16 }}>+ Ekle</Text></Pressable>}
      />
      <FlatList
        contentContainerStyle={s.content}
        data={list ?? []}
        keyExtractor={(e) => e.id}
        ListHeaderComponent={
          <>
            {canAdd && <Button title={isHR ? '+ Çalışan ekle' : '+ Ekibime çalışan ekle'} onPress={onAdd} style={{ marginBottom: 12 }} />}
            {canReport && (
              <Button title="Çalışan raporu (Excel)" variant="outline" onPress={excel} loading={busy} style={{ marginBottom: 12 }} />
            )}
            <View style={[s.row, { gap: 8 }]}>
              <View style={{ flex: 1 }}>
                <Input
                  placeholder="Ara: ad, unvan, birim"
                  value={query}
                  onChangeText={setQuery}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                  // Tarayıcının giriş ekranındaki e-postayı buraya doldurmaması için
                  {...({ name: 'employee-search', 'data-lpignore': 'true' } as object)}
                />
              </View>
              {query ? <Button title="Temizle" variant="outline" onPress={() => setQuery('')} style={{ marginBottom: 12 }} /> : null}
            </View>
            {list && (
              <Text style={[s.sub, { marginBottom: 8 }]}>
                {query ? `"${query}" aramasına uyan ${list.length} kişi` : `Toplam ${list.length} çalışan`}
              </Text>
            )}
            <ErrorText text={error} />
          </>
        }
        ListEmptyComponent={list ? <Empty text={query ? "Aramaya uyan çalışan yok" : "Henüz çalışan yok"} /> : null}
        renderItem={({ item: e }) => (
          <Pressable onPress={() => onOpen(e)}>
            <Card>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={[s.text, { fontWeight: '700', flex: 1 }]}>{e.first_name} {e.last_name}</Text>
                {e.role ? <Badge text={ROLE_LABEL[e.role]} color={colors.primary} />
                  : e.invite_pending ? <Badge text="Davet bekliyor" color={colors.warn} />
                  : <Badge text="Hesap yok" color={colors.sub} />}
              </View>
              <Text style={s.sub}>{[e.title, e.department_name, e.email].filter(Boolean).join(' · ')}</Text>
            </Card>
          </Pressable>
        )}
      />
    </View>
  );
}

export function AddEmployeeScreen({ me, onBack, onSaved }: { me: Me; onBack: () => void; onSaved: () => void }) {
  const isHR = me.role === 'admin' || me.role === 'hr';
  const [f, setF] = useState({
    first_name: '', last_name: '', email: '', phone: '', title: '', hire_date: '', birth_date: '',
  });
  const [invite, setInvite] = useState<Invite | null>(null);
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
      const r = await api.employees.create({
        first_name: f.first_name.trim(),
        last_name: f.last_name.trim(),
        email: f.email.trim() || undefined,
        phone: f.phone.trim() || undefined,
        title: f.title.trim() || undefined,
        hire_date: f.hire_date.trim() || undefined,
        birth_date: f.birth_date || undefined,
        department_id: dep ?? undefined,
        role: isHR ? role : undefined,
      });
      if (r.invite) setInvite(r.invite);
      else onSaved();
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
            <DateField label="İşe başlama" value={f.hire_date} onChange={(v) => setF((x) => ({ ...x, hire_date: v }))} placeholder="İşe giriş tarihini seçin" />
            <DateField label="Doğum tarihi" value={f.birth_date} onChange={(v) => setF((x) => ({ ...x, birth_date: v }))} min="1930-01-01" max={yearsAgo(14)} initial={yearsAgo(30)}
              placeholder="Yıllık izin hesabı için (isteğe bağlı)" />

            <Text style={s.label}>Birim</Text>
            <View style={[s.row, { flexWrap: 'wrap', gap: 8, marginBottom: 8 }]}>
              {deps.map((d) => (
                <Chip key={d.id} label={d.name} active={dep === d.id} onPress={() => setDep(dep === d.id ? null : d.id)} />
              ))}
            </View>
            {isHR && <View style={[s.row, { gap: 8, marginBottom: 12 }]}>
              <View style={{ flex: 1 }}>
                <Input placeholder="Yeni birim adı" value={newDep} onChangeText={setNewDep} style={{ marginBottom: 0 }} />
              </View>
              <Button title="Ekle" variant="outline" onPress={addDep} style={{ marginBottom: 12 }} />
            </View>}

            {!isHR ? (
              <Card>
                <Text style={s.sub}>
                  Çalışan sizin ekibinize eklenir. Kaydettikten sonra oluşan aktivasyon kodunu çalışana WhatsApp/SMS ile gönderin.
                </Text>
              </Card>
            ) : <Card>
              <Text style={s.h2}>Uygulamadaki yetkisi</Text>
              <Text style={[s.sub, { marginBottom: 10 }]}>
                Kaydettikten sonra bir aktivasyon kodu oluşur; kodu çalışana WhatsApp/SMS ile gönderin.
                Çalışan uygulamayı mağazadan indirip kodla kendi parolasını belirler.
              </Text>
              <View style={[s.row, { flexWrap: 'wrap', gap: 8 }]}>
                {(['employee', 'manager', 'hr'] as Role[]).map((r) => (
                  <Chip key={r} label={ROLE_LABEL[r]} active={role === r} onPress={() => setRole(r)} />
                ))}
              </View>
            </Card>}

            <ErrorText text={error} />
            {invite ? (
              <>
                <InviteCard invite={invite} />
                <Button title="Tamam" variant="outline" onPress={onSaved} />
              </>
            ) : (
              <Button title="Kaydet" onPress={save} loading={saving} />
            )}
          </>
        }
      />
    </View>
  );
}

