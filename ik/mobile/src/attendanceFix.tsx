// Giriş-çıkış düzeltmeleri.
// Çalışan kaydını kendisi değiştiremez; o gün için düzeltme talebi bırakır (CorrectionForm).
// Yönetici/İK (müdür: ekibi, "onay" yetkisiyle) kaydı ekler, saatini düzeltir ya da geçersiz sayar (DayEditor).
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { api, AttendanceEvent, can, Correction, Me } from './api';
import { colors, dayLabel, hhmm } from './theme';
import { Badge, Button, Card, Chip, ErrorText, Input, s } from './ui';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const normTime = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
};

/** Bu kullanıcı bu çalışanın kayıtlarını düzeltebilir mi? (sunucudaki kuralın aynısı) */
export function canFix(me: Me, employeeId: string): boolean {
  if (me.role === 'employee') return false;
  if (employeeId === me.id) return me.role === 'admin';
  if (me.role === 'manager') return can(me, 'review');
  return true;
}

export const CORR_STATUS: Record<Correction['status'], [string, string]> = {
  open: ['Talep bekliyor', colors.warn],
  done: ['Düzeltildi', colors.in],
  rejected: ['Talep reddedildi', colors.danger],
  cancelled: ['Talep geri alındı', colors.sub],
};

function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0006' }}>
        <View style={{ backgroundColor: colors.bg, borderTopLeftRadius: 18, borderTopRightRadius: 18, maxHeight: '90%' }}>
          <View style={[s.row, { justifyContent: 'space-between', padding: 16, paddingBottom: 8 }]}>
            <Text style={[s.h2, { marginBottom: 0, flex: 1 }]}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={12}><Text style={{ color: colors.primary, fontWeight: '600' }}>Kapat</Text></Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Çalışan: belirli bir gün için düzeltme talebi */
export function CorrectionForm({ date, onClose, onSent }: { date: string | null; onClose: () => void; onSent: (c: Correction) => void }) {
  const [msg, setMsg] = useState('');
  const [inT, setIn] = useState('');
  const [outT, setOut] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setMsg(''); setIn(''); setOut(''); setError(null); }, [date]);

  async function send() {
    if (!date) return;
    if (!msg.trim()) return setError('Ne olduğunu kısaca yazın');
    if ((inT && !HHMM.test(inT)) || (outT && !HHMM.test(outT))) return setError('Saatleri SS:DD biçiminde yazın (ör. 18:05)');
    setBusy(true);
    setError(null);
    try {
      const c = await api.attendance.corrections.create({ date, message: msg.trim(), proposed_in: inT || undefined, proposed_out: outT || undefined });
      onSent(c);
      Alert.alert('Talebin iletildi', 'Yöneticin kaydı düzeltince bildirim alacaksın.');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible={!!date} title={date ? `${dayLabel(date)} · düzeltme talebi` : ''} onClose={onClose}>
      <Text style={[s.sub, { marginBottom: 12 }]}>
        Giriş-çıkış kayıtlarını yalnızca yöneticin düzeltebilir. Neyin eksik ya da yanlış olduğunu yaz; doğru saatleri biliyorsan ekle.
      </Text>
      <Input label="Açıklama" value={msg} onChangeText={setMsg} multiline placeholder="Ör. Çıkışta telefonum kapalıydı, 18:05'te çıktım" style={{ minHeight: 70 }} />
      <View style={[s.row, { gap: 10 }]}>
        <View style={{ flex: 1 }}><Input label="Doğru giriş (isteğe bağlı)" value={inT} onChangeText={(v) => setIn(normTime(v))} placeholder="09:00" keyboardType="number-pad" /></View>
        <View style={{ flex: 1 }}><Input label="Doğru çıkış (isteğe bağlı)" value={outT} onChangeText={(v) => setOut(normTime(v))} placeholder="18:00" keyboardType="number-pad" /></View>
      </View>
      <ErrorText text={error} />
      <Button title="Talebi gönder" onPress={send} loading={busy} />
    </Sheet>
  );
}

type Ev = Pick<AttendanceEvent, 'id' | 'type' | 'ts' | 'status' | 'source'> & Partial<Pick<AttendanceEvent, 'auto' | 'original_ts' | 'note'>>;

/** Yönetici: bir çalışanın bir gününü düzenle */
export function DayEditor({ target, onClose, onChanged }: {
  target: { employeeId: string; name: string; date: string; correction?: Correction | null } | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [events, setEvents] = useState<Ev[] | null>(null);
  const [edit, setEdit] = useState<{ id: string | null; type: 'in' | 'out'; time: string } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    if (!target) return;
    try {
      const d = await api.attendance.history({ employee_id: target.employeeId, from: target.date, to: target.date });
      setEvents(d[0]?.events ?? []);
    } catch (e: any) {
      setError(e.message);
    }
  }
  useEffect(() => {
    setEvents(null); setEdit(null); setError(null);
    setNote(target?.correction ? `Düzeltme talebi: ${target.correction.message}`.slice(0, 200) : '');
    load();
  }, [target]);

  async function run(key: string, fn: () => Promise<unknown>) {
    if (!note.trim()) return setError('Gerekçe yazın (kayıt geçmişinde görünür)');
    setBusy(key);
    setError(null);
    try {
      await fn();
      setEdit(null);
      await load();
      onChanged();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  function save() {
    if (!edit || !target) return;
    if (!HHMM.test(edit.time)) return setError('Saati SS:DD biçiminde yazın');
    const n = note.trim();
    return run('save', () =>
      edit.id
        ? api.attendance.edit(edit.id, { time: edit.time, type: edit.type, note: n })
        : api.attendance.manual({ employee_id: target.employeeId, type: edit.type, date: target.date, time: edit.time, note: n })
    );
  }

  const c = target?.correction;
  return (
    <Sheet visible={!!target} title={target ? `${target.name} · ${dayLabel(target.date)}` : ''} onClose={onClose}>
      {c && (
        <Card style={{ borderColor: colors.warn, backgroundColor: colors.warnTint }}>
          <Text style={[s.text, { fontWeight: '700' }]}>Çalışanın talebi</Text>
          <Text style={s.text}>{c.message}</Text>
          {(c.proposed_in || c.proposed_out) && (
            <Text style={s.sub}>Önerilen: {c.proposed_in ? `giriş ${c.proposed_in}` : ''}{c.proposed_in && c.proposed_out ? ' · ' : ''}{c.proposed_out ? `çıkış ${c.proposed_out}` : ''}</Text>
          )}
        </Card>
      )}
      <Input label="Gerekçe (zorunlu)" value={note} onChangeText={setNote} placeholder="Ör. Kapı kaydına göre düzeltildi" />
      {!events ? <Text style={s.sub}>Yükleniyor…</Text> : events.length === 0 && <Text style={[s.sub, { marginBottom: 8 }]}>Bu gün kayıt yok.</Text>}
      {events?.map((e) => {
        const off = e.status === 'rejected';
        return (
          <Card key={e.id} style={{ paddingVertical: 10, opacity: off ? 0.55 : 1 }}>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={[s.text, { fontWeight: '600', textDecorationLine: off ? 'line-through' : 'none' }]}>
                {e.type === 'in' ? '→ Giriş' : '← Çıkış'}  {hhmm(e.ts)}
              </Text>
              <View style={[s.row, { gap: 6 }]}>
                {e.auto && <Badge text="Otomatik" color={colors.accentText} />}
                {e.source === 'manual' && <Badge text="Elle" color={colors.primary} />}
                {!!e.original_ts && <Badge text={`İlk: ${hhmm(e.original_ts)}`} color={colors.sub} />}
                {off && <Badge text="Geçersiz" color={colors.danger} />}
                {e.status === 'flagged' && <Badge text="Onay bekliyor" color={colors.warn} />}
              </View>
            </View>
            {!off && (
              <View style={[s.row, { gap: 16, marginTop: 6 }]}>
                <Text style={{ color: colors.primary, fontWeight: '600' }} onPress={() => setEdit({ id: e.id, type: e.type, time: hhmm(e.ts) })}>Saati düzelt</Text>
                <Text
                  style={{ color: colors.danger, fontWeight: '600' }}
                  onPress={() => Alert.alert('Kayıt geçersiz sayılsın mı?', 'Kayıt silinmez; geçmişte "geçersiz" olarak görünür.', [
                    { text: 'Vazgeç', style: 'cancel' },
                    { text: 'Geçersiz say', style: 'destructive', onPress: () => run(e.id, () => api.attendance.remove(e.id, note.trim())) },
                  ])}
                >
                  Geçersiz say
                </Text>
              </View>
            )}
          </Card>
        );
      })}
      {edit ? (
        <Card style={{ borderColor: colors.primary }}>
          <Text style={s.h2}>{edit.id ? 'Kaydı düzelt' : 'Kayıt ekle'}</Text>
          <View style={[s.row, { gap: 8, marginBottom: 10 }]}>
            <Chip label="Giriş" active={edit.type === 'in'} onPress={() => setEdit({ ...edit, type: 'in' })} />
            <Chip label="Çıkış" active={edit.type === 'out'} onPress={() => setEdit({ ...edit, type: 'out' })} />
          </View>
          <Input label="Saat" value={edit.time} onChangeText={(v) => setEdit({ ...edit, time: normTime(v) })} placeholder="18:00" keyboardType="number-pad" />
          <View style={[s.row, { gap: 10 }]}>
            <Button title="Vazgeç" variant="outline" onPress={() => setEdit(null)} style={{ flex: 1 }} />
            <Button title="Kaydet" onPress={save} loading={busy === 'save'} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : (
        <View style={[s.row, { gap: 10 }]}>
          <Button title="+ Giriş ekle" variant="outline" onPress={() => setEdit({ id: null, type: 'in', time: c?.proposed_in ?? '' })} style={{ flex: 1 }} />
          <Button title="+ Çıkış ekle" variant="outline" onPress={() => setEdit({ id: null, type: 'out', time: c?.proposed_out ?? '' })} style={{ flex: 1 }} />
        </View>
      )}
      <ErrorText text={error} />
    </Sheet>
  );
}
