import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Linking, Pressable, RefreshControl, Text, View } from 'react-native';
import { api, Daily, DailyRow } from '../api';
import { colors, dayLabel, duration, hhmm, todayISO } from '../theme';
import { Badge, Card, Empty, ErrorText, Header, s } from '../ui';

const STATE: Record<DailyRow['state'], [string, string]> = {
  iceride: ['İçeride', colors.in],
  cikti: ['Çıktı', colors.sub],
  gelmedi: ['Gelmedi', colors.danger],
  izinli: ['İzinli', colors.accentText],
};

function shift(date: string, n: number) {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function TeamScreen({ onBack, onOpen, canReport = true }: { onBack: () => void; onOpen: (row: DailyRow) => void; canReport?: boolean }) {
  const [date, setDate] = useState(todayISO());
  const [data, setData] = useState<Daily | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api.attendance.daily(date));
    } catch (e: any) {
      setError(e.message);
    }
  }, [date]);
  useEffect(() => { load(); }, [load]);

  const t = data?.totals;
  return (
    <View style={s.screen}>
      <Header
        title="Ekip durumu"
        onBack={onBack}
        right={canReport &&
          <Pressable hitSlop={10} onPress={async () => {
            try {
              const { url } = await api.reports.link(date.slice(0, 7));
              await Linking.openURL(url);
            } catch (e: any) {
              Alert.alert('Puantaj indirilemedi', e.message);
            }
          }}>
            <Text style={{ color: colors.primary, fontWeight: '600' }}>Puantaj</Text>
          </Pressable>
        }
      />
      <View style={[s.row, { justifyContent: 'space-between', padding: 16, paddingBottom: 0 }]}>
        <Pressable onPress={() => setDate(shift(date, -1))} hitSlop={10}><Text style={{ color: colors.primary, fontSize: 16 }}>‹ Önceki</Text></Pressable>
        <Text style={[s.text, { fontWeight: '700' }]}>{dayLabel(date)}</Text>
        <Pressable onPress={() => date < todayISO() && setDate(shift(date, 1))} hitSlop={10}>
          <Text style={{ color: date < todayISO() ? colors.primary : colors.border, fontSize: 16 }}>Sonraki ›</Text>
        </Pressable>
      </View>
      <ErrorText text={error} />
      <FlatList
        contentContainerStyle={s.content}
        data={data?.rows ?? []}
        keyExtractor={(r) => r.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListHeaderComponent={
          t ? (
            <>
            {data?.kind && data.kind !== 'workday' && (
              <Text style={[s.sub, { textAlign: 'center', marginBottom: 8 }]}>
                {data.holiday_name ?? (data.kind === 'weekend' ? 'Hafta sonu' : '')}
              </Text>
            )}
            <Card style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
              <Stat n={t.present} label="Geldi" color={colors.in} />
              <Stat n={t.inside} label="İçeride" color={colors.primary} />
              <Stat n={t.absent} label="Gelmedi" color={colors.danger} />
              <Stat n={t.late} label="Geç" color={colors.warn} />
              <Stat n={t.flagged} label="Onay" color={colors.warn} />
            </Card>
            </>
          ) : null
        }
        ListEmptyComponent={data ? <Empty text="Çalışan yok" /> : null}
        renderItem={({ item: r }) => (
          <Pressable onPress={() => onOpen(r)}>
            <Card>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={[s.text, { fontWeight: '700', flex: 1 }]}>{r.first_name} {r.last_name}</Text>
                <Badge text={r.state === 'izinli' && r.leave ? r.leave.name : STATE[r.state][0]} color={STATE[r.state][1]} />
              </View>
              <Text style={s.sub}>
                {r.department_name ?? '—'}  ·  {hhmm(r.first_in)} – {r.open ? '…' : hhmm(r.last_out)}  ·  {duration(r.worked_seconds)}
              </Text>
              {(r.flagged > 0 || r.missing_out || r.late_minutes > 0) && (
                <View style={[s.row, { gap: 6, marginTop: 6 }]}>
                  {r.late_minutes > 0 && <Badge text={`${r.late_minutes} dk geç`} color={colors.warn} />}
                  {r.missing_out && <Badge text="Çıkış eksik" color={colors.danger} />}
                  {r.flagged > 0 && <Badge text={`${r.flagged} onay bekliyor`} color={colors.warn} />}
                </View>
              )}
            </Card>
          </Pressable>
        )}
      />
    </View>
  );
}

function Stat({ n, label, color }: { n: number; label: string; color: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ fontSize: 22, fontWeight: '800', color }}>{n}</Text>
      <Text style={s.sub}>{label}</Text>
    </View>
  );
}
