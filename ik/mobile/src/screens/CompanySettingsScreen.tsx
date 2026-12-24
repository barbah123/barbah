import { useEffect, useState } from 'react';
import { Alert, ScrollView, Switch, Text, View } from 'react-native';
import { api, Me, TenantSettings } from '../api';
import { colors } from '../theme';
import { Button, Card, Chip, ErrorText, Header, Input, s } from '../ui';
import { TimeField } from '../DateField';

const DAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const SUB: Record<string, string> = { trialing: 'Deneme', active: 'Aktif', past_due: 'Ödeme gecikti', canceled: 'İptal' };

export default function CompanySettingsScreen({ me, onBack, onDeleted }: { me: Me; onBack: () => void; onDeleted: () => void }) {
  const [t, setT] = useState<TenantSettings | null>(null);
  const [del, setDel] = useState({ name: '', password: '' });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { api.tenant.get().then(setT).catch((e) => setError(e.message)); }, []);
  if (!t) return <View style={s.screen}><Header title="Şirket ayarları" onBack={onBack} /><ErrorText text={error} /></View>;

  const up = (patch: Partial<TenantSettings>) => setT({ ...t, ...patch });
  const toggleDay = (d: number) => up({ workdays: t.workdays.includes(d) ? t.workdays.filter((x) => x !== d) : [...t.workdays, d].sort() });

  async function save() {
    setBusy('save');
    setError(null);
    try {
      setT(await api.tenant.update({
        name: t!.name, workdays: t!.workdays, work_start: t!.work_start, work_end: t!.work_end,
        late_tolerance_min: Number(t!.late_tolerance_min),
        morning_reminder_enabled: t!.morning_reminder_enabled, morning_reminder_time: t!.morning_reminder_time,
        evening_reminder_enabled: t!.evening_reminder_enabled, evening_reminder_time: t!.evening_reminder_time,
        auto_attendance_enabled: t!.auto_attendance_enabled,
      }));
      Alert.alert('Kaydedildi');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  const ends = t.subscription_status === 'trialing' ? t.trial_ends_at : t.current_period_end;

  return (
    <View style={s.screen}>
      <Header title="Şirket ayarları" onBack={onBack} />
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Card>
          <Text style={s.h2}>Abonelik</Text>
          <Text style={s.text}>{t.plan_name} · {SUB[t.subscription_status] ?? t.subscription_status}</Text>
          <Text style={s.sub}>
            {t.active_employees} / {t.seat_limit} çalışan
            {ends ? ` · ${t.subscription_status === 'trialing' ? 'Deneme bitişi' : 'Dönem sonu'}: ${new Date(ends * 1000).toLocaleDateString('tr-TR')}` : ''}
          </Text>
          <Text style={[s.sub, { marginTop: 6 }]}>Paket yükseltme ve fatura için destek ekibiyle iletişime geçin.</Text>
        </Card>

        <Input label="Şirket adı" value={t.name} onChangeText={(v) => up({ name: v })} />

        <Card>
          <Text style={s.h2}>Çalışma düzeni</Text>
          <Text style={s.label}>Çalışma günleri</Text>
          <View style={[s.row, { flexWrap: 'wrap', gap: 6, marginBottom: 12 }]}>
            {DAYS.map((d, i) => <Chip key={d} label={d} active={t.workdays.includes(i + 1)} onPress={() => toggleDay(i + 1)} />)}
          </View>
          <View style={[s.row, { gap: 10 }]}>
            <View style={{ flex: 1 }}><TimeField label="Mesai başlangıcı" value={t.work_start} onChange={(v) => up({ work_start: v })} initial="09:00" clearable={false} /></View>
            <View style={{ flex: 1 }}><TimeField label="Mesai bitişi" value={t.work_end} onChange={(v) => up({ work_end: v })} initial="18:00" clearable={false} /></View>
          </View>
          <Input label="Geç kalma toleransı (dk)" keyboardType="number-pad" value={String(t.late_tolerance_min)}
            onChangeText={(v) => up({ late_tolerance_min: Number(v.replace(/\D/g, '')) || 0 })} />
          <Text style={s.sub}>Resmi tatiller ve arifeler otomatik uygulanır.</Text>
        </Card>

        <Card>
          <Text style={s.h2}>Giriş-çıkış</Text>
          <ToggleRow
            title="Otomatik giriş-çıkış"
            sub="Çalışan işyeri bölgesine girince giriş, ayrılınca çıkış kendiliğinden alınır ve bildirim gider. Öğle arası gibi ara çıkışlar kaydedilir; puantajda günün ilk girişi ile son çıkışı esas alınır."
            value={t.auto_attendance_enabled} onChange={(v) => up({ auto_attendance_enabled: v })}
          />
          <Text style={s.sub}>Çalışanlar kayıtlarını değiştiremez; eksik/yanlış kayıt için düzeltme talebi bırakır, yönetici düzeltir.</Text>
        </Card>

        <Card>
          <Text style={s.h2}>Hatırlatmalar</Text>
          <ToggleRow
            title="Sabah giriş hatırlatması" sub="Çalışma günlerinde, henüz giriş yapmamış olanlara günde bir kez"
            value={t.morning_reminder_enabled} onChange={(v) => up({ morning_reminder_enabled: v })}
          />
          {t.morning_reminder_enabled && <TimeField label="Saat" value={t.morning_reminder_time} onChange={(v) => up({ morning_reminder_time: v })} initial="08:45" clearable={false} />}
          <ToggleRow
            title="Çıkış hatırlatması" sub="Çalışma günlerinde bu saatte hâlâ içeride görünenlere (arifede 13:00)"
            value={t.evening_reminder_enabled} onChange={(v) => up({ evening_reminder_enabled: v })}
          />
          {t.evening_reminder_enabled && <TimeField label="Saat" value={t.evening_reminder_time} onChange={(v) => up({ evening_reminder_time: v })} initial="18:00" clearable={false} />}
        </Card>

        <ErrorText text={error} />
        <Button title="Kaydet" onPress={save} loading={busy === 'save'} style={{ marginBottom: 28 }} />

        {me.role === 'admin' && (
          <Card style={{ borderColor: colors.danger }}>
            <Text style={[s.h2, { color: colors.danger }]}>Şirket hesabını sil</Text>
            <Text style={[s.sub, { marginBottom: 10 }]}>
              Tüm kullanıcıların erişimi hemen kapanır; çalışan ve giriş-çıkış verileri 30 gün sonra kalıcı olarak silinir.
              Silmeden önce puantaj raporlarınızı indirin.
            </Text>
            <Input placeholder={`Onay için şirket adını yazın: ${t.name}`} value={del.name} onChangeText={(v) => setDel({ ...del, name: v })} />
            <Input placeholder="Parolanız" secureTextEntry value={del.password} onChangeText={(v) => setDel({ ...del, password: v })} />
            <Button
              title="Şirket hesabını sil" color={colors.danger} loading={busy === 'del'} disabled={del.name !== t.name || !del.password}
              onPress={() => Alert.alert('Son onay', 'Şirket hesabı silinecek. Emin misiniz?', [
                { text: 'Vazgeç', style: 'cancel' },
                {
                  text: 'Sil', style: 'destructive', onPress: async () => {
                    setBusy('del');
                    try { await api.tenant.delete(del.password, del.name); onDeleted(); }
                    catch (e: any) { setError(e.message); setBusy(null); }
                  },
                },
              ])}
            />
          </Card>
        )}
      </ScrollView>
    </View>
  );
}

function ToggleRow({ title, sub, value, onChange }: { title: string; sub: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={[s.row, { justifyContent: 'space-between', marginBottom: 10 }]}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={[s.text, { fontWeight: '600' }]}>{title}</Text>
        <Text style={s.sub}>{sub}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.primary, false: colors.border }} />
    </View>
  );
}
