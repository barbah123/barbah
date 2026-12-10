import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Text, View } from 'react-native';
import { api, Correction, Day, Me } from '../api';
import { canFix, CorrectionForm, CORR_STATUS, DayEditor } from '../attendanceFix';
import { colors, dayLabel, duration, hhmm, todayISO } from '../theme';
import { Badge, Card, Empty, ErrorText, Header, s } from '../ui';
import { StatusBadge } from './HomeScreen';

export default function HistoryScreen({
  me, onBack, employeeId, title = 'Geçmişim', askDate,
}: { me: Me; onBack: () => void; employeeId?: string; title?: string; askDate?: string }) {
  const [days, setDays] = useState<Day[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const own = !employeeId || employeeId === me.id;
  const fixable = !!employeeId && canFix(me, employeeId);
  // Gün → son düzeltme talebi (kendi geçmişimde: benim taleplerim; yönetici görünümünde: çalışanın talepleri)
  const [reqs, setReqs] = useState<Record<string, Correction>>({});
  const [asking, setAsking] = useState<string | null>(askDate ?? null);
  const [editing, setEditing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [d, c] = await Promise.all([
        api.attendance.history({ employee_id: employeeId }),
        own ? api.attendance.corrections.mine() : fixable ? api.attendance.corrections.list({ employee_id: employeeId!, status: 'open' }) : Promise.resolve([]),
      ]);
      setDays(d);
      const m: Record<string, Correction> = {};
      for (const r of [...c].reverse()) if (r.status !== 'cancelled') m[r.date] = r; // en yenisi kalır
      setReqs(m);
    } catch (e: any) {
      setError(e.message);
    }
  }, [employeeId, own, fixable]);
  useEffect(() => { load(); }, [load]);
  const today = todayISO();

  const total = days?.reduce((a, d) => a + d.worked_seconds, 0) ?? 0;
  const worked = days?.filter((d) => d.first_in).length ?? 0;

  return (
    <View style={s.screen}>
      <Header title={title} onBack={onBack} />
      <ErrorText text={error} />
      {!days && !error ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />
      ) : (
        <FlatList
          contentContainerStyle={s.content}
          data={days ?? []}
          keyExtractor={(d) => d.date}
          ListHeaderComponent={
            <Card>
              <Text style={s.sub}>Son 30 gün</Text>
              <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>{duration(total)}</Text>
              <Text style={s.sub}>{worked} gün giriş kaydı</Text>
            </Card>
          }
          ListEmptyComponent={<Empty text="Kayıt yok" />}
          renderItem={({ item: d }) => (
            <Card style={{ opacity: d.first_in || d.events.length || d.kind === 'workday' ? 1 : 0.55 }}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={[s.text, { fontWeight: '700' }]}>{dayLabel(d.date)}</Text>
                <Text style={[s.text, { fontWeight: '700' }]}>{d.worked_seconds ? duration(d.worked_seconds) : '—'}</Text>
              </View>
              <Text style={s.sub}>
                {d.first_in
                  ? `${hhmm(d.first_in)} – ${d.open ? 'devam ediyor' : hhmm(d.last_out)}`
                  : d.kind === 'weekend' ? 'Hafta sonu' : d.kind === 'holiday' ? 'Resmi tatil' : 'Giriş yok'}
              </Text>
              <View style={[s.row, { gap: 6, marginTop: 6, flexWrap: 'wrap' }]}>
                {d.holiday_name && <Badge text={d.holiday_name} color={colors.primary} />}
                {d.late_minutes > 0 && <Badge text={`${d.late_minutes} dk geç`} color={colors.warn} />}
                {d.missing_out && <Badge text="Çıkış eksik" color={colors.danger} />}
                {d.flagged > 0 && <Badge text={`${d.flagged} onay bekliyor`} color={colors.warn} />}
              </View>
              {d.events.some((e) => e.status === 'rejected' || e.source === 'manual' || e.auto || e.original_ts) &&
                d.events.map((e) => (
                  <View key={e.id} style={[s.row, { justifyContent: 'space-between', marginTop: 6 }]}>
                    <Text style={s.sub}>
                      {e.type === 'in' ? 'Giriş' : 'Çıkış'} {hhmm(e.ts)}
                      {e.auto ? ' · otomatik' : ''}{e.source === 'manual' ? ' · yönetici ekledi' : ''}{e.original_ts ? ` · düzeltildi (ilk ${hhmm(e.original_ts)})` : ''}
                    </Text>
                    <StatusBadge status={e.status} />
                  </View>
                ))}
              {reqs[d.date] && (
                <Text style={[s.sub, { marginTop: 6, color: CORR_STATUS[reqs[d.date].status][1] }]}>
                  {CORR_STATUS[reqs[d.date].status][0]}: {reqs[d.date].message}
                  {reqs[d.date].response ? `\nYanıt: ${reqs[d.date].response}` : ''}
                </Text>
              )}
              {own && d.date <= today && reqs[d.date]?.status !== 'open' && (d.first_in || d.events.length || d.kind === 'workday' || d.kind === 'half_day') && (
                <Text style={{ color: colors.primary, fontWeight: '600', marginTop: 8 }} onPress={() => setAsking(d.date)}>
                  {d.missing_out ? 'Çıkış eksik — düzeltme iste ›' : 'Düzeltme iste ›'}
                </Text>
              )}
              {fixable && d.date <= today && (
                <Text style={{ color: colors.primary, fontWeight: '600', marginTop: 8 }} onPress={() => setEditing(d.date)}>
                  Kayıtları düzenle ›
                </Text>
              )}
            </Card>
          )}
        />
      )}
      <CorrectionForm date={asking} onClose={() => setAsking(null)} onSent={() => { setAsking(null); load(); }} />
      <DayEditor
        target={editing && employeeId ? { employeeId, name: title, date: editing, correction: reqs[editing]?.status === 'open' ? reqs[editing] : null } : null}
        onClose={() => setEditing(null)}
        onChanged={load}
      />
    </View>
  );
}
