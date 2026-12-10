// İzinlerim: yıllık izin bakiyesi, yeni izin talebi ve taleplerimin durumu.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, RefreshControl, ScrollView, Switch, Text, View } from 'react-native';
import { api, LeaveRequest, LeaveStatus, MyLeaves, PickedFile } from '../api';
import { ReportInfo, ReportPicker } from '../reportFile';
import { colors, dayLabel, todayISO } from '../theme';
import { Badge, Button, Card, Chip, Empty, ErrorText, Header, Input, s } from '../ui';

export const LEAVE_STATUS: Record<LeaveStatus, [string, string]> = {
  pending: ['Onay bekliyor', colors.warn],
  approved: ['Onaylandı', colors.in],
  rejected: ['Reddedildi', colors.danger],
  cancelled: ['İptal edildi', colors.sub],
};

export const fmtDays = (n: number) => `${String(Math.round(n * 10) / 10).replace('.', ',')} gün`;
export const leaveRange = (r: Pick<LeaveRequest, 'start_date' | 'end_date' | 'half_day'>) =>
  r.start_date === r.end_date ? `${dayLabel(r.start_date)}${r.half_day ? ' (yarım gün)' : ''}` : `${dayLabel(r.start_date)} – ${dayLabel(r.end_date)}`;

const shift = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const longDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

/** Onay penceresi: web'de Alert yalnızca tek düğme gösterdiği için confirm kullanılır. */
function confirm(title: string, body: string, ok: string, run: () => void) {
  if (Platform.OS === 'web') { if (window.confirm(`${title}\n\n${body}`)) run(); return; }
  Alert.alert(title, body, [{ text: 'Vazgeç', style: 'cancel' }, { text: ok, style: 'destructive', onPress: run }]);
}

/** Gün seçici: ‹ 21 Ara Pzt › — telefonda ve web'de aynı çalışır. */
function DateStep({ label, value, min, onChange }: { label: string; value: string; min?: string; onChange: (v: string) => void }) {
  const canBack = !min || value > min;
  return (
    <View style={{ flex: 1 }}>
      <Text style={s.label}>{label}</Text>
      <View style={[s.row, { borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.card }]}>
        <Pressable onPress={() => canBack && onChange(shift(value, -1))} hitSlop={6} style={{ paddingHorizontal: 12, paddingVertical: 10 }}
          accessibilityLabel={`${label}: bir gün geri`}>
          <Text style={{ fontSize: 18, color: canBack ? colors.primary : colors.border }}>‹</Text>
        </Pressable>
        <Text style={[s.text, { flex: 1, textAlign: 'center', fontWeight: '600' }]}>{dayLabel(value)}</Text>
        <Pressable onPress={() => onChange(shift(value, 1))} hitSlop={6} style={{ paddingHorizontal: 12, paddingVertical: 10 }}
          accessibilityLabel={`${label}: bir gün ileri`}>
          <Text style={{ fontSize: 18, color: colors.primary }}>›</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function LeavesScreen({ onBack }: { onBack: () => void }) {
  const [data, setData] = useState<MyLeaves | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [form, setForm] = useState<'leave' | 'sick' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setData(await api.leaves.mine()); } catch (e: any) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  function cancel(r: LeaveRequest) {
    confirm('İzni iptal et', `${r.type_name}, ${leaveRange(r)} iptal edilsin mi?`, 'İptal et', async () => {
      setBusy(r.id); setError(null);
      try { await api.leaves.cancel(r.id); await load(); } catch (e: any) { setError(e.message); } finally { setBusy(null); }
    });
  }

  if (!data) {
    return (
      <View style={s.screen}>
        <Header title="İzinlerim" onBack={onBack} />
        {error ? <ErrorText text={error} /> : <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />}
      </View>
    );
  }

  const b = data.balance;
  const upcoming = data.requests.filter((r) => r.status === 'pending' || (r.status === 'approved' && r.end_date >= data.today));
  const past = data.requests.filter((r) => !upcoming.includes(r));

  return (
    <View style={s.screen}>
      <Header title="İzinlerim" onBack={onBack} />
      <ScrollView
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        <Card>
          <Text style={s.sub}>Kullanılabilir yıllık izin</Text>
          <Text style={{ fontSize: 34, fontWeight: '800', color: b.available < 0 ? colors.danger : colors.text, marginTop: 2 }}>{fmtDays(b.available)}</Text>
          {b.hire_date ? (
            <>
              <View style={[s.row, { flexWrap: 'wrap', gap: 16, marginTop: 10 }]}>
                <Mini k="Hak edilen" v={fmtDays(b.earned + b.adjustments)} />
                <Mini k="Kullanılan" v={fmtDays(b.used)} />
                {b.pending > 0 && <Mini k="Onay bekleyen" v={fmtDays(b.pending)} warn />}
              </View>
              {b.next && (
                <Text style={[s.sub, { marginTop: 10 }]}>
                  {longDate(b.next.date)} tarihinde {b.next.year}. hizmet yılınızı tamamlayınca {b.next.days} gün daha hak edeceksiniz.
                </Text>
              )}
              {b.earned === 0 && b.adjustments === 0 && (
                <Text style={[s.sub, { marginTop: 6 }]}>Yıllık izin, işe girişten bir yıl sonra hak edilir (4857 s. İş Kanunu md. 53).</Text>
              )}
            </>
          ) : (
            <Text style={[s.text, { marginTop: 8, color: colors.warn }]}>İşe giriş tarihiniz girilmemiş; yıllık izin hesaplanamıyor. İK'ya başvurun.</Text>
          )}
        </Card>

        <ErrorText text={error} />

        {form === 'leave' ? (
          <NewLeaveForm data={data} onCancel={() => setForm(null)} onDone={async () => { setForm(null); await load(); }} />
        ) : form === 'sick' ? (
          <SickReportForm onCancel={() => setForm(null)} onDone={async () => { setForm(null); await load(); }} />
        ) : (
          <View style={{ marginBottom: 16, gap: 10 }}>
            <Button title="+ Yeni izin talebi" onPress={() => setForm('leave')} />
            {data.types.some((t) => t.code === 'sick') && (
              <Button title="🩺 Hastalık raporu yükle" variant="outline" onPress={() => setForm('sick')} />
            )}
          </View>
        )}

        <Text style={s.h2}>Yaklaşan ve bekleyen</Text>
        {upcoming.length === 0 && <Empty text="Bekleyen ya da yaklaşan izniniz yok" />}
        {upcoming.map((r) => (
          <LeaveCard key={r.id} r={r}>
            <AttachReport r={r} onDone={load} />
            {(r.status === 'pending' || r.start_date > data.today) && (
              <Button title={r.status === 'pending' ? 'Talebi geri çek' : 'İzni iptal et'} variant="outline" color={colors.danger}
                loading={busy === r.id} onPress={() => cancel(r)} style={{ marginTop: 10 }} />
            )}
          </LeaveCard>
        ))}

        {past.length > 0 && <Text style={[s.h2, { marginTop: 16 }]}>Geçmiş</Text>}
        {past.map((r) => <LeaveCard key={r.id} r={r}><AttachReport r={r} onDone={load} /></LeaveCard>)}
      </ScrollView>
    </View>
  );
}

export function LeaveCard({ r, who, children }: { r: LeaveRequest; who?: string; children?: React.ReactNode }) {
  const [label, tone] = LEAVE_STATUS[r.status];
  return (
    <Card style={r.status === 'cancelled' || r.status === 'rejected' ? { opacity: 0.85 } : undefined}>
      <View style={[s.row, { justifyContent: 'space-between', gap: 8 }]}>
        <Text style={[s.text, { fontWeight: '700', flex: 1 }]}>{who ? `${who} · ` : ''}{r.type_name}</Text>
        <Badge text={label} color={tone} />
      </View>
      <Text style={[s.text, { marginTop: 4 }]}>{leaveRange(r)}</Text>
      <Text style={s.sub}>{fmtDays(r.days)}</Text>
      {r.note && <Text style={[s.sub, { marginTop: 4 }]}>Not: {r.note}</Text>}
      {r.decision_note && (
        <Text style={[s.sub, { marginTop: 4, color: r.status === 'rejected' ? colors.danger : colors.sub }]}>
          {r.decided_by_name ? `${r.decided_by_name}: ` : ''}{r.decision_note}
        </Text>
      )}
      {!r.decision_note && r.decided_by_name && r.status === 'approved' && <Text style={[s.sub, { marginTop: 4 }]}>Onaylayan: {r.decided_by_name}</Text>}
      <ReportInfo r={r} />
      {children}
    </Card>
  );
}

function NewLeaveForm({ data, onCancel, onDone }: { data: MyLeaves; onCancel: () => void; onDone: () => void }) {
  const first = todayISO();
  const [typeId, setTypeId] = useState(data.types[0]?.id ?? '');
  const [from, setFrom] = useState(first);
  const [to, setTo] = useState(first);
  const [half, setHalf] = useState(false);
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState<{ days: number; available: number | null } | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const single = from === to;
  const type = data.types.find((t) => t.id === typeId);

  // "Kaç gün düşer" bilgisi: kısa bir beklemeden sonra sunucu kurallarıyla hesaplanır
  useEffect(() => {
    setPreview(null); setHint(null);
    const t = setTimeout(async () => {
      try { setPreview(await api.leaves.preview({ type_id: typeId, start_date: from, end_date: to, half_day: single && half })); }
      catch (e: any) { setHint(e.message); }
    }, 350);
    return () => clearTimeout(t);
  }, [typeId, from, to, half, single]);

  async function submit() {
    setBusy(true); setError(null);
    try {
      await api.leaves.create({ type_id: typeId, start_date: from, end_date: to, half_day: single && half, note: note.trim() || undefined });
      onDone();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }

  const over = preview && preview.available !== null && preview.days > preview.available;
  return (
    <Card style={{ borderColor: colors.primary }}>
      <Text style={[s.text, { fontWeight: '700', marginBottom: 10 }]}>Yeni izin talebi</Text>
      <Text style={s.label}>İzin türü</Text>
      <View style={[s.row, { flexWrap: 'wrap', gap: 8, marginBottom: 12 }]}>
        {data.types.map((t) => <Chip key={t.id} label={t.name} active={t.id === typeId} onPress={() => setTypeId(t.id)} />)}
      </View>
      <View style={[s.row, { gap: 10, marginBottom: 12 }]}>
        <DateStep label="Başlangıç" value={from} onChange={(v) => { setFrom(v); if (to < v) setTo(v); }} />
        <DateStep label="Bitiş" value={to} min={from} onChange={setTo} />
      </View>
      {single && (
        <View style={[s.row, { justifyContent: 'space-between', marginBottom: 12 }]}>
          <Text style={s.text}>Yarım gün</Text>
          <Switch value={half} onValueChange={setHalf} trackColor={{ true: colors.primary, false: colors.border }} />
        </View>
      )}
      <Input label="Açıklama (isteğe bağlı)" value={note} onChangeText={setNote} multiline maxLength={500}
        placeholder="Ör. Aile ziyareti" style={{ minHeight: 60, textAlignVertical: 'top' }} />
      <View style={{ minHeight: 20, marginBottom: 10 }}>
        {preview ? (
          <Text style={[s.text, { fontWeight: '600', color: over ? colors.danger : colors.text }]}>
            {fmtDays(preview.days)}{type?.uses_balance ? ' yıllık izninizden düşer' : type?.counting === 'calendar' ? ' (takvim günü)' : ' (iş günü)'}
            {preview.available !== null ? ` · kullanılabilir ${fmtDays(preview.available)}` : ''}
          </Text>
        ) : hint ? <Text style={[s.sub, { color: colors.warn }]}>{hint}</Text> : <Text style={s.sub}>Hesaplanıyor…</Text>}
        {type?.max_days ? <Text style={[s.sub, { marginTop: 2 }]}>{type.name}: en fazla {type.max_days} gün</Text> : null}
      </View>
      <ErrorText text={error} />
      <Button title="Talebi gönder" loading={busy} disabled={!preview || !!over} onPress={submit} />
      <Button title="Vazgeç" variant="outline" onPress={onCancel} style={{ marginTop: 10 }} />
      <Text style={[s.sub, { marginTop: 10, fontSize: 12 }]}>Talebiniz yöneticinize iletilir; onaylanınca bildirim alırsınız.</Text>
    </Card>
  );
}

/** Hastalık raporu: tarih aralığı + kurum + belge → onaya giden "Hastalık (rapor)" izni */
function SickReportForm({ onCancel, onDone }: { onCancel: () => void; onDone: () => void }) {
  const first = todayISO();
  const [from, setFrom] = useState(first);
  const [to, setTo] = useState(first);
  const [institution, setInstitution] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<PickedFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!file) return setError('Rapor belgesini ekleyin.');
    setBusy(true); setError(null);
    try {
      await api.leaves.uploadReport(file, { start_date: from, end_date: to, institution: institution.trim() || undefined, note: note.trim() || undefined });
      onDone();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }

  return (
    <Card style={{ borderColor: colors.primary }}>
      <Text style={[s.text, { fontWeight: '700', marginBottom: 4 }]}>Hastalık raporu yükle</Text>
      <Text style={[s.sub, { marginBottom: 12 }]}>Rapordaki istirahat tarihlerini girin; rapor yöneticinizin onayına gider.</Text>
      <View style={[s.row, { gap: 10, marginBottom: 12 }]}>
        <DateStep label="İstirahat başlangıcı" value={from} onChange={(v) => { setFrom(v); if (to < v) setTo(v); }} />
        <DateStep label="Bitiş" value={to} min={from} onChange={setTo} />
      </View>
      <Input label="Raporu veren kurum (isteğe bağlı)" value={institution} onChangeText={setInstitution} maxLength={120} placeholder="Ör. Devlet hastanesi, aile hekimi" />
      <Input label="Açıklama (isteğe bağlı)" value={note} onChangeText={setNote} multiline maxLength={500} style={{ minHeight: 50, textAlignVertical: 'top' }} />
      <ReportPicker value={file} onChange={setFile} onError={setError} />
      <ErrorText text={error} />
      <Button title="Raporu gönder" loading={busy} disabled={!file} onPress={submit} />
      <Button title="Vazgeç" variant="outline" onPress={onCancel} style={{ marginTop: 10 }} />
      <Text style={[s.sub, { marginTop: 10, fontSize: 12 }]}>Raporunuz sağlık verisidir: şifreli saklanır, yalnızca izni onaylayan yönetici ve İK açabilir; her açılış kayıt altına alınır.</Text>
    </Card>
  );
}

/** Raporu eksik hastalık iznine sonradan belge ekleme */
function AttachReport({ r, onDone }: { r: LeaveRequest; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<PickedFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canReplace = r.status === 'pending' || (r.status === 'approved' && !r.report_id);
  if (r.type_code !== 'sick' || !canReplace) return null;
  if (!open) {
    return <Button title={r.report_id ? 'Raporu değiştir' : '+ Rapor ekle'} variant="outline" onPress={() => setOpen(true)} style={{ marginTop: 10 }} />;
  }
  async function send() {
    if (!file) return;
    setBusy(true); setError(null);
    try { await api.leaves.attachReport(r.id, file); setOpen(false); setFile(null); onDone(); }
    catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }
  return (
    <View style={{ marginTop: 10 }}>
      <ReportPicker value={file} onChange={setFile} onError={setError} />
      <ErrorText text={error} />
      <View style={[s.row, { gap: 10 }]}>
        <Button title="Vazgeç" variant="outline" style={{ flex: 1 }} onPress={() => { setOpen(false); setFile(null); }} />
        <Button title="Yükle" style={{ flex: 1 }} disabled={!file} loading={busy} onPress={send} />
      </View>
    </View>
  );
}

function Mini({ k, v, warn }: { k: string; v: string | number; warn?: boolean }) {
  return (
    <View>
      <Text style={[s.text, { fontWeight: '700', color: warn ? colors.warn : colors.text }]}>{v}</Text>
      <Text style={[s.sub, { fontSize: 12 }]}>{k}</Text>
    </View>
  );
}
