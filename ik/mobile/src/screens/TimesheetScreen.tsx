// Aylık puantajım: çalışan ayın giriş-çıkışlarını inceler; ay sonunda doğruysa onaylar (elektronik onay), yanlışsa itiraz eder.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { api, MonthSheet, SignoffStatus } from '../api';
import { colors, dayLabel, duration, hhmm } from '../theme';
import { Badge, Button, Card, ErrorText, Header, Input, s } from '../ui';

export const SIGNOFF_LABEL: Record<SignoffStatus, [string, string]> = {
  not_due: ['Ay sürüyor', colors.sub],
  pending: ['Onayın bekleniyor', colors.warn],
  approved: ['Onaylandı', colors.in],
  disputed: ['İtiraz edildi', colors.danger],
  changed: ['Yeniden onay gerekli', colors.warn],
  answered: ['İtirazın yanıtlandı', colors.warn],
};

const shiftMonth = (m: string, n: number) => {
  const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const stamp = (ts: number) => new Date(ts * 1000).toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Onay penceresi: web'de Alert yalnızca tek düğme gösterdiği için confirm kullanılır. */
function confirm(title: string, body: string, ok: string, run: () => void) {
  if (Platform.OS === 'web') { if (window.confirm(`${title}\n\n${body}`)) run(); return; }
  Alert.alert(title, body, [{ text: 'Vazgeç', style: 'cancel' }, { text: ok, onPress: run }]);
}

export default function TimesheetScreen({ onBack, initialMonth }: { onBack: () => void; initialMonth?: string }) {
  const [month, setMonth] = useState<string | undefined>(initialMonth);
  const [sheet, setSheet] = useState<MonthSheet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dispute, setDispute] = useState<string | null>(null);
  const [onlyIssues, setOnlyIssues] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const sh = await api.timesheet.mine(month);
      setSheet(sh);
      if (!month) {
        // İlk açılışta: geçen ay hâlâ onay bekliyorsa onu göster
        const prev = await api.timesheet.mine(shiftMonth(sh.month, -1));
        if (['pending', 'changed', 'answered'].includes(prev.status)) setSheet(prev);
      }
    } catch (e: any) { setError(e.message); }
  }, [month]);
  useEffect(() => { load(); }, [load]);

  const go = (n: number) => { if (!sheet) return; setSheet(null); setDispute(null); setMonth(shiftMonth(sheet.month, n)); };

  async function sign(decision: 'approve' | 'dispute') {
    if (!sheet) return;
    Keyboard.dismiss();
    setBusy(true); setError(null);
    try {
      setSheet(await api.timesheet.sign({ month: sheet.month, decision, hash: sheet.hash, note: decision === 'dispute' ? dispute ?? '' : undefined }));
      setDispute(null);
    } catch (e: any) {
      // Hata, klavye ya da kaydırma yüzünden görünmeyebilir: açıkça göster; yazılan itiraz metni korunur
      setError(e.message);
      if (Platform.OS === 'web') globalThis.alert?.(e.message); else Alert.alert(decision === 'dispute' ? 'İtiraz gönderilemedi' : 'Onaylanamadı', e.message);
      await load();
    } finally { setBusy(false); }
  }

  if (!sheet) {
    return (
      <View style={s.screen}>
        <Header title="Aylık puantajım" onBack={onBack} />
        {error ? <ErrorText text={error} /> : <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />}
      </View>
    );
  }

  const t = sheet.totals;
  const [label, tone] = SIGNOFF_LABEL[sheet.status];
  const canSign = sheet.due && sheet.status !== 'approved' && sheet.status !== 'disputed';
  const isIssue = (d: MonthSheet['days'][number]) => d.missing_out || d.flagged > 0 || d.late_minutes > 0 ||
    (!d.first_in && !d.future && !d.leave && (d.kind === 'workday' || d.kind === 'half_day'));
  const days = sheet.days.filter((d) => !d.future).filter((d) => !onlyIssues || isIssue(d)).reverse();
  const isCurrent = sheet.month >= sheet.today.slice(0, 7);

  return (
    <View style={s.screen}>
      <Header title="Aylık puantajım" onBack={onBack} />
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets>
        <View style={[s.row, { justifyContent: 'space-between', marginBottom: 12 }]}>
          <Pressable onPress={() => go(-1)} hitSlop={10}><Text style={{ color: colors.primary, fontSize: 16 }}>‹ Önceki</Text></Pressable>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{sheet.month_name}</Text>
          <Pressable onPress={() => go(1)} disabled={isCurrent} hitSlop={10}>
            <Text style={{ color: isCurrent ? colors.border : colors.primary, fontSize: 16 }}>Sonraki ›</Text>
          </Pressable>
        </View>

        <Card>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={s.sub}>Toplam çalışma</Text>
            <Badge text={label} color={tone} />
          </View>
          <Text style={{ fontSize: 28, fontWeight: '800', color: colors.text, marginTop: 4 }}>{duration(t.worked_seconds)}</Text>
          <View style={[s.row, { flexWrap: 'wrap', gap: 14, marginTop: 10 }]}>
            <Mini k="Gelinen gün" v={`${t.days_present}/${t.workdays}`} />
            <Mini k="Gelinmeyen" v={t.days_absent} warn={t.days_absent > 0} />
            <Mini k="Geç kalma" v={t.late_days ? `${t.late_days} gün · ${t.late_minutes} dk` : '0'} warn={t.late_days > 0} />
            <Mini k="Çıkış eksik" v={t.missing_out} warn={t.missing_out > 0} />
            {!!t.days_leave && <Mini k="İzinli" v={`${t.days_leave} gün`} />}
            {t.flagged > 0 && <Mini k="Onay bekleyen" v={t.flagged} warn />}
          </View>
        </Card>

        <SignCard sheet={sheet} canSign={canSign} busy={busy} dispute={dispute} setDispute={setDispute} sign={sign} />
        <ErrorText text={error} />

        <View style={[s.row, { justifyContent: 'space-between', marginTop: 8, marginBottom: 8 }]}>
          <Text style={s.h2}>Günler</Text>
          <Pressable onPress={() => setOnlyIssues(!onlyIssues)} hitSlop={8}>
            <Text style={{ color: colors.primary, fontWeight: '600' }}>{onlyIssues ? 'Tüm günler' : 'Yalnızca dikkat gerekenler'}</Text>
          </Pressable>
        </View>
        {days.length === 0 && <Text style={s.sub}>{onlyIssues ? 'Dikkat gerektiren gün yok.' : 'Henüz gün yok.'}</Text>}
        {days.map((d) => {
          const off = d.kind === 'weekend' || d.kind === 'holiday';
          return (
            <View key={d.date} style={[ts.day, off && { opacity: 0.55 }]}>
              <View style={{ flex: 1 }}>
                <Text style={[s.text, { fontWeight: '700' }]}>{dayLabel(d.date)}</Text>
                <Text style={s.sub}>
                  {d.first_in ? `${hhmm(d.first_in)} – ${d.last_out ? hhmm(d.last_out) : '?'}`
                    : d.leave ? `${d.leave.name}${d.leave.half ? ' (yarım gün)' : ''}`
                    : off ? (d.holiday_name ?? 'Hafta sonu') : d.flagged ? 'Kayıt onay bekliyor' : 'Giriş yok'}
                </Text>
                <View style={[s.row, { gap: 6, flexWrap: 'wrap', marginTop: 4 }]}>
                  {d.leave && <Badge text="İzinli" color={colors.in} />}
                  {d.late_minutes > 0 && <Badge text={`${d.late_minutes} dk geç`} color={colors.warn} />}
                  {d.missing_out && <Badge text="Çıkış eksik" color={colors.danger} />}
                  {d.flagged > 0 && <Badge text="Onay bekliyor" color={colors.warn} />}
                  {d.events.some((e) => e.source === 'manual') && <Badge text="İK düzeltmesi" color={colors.primary} />}
                </View>
              </View>
              <Text style={[s.text, { fontWeight: '700' }]}>{d.worked_seconds ? duration(d.worked_seconds) : '—'}</Text>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

function SignCard({ sheet, canSign, busy, dispute, setDispute, sign }: {
  sheet: MonthSheet; canSign: boolean; busy: boolean; dispute: string | null;
  setDispute: (v: string | null) => void; sign: (d: 'approve' | 'dispute') => void;
}) {
  const so = sheet.signoff;
  if (!sheet.due) {
    return (
      <Card style={{ backgroundColor: colors.accentTint, borderColor: colors.accentTint }}>
        <Text style={s.text}>Ay bitince ({dayLabel(sheet.to)}) bu ayın kayıtlarını inceleyip onaylaman istenecek. O zamana kadar bir yanlışlık görürsen yöneticine haber ver.</Text>
      </Card>
    );
  }
  if (sheet.status === 'approved' && so) {
    return (
      <Card style={{ borderColor: colors.in }}>
        <Text style={[s.text, { fontWeight: '700', color: colors.in }]}>✓ {stamp(so.created_at)} tarihinde onayladın</Text>
        <Text style={[s.sub, { marginTop: 4 }]}>Elektronik onay kaydı · belge izi {so.hash.slice(0, 12)}…</Text>
        <Text style={[s.sub, { marginTop: 4 }]}>Kayıtlarda sonradan bir değişiklik olursa yeniden onayın istenir.</Text>
      </Card>
    );
  }
  if (sheet.status === 'disputed' && so) {
    return (
      <Card style={{ borderColor: colors.danger }}>
        <Text style={[s.text, { fontWeight: '700', color: colors.danger }]}>İtirazın İK'ya iletildi</Text>
        <Text style={[s.sub, { marginTop: 4 }]}>“{so.note}”</Text>
        <Text style={[s.sub, { marginTop: 4 }]}>Düzeltme yapılınca bildirim alacak ve yeniden onaylayacaksın.</Text>
      </Card>
    );
  }
  return (
    <Card style={{ borderColor: colors.warn }}>
      {sheet.status === 'changed' && <Text style={[s.text, { color: colors.warn, fontWeight: '700', marginBottom: 6 }]}>Onayından sonra kayıtların değişti; lütfen yeniden incele.</Text>}
      {sheet.status === 'answered' && so && (
        <View style={{ marginBottom: 8 }}>
          <Text style={[s.text, { fontWeight: '700' }]}>İK yanıtı{so.resolved_by_name ? ` (${so.resolved_by_name})` : ''}</Text>
          <Text style={s.sub}>{so.resolution_note ?? 'Kayıtların düzeltildi.'}</Text>
        </View>
      )}
      <Text style={[s.text, { fontWeight: '700' }]}>{sheet.month_name} kayıtlarını onayla</Text>
      <Text style={[s.sub, { marginTop: 4, marginBottom: 12 }]}>
        Aşağıdaki günleri kontrol et. “Onaylıyorum” dediğinde bu kayıtların doğru olduğunu elektronik olarak kabul etmiş olursun;
        tarih, saat ve cihaz bilgisiyle saklanır.
      </Text>
      {dispute === null ? (
        <>
          <Button title="Kayıtlar doğru, onaylıyorum" loading={busy} disabled={!canSign}
            onPress={() => confirm(`${sheet.month_name} puantajı`,
              `${sheet.month_name} ayındaki giriş-çıkış kayıtlarımı inceledim ve doğru olduğunu onaylıyorum.`,
              'Onaylıyorum', () => sign('approve'))} />
          <Button title="Yanlış kayıt var, itiraz et" variant="outline" color={colors.danger} disabled={!canSign || busy}
            onPress={() => setDispute('')} style={{ marginTop: 10 }} />
        </>
      ) : (
        <>
          <Input label="Ne yanlış?" value={dispute} onChangeText={setDispute} multiline
            placeholder="Ör. 12 Kasım'da 09:00'da geldim ama kayıt görünmüyor" style={{ minHeight: 80, textAlignVertical: 'top' }} />
          <Button title="İtirazı gönder" color={colors.danger} loading={busy} disabled={dispute.trim().length < 5} onPress={() => sign('dispute')} />
          <Button title="Vazgeç" variant="outline" onPress={() => setDispute(null)} style={{ marginTop: 10 }} />
        </>
      )}
    </Card>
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

const ts = {
  day: {
    flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, backgroundColor: colors.card,
    borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, marginBottom: 8,
  },
};
