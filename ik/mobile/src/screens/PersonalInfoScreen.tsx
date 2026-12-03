// Kişisel bilgiler (özlük): doluluk oranı ve bölüm kartları — vatandaşlık, eğitim, aile, adres, banka, iletişim, acil durum.
// Çalışan kendi kaydını "Kişisel bilgilerim"den, İK ve yönetici çalışan detayındaki "Kişisel" sekmesinden açar.
// Kimlik no, engel derecesi, hesap no ve IBAN maskeli gelir; "Göster" sunucudan açar (İK için denetim kaydına yazılır).
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { api, Education, EducationInput, Me, PersonalProfile } from '../api';
import { colors } from '../theme';
import { DateField, yearsAgo } from '../DateField';
import { Button, Card, Chip, ErrorText, Header, Input, s } from '../ui';
import {
  EDU_LEVEL, EDU_STATUS, FieldDef, fmtIban, isSecret, SECTIONS, validIban, validTCKN,
} from '../personal';

const longDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const blank = (v: unknown) => v === null || v === undefined || v === '';

function confirm(title: string, body: string, ok: string, run: () => void) {
  if (Platform.OS === 'web') { if (window.confirm(`${title}\n\n${body}`)) run(); return; }
  Alert.alert(title, body, [{ text: 'Vazgeç', style: 'cancel' }, { text: ok, style: 'destructive', onPress: run }]);
}

function Small({ label, onPress, color = colors.primary, disabled }: { label: string; onPress: () => void; color?: string; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={8} accessibilityRole="button" accessibilityLabel={label} style={{ paddingVertical: 2, opacity: disabled ? 0.5 : 1 }}>
      <Text style={{ color, fontWeight: '700', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

/** Tek alanın görünümü: değer + Göster/Gizle + Kopyala. */
function FieldRow({ f, value, shown, onToggle, onCopy, copied, busy }: {
  f: FieldDef; value: unknown; shown: boolean; onToggle: () => void; onCopy: (k: string, t: string) => void; copied: boolean; busy: boolean;
}) {
  const secret = isSecret(f.k);
  const hidden = (secret || f.hide) && !shown;
  let text = blank(value) ? null : f.map ? f.map[String(value)] ?? String(value) : String(value);
  if (text && f.kind === 'date') text = longDate(text);
  if (text && f.k === 'iban' && shown) text = fmtIban(text);
  if (text && f.hide && !shown) text = '••••••••';
  return (
    <View style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
      <Text style={s.sub}>{f.l}</Text>
      <View style={[s.row, { gap: 14, marginTop: 2 }]}>
        <Text selectable={!hidden} style={[s.text, { flex: 1, color: text ? colors.text : colors.sub, letterSpacing: hidden && text ? 1 : 0 }]}>{text ?? '—'}</Text>
        {text && (secret || f.hide) && <Small label={hidden ? 'Göster' : 'Gizle'} onPress={onToggle} disabled={busy} />}
        {text && !hidden && (secret || f.hide || f.copy) && f.k !== 'disability' && (
          <Small label={copied ? 'Kopyalandı' : 'Kopyala'} onPress={() => onCopy(f.k, f.k === 'iban' ? String(value) : text!)} />
        )}
      </View>
    </View>
  );
}

/** Bölüm düzenleme formu. Hassas metin alanları boş başlar: yazılırsa değişir, boş bırakılırsa korunur. */
function SectionForm({ fields, values, onSave, onCancel }: {
  fields: FieldDef[]; values: Record<string, any>; onSave: (patch: Record<string, unknown>) => Promise<void>; onCancel: () => void;
}) {
  const init = Object.fromEntries(fields.map((f) => [f.k, isSecret(f.k) && f.k !== 'disability' ? '' : blank(values[f.k]) ? '' : String(values[f.k])]));
  const [v, setV] = useState<Record<string, string>>(init);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nationality = v.nationality ?? values.nationality;
  const foreign = !!nationality && nationality !== 'Türkiye';

  async function submit() {
    const patch: Record<string, unknown> = {};
    for (const f of fields) {
      const nv = (v[f.k] ?? '').trim();
      if (isSecret(f.k) && f.k !== 'disability') { if (nv) patch[f.k] = nv; continue; }
      if (nv !== init[f.k]) patch[f.k] = nv === '' ? null : nv;
    }
    if (patch.national_id && !foreign && !validTCKN(String(patch.national_id))) return setErr('T.C. kimlik numarası geçerli değil (11 hane, sağlama tutmuyor).');
    if (patch.iban && !validIban(String(patch.iban))) return setErr('IBAN geçerli değil. TR ile başlayan 26 karakter olmalı.');
    if (!Object.keys(patch).length) return onCancel();
    if (patch.national_id && v.nationality === undefined && values.nationality) patch.nationality = values.nationality;
    setBusy(true); setErr(null);
    try { await onSave(patch); } catch (x: any) { setErr(x.message); setBusy(false); }
  }

  return (
    <View style={{ marginTop: 4 }}>
      {fields.map((f) => {
        const set = (t: string) => setV((x) => ({ ...x, [f.k]: t }));
        if (f.kind === 'date') {
          return <DateField key={f.k} label={f.l} value={v[f.k] ?? ''} onChange={set} min="1930-01-01" max={yearsAgo(14)} initial={yearsAgo(30)} placeholder="Doğum tarihini seçin" />;
        }
        if (f.map) {
          return (
            <View key={f.k} style={{ marginBottom: 12 }}>
              <Text style={s.label}>{f.l}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {Object.entries(f.map).map(([k, t]) => <Chip key={k} label={t} active={v[f.k] === k} onPress={() => set(v[f.k] === k ? '' : k)} />)}
              </View>
            </View>
          );
        }
        const saved = isSecret(f.k) && values[f.k] ? `Kayıtlı (${String(values[f.k]).slice(-4)}). Değiştirmek için yazın` : undefined;
        return (
          <Input key={f.k} label={f.l} value={v[f.k] ?? ''} onChangeText={set} autoCapitalize={f.kind === 'email' || f.k === 'iban' ? 'none' : 'sentences'}
            autoCorrect={false}
            keyboardType={f.kind === 'number' || f.kind === 'digits' ? 'number-pad' : f.kind === 'phone' ? 'phone-pad' : f.kind === 'email' ? 'email-address' : 'default'}
            placeholder={saved ?? (f.k === 'national_id' && foreign ? 'Yabancı kimlik / pasaport no' : f.ph)} />
        );
      })}
      <ErrorText text={err} />
      <View style={[s.row, { gap: 10 }]}>
        <Button title="Vazgeç" variant="outline" onPress={onCancel} style={{ flex: 1 }} />
        <Button title="Kaydet" onPress={submit} loading={busy} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

function EducationCard({ data, employeeId, onChange }: { data: PersonalProfile; employeeId?: string; onChange: (d: PersonalProfile) => void }) {
  const [form, setForm] = useState<(Partial<Education> & { start?: string; end?: string }) | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canEdit = data.access === 'full' && !!employeeId;
  const sum = data.summary;

  async function submit() {
    if (!form?.school?.trim()) return setErr('Okul adını yazın.');
    const year = (t?: string) => (t && t.trim() ? Number(t) : null);
    const body: EducationInput = {
      level: form.level ?? 'lisans', status: form.status ?? 'mezun', school: form.school.trim(), department: form.department?.trim() || null,
      start_year: year(form.start), end_year: year(form.end),
    };
    setBusy(true); setErr(null);
    try {
      onChange(await (form.id ? api.profile.updateEducation(employeeId!, form.id, body) : api.profile.addEducation(employeeId!, body)));
      setForm(null);
    } catch (x: any) { setErr(x.message); }
    setBusy(false);
  }
  const remove = (r: Education) => confirm('Eğitim kaydını sil', `${r.school} silinsin mi?`, 'Sil', async () => {
    try { onChange(await api.profile.removeEducation(employeeId!, r.id)); } catch (x: any) { setErr(x.message); }
  });
  const Line = ({ k, v }: { k: string; v: string | null | undefined }) => (
    <View style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
      <Text style={s.sub}>{k}</Text><Text style={[s.text, { marginTop: 2, color: v ? colors.text : colors.sub }]}>{v || '—'}</Text>
    </View>
  );

  return (
    <Card>
      <View style={[s.row, { justifyContent: 'space-between', marginBottom: 4 }]}>
        <Text style={[s.h2, { marginBottom: 0 }]}>Eğitim</Text>
        {canEdit && !form && <Small label="+ Ekle" onPress={() => { setErr(null); setForm({ level: 'lisans', status: 'mezun' }); }} />}
      </View>
      <Line k="Eğitim durumu" v={sum?.status ? EDU_STATUS[sum.status] : null} />
      <Line k="En yüksek tamamlanan seviye" v={sum?.highest_level ? EDU_LEVEL[sum.highest_level] : null} />
      <Line k="Son eğitim kurumu" v={sum?.last_school} />
      <Line k="Bölüm" v={sum?.last_department} />
      {data.education.map((r) => (
        <View key={r.id} style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Text style={[s.text, { fontWeight: '700' }]}>{r.school}</Text>
          <Text style={s.sub}>{[EDU_LEVEL[r.level], r.department, EDU_STATUS[r.status], [r.start_year, r.end_year].filter(Boolean).join('–')].filter(Boolean).join(' · ')}</Text>
          {canEdit && (
            <View style={[s.row, { gap: 18, marginTop: 6 }]}>
              <Small label="Düzenle" onPress={() => { setErr(null); setForm({ ...r, start: r.start_year ? String(r.start_year) : '', end: r.end_year ? String(r.end_year) : '' }); }} />
              <Small label="Sil" color={colors.danger} onPress={() => remove(r)} />
            </View>
          )}
        </View>
      ))}
      {form && (
        <View style={{ marginTop: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Text style={s.label}>Seviye</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            {Object.entries(EDU_LEVEL).map(([k, t]) => <Chip key={k} label={t} active={form.level === k} onPress={() => setForm({ ...form, level: k })} />)}
          </View>
          <Text style={s.label}>Durum</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            {Object.entries(EDU_STATUS).map(([k, t]) => <Chip key={k} label={t} active={form.status === k} onPress={() => setForm({ ...form, status: k })} />)}
          </View>
          <Input label="Okul / kurum" value={form.school ?? ''} onChangeText={(t) => setForm({ ...form, school: t })} />
          <Input label="Bölüm" value={form.department ?? ''} onChangeText={(t) => setForm({ ...form, department: t })} />
          <View style={[s.row, { gap: 10 }]}>
            <View style={{ flex: 1 }}><Input label="Başlangıç yılı" keyboardType="number-pad" maxLength={4} value={form.start ?? ''} onChangeText={(t) => setForm({ ...form, start: t })} /></View>
            <View style={{ flex: 1 }}><Input label={form.status === 'devam' ? 'Beklenen mezuniyet' : 'Bitiş yılı'} keyboardType="number-pad" maxLength={4} value={form.end ?? ''} onChangeText={(t) => setForm({ ...form, end: t })} /></View>
          </View>
          <ErrorText text={err} />
          <View style={[s.row, { gap: 10 }]}>
            <Button title="Vazgeç" variant="outline" onPress={() => setForm(null)} style={{ flex: 1 }} />
            <Button title={form.id ? 'Kaydet' : 'Ekle'} onPress={submit} loading={busy} style={{ flex: 1 }} />
          </View>
        </View>
      )}
      {!form && <ErrorText text={err} />}
    </Card>
  );
}

function CompletionCard({ c }: { c: NonNullable<PersonalProfile['completion']> }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Text style={s.h2}>Özlük doluluk oranı</Text>
      <View style={[s.row, { gap: 10, alignItems: 'flex-end' }]}>
        <Text style={{ fontSize: 28, fontWeight: '800', color: colors.text }}>%{c.percent}</Text>
        <Text style={[s.sub, { marginBottom: 5 }]}>{c.done} / {c.total} alan</Text>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.accentTint, marginVertical: 10, overflow: 'hidden' }}
        accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: c.total, now: c.done }}>
        <View style={{ width: `${c.percent}%`, height: '100%', backgroundColor: colors.accent }} />
      </View>
      <View style={[s.row, { gap: 28 }]}>
        <View><Text style={s.sub}>Tamamlanan</Text><Text style={[s.text, { fontWeight: '800' }]}>{c.done}</Text></View>
        <View><Text style={s.sub}>Kalan</Text><Text style={[s.text, { fontWeight: '800' }]}>{c.missing.length}</Text></View>
      </View>
      {c.missing.length > 0 && (
        <View style={{ marginTop: 10 }}>
          <Small label={open ? 'Eksikleri gizle' : 'Eksik alanları göster'} onPress={() => setOpen(!open)} />
          {open && <Text style={[s.sub, { marginTop: 6, lineHeight: 20 }]}>{c.missing.map((m) => m.label).join(' · ')}</Text>}
        </View>
      )}
    </Card>
  );
}

/** employeeId verilmezse giriş yapan çalışanın kendi kaydı. */
export function PersonalInfo({ employeeId }: { employeeId?: string }) {
  const [data, setData] = useState<PersonalProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [plain, setPlain] = useState<Record<string, string | null>>({});
  const [revealing, setRevealing] = useState<string | null>(null);
  const [copied, setCopied] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try { setData(await api.profile.get(employeeId)); } catch (x: any) { setError(x.message); }
  }, [employeeId]);
  useEffect(() => { load(); }, [load]);

  if (!data) return error ? <ErrorText text={error} /> : <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;

  // Açılmış hassas değer yalnızca "Göster" açıkken kullanılır; gizlenince sunucunun maskeli değeri görünür.
  const values: Record<string, any> = { ...data.profile, ...Object.fromEntries(Object.entries(plain).filter(([k]) => shown[k])) };
  const full = data.access === 'full';
  const canEdit = (f: FieldDef) => full || data.editable.includes(f.k);
  const copy = async (k: string, t: string) => {
    try { await Clipboard.setStringAsync(t); setCopied(k); setTimeout(() => setCopied(''), 1500); } catch { /* izin yok */ }
  };
  const toggle = async (f: FieldDef) => {
    if (shown[f.k]) return setShown((x) => ({ ...x, [f.k]: false }));
    if (isSecret(f.k) && plain[f.k] === undefined) {
      setRevealing(f.k);
      try { const v = await api.profile.reveal(employeeId, f.k); setPlain((x) => ({ ...x, [f.k]: v })); } catch (x: any) { setError(x.message); setRevealing(null); return; }
      setRevealing(null);
    }
    setShown((x) => ({ ...x, [f.k]: true }));
  };
  const save = async (patch: Record<string, unknown>) => {
    if ('birth_date' in patch) {
      await api.employees.update(employeeId!, { birth_date: patch.birth_date });
      delete patch.birth_date;
    }
    const d = Object.keys(patch).length ? await api.profile.save(employeeId, patch) : await api.profile.get(employeeId);
    setPlain({}); setShown({}); setData(d); setEditing(null);
  };
  const sections = data.access === 'limited' ? SECTIONS.filter((x) => x.key === 'iletisim' || x.key === 'acil') : SECTIONS;

  return (
    <View>
      <ErrorText text={error} />
      {data.access === 'limited' && <Text style={[s.sub, { marginBottom: 10 }]}>Ekibinizdeki çalışanın yalnızca iletişim ve acil durum bilgilerini görebilirsiniz.</Text>}
      {data.completion && <CompletionCard c={data.completion} />}
      {sections.map((sec) => {
        const visible = sec.fields.filter((f) => !f.when || f.when(values) || !blank(values[f.k]));
        const editable = visible.filter((f) => canEdit(f) && (f.k !== 'birth_date' || (full && !!employeeId)));
        return (
          <View key={sec.key}>
            <Card>
              <View style={[s.row, { justifyContent: 'space-between', marginBottom: 4 }]}>
                <Text style={[s.h2, { marginBottom: 0 }]}>{sec.title}</Text>
                {editable.length > 0 && editing !== sec.key && <Small label="Düzenle" onPress={() => setEditing(sec.key)} />}
              </View>
              {editing === sec.key ? (
                <SectionForm fields={editable} values={values} onSave={save} onCancel={() => setEditing(null)} />
              ) : visible.map((f) => (
                <FieldRow key={f.k} f={f} value={values[f.k]} shown={!!shown[f.k]} busy={revealing === f.k} copied={copied === f.k}
                  onCopy={copy} onToggle={() => toggle(f)} />
              ))}
            </Card>
            {sec.key === 'vatandaslik' && <EducationCard data={data} employeeId={employeeId} onChange={setData} />}
          </View>
        );
      })}
      {data.access !== 'limited' && (
        <Text style={[s.sub, { marginTop: 4 }]}>
          Kimlik numarası, engel derecesi, hesap numarası ve IBAN şifreli saklanır. {data.access === 'self' ? 'Kimlik, cinsiyet ve eğitim bilgisini İK günceller.' : 'Görüntülenmeleri denetim kaydına yazılır.'}
        </Text>
      )}
    </View>
  );
}

export default function PersonalInfoScreen({ me, onBack }: { me: Me; onBack: () => void }) {
  return (
    <View style={s.screen}>
      <Header title="Kişisel bilgilerim" onBack={onBack} />
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {/* İK kendi kaydında da tam yetkili: doğum tarihi ve eğitimi buradan girebilir */}
        <PersonalInfo employeeId={me.role === 'admin' || me.role === 'hr' ? me.id : undefined} />
      </ScrollView>
    </View>
  );
}
