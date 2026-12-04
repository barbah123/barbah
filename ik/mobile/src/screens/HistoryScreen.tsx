import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Text, View } from 'react-native';
import { api, Day } from '../api';
import { colors, dayLabel, duration, hhmm } from '../theme';
import { Badge, Card, Empty, ErrorText, Header, s } from '../ui';
import { StatusBadge } from './HomeScreen';

export default function HistoryScreen({
  onBack, employeeId, title = 'Geçmişim',
}: { onBack: () => void; employeeId?: string; title?: string }) {
  const [days, setDays] = useState<Day[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.attendance.history({ employee_id: employeeId }).then(setDays).catch((e) => setError(e.message));
  }, [employeeId]);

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
              {d.events.some((e) => e.status === 'rejected' || e.source === 'manual') &&
                d.events.map((e) => (
                  <View key={e.id} style={[s.row, { justifyContent: 'space-between', marginTop: 6 }]}>
                    <Text style={s.sub}>
                      {e.type === 'in' ? 'Giriş' : 'Çıkış'} {hhmm(e.ts)} {e.source === 'manual' ? '(manuel)' : ''}
                    </Text>
                    <StatusBadge status={e.status} />
                  </View>
                ))}
            </Card>
          )}
        />
      )}
    </View>
  );
}
