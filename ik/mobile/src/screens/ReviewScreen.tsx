import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { api, AttendanceEvent, Device } from '../api';
import { colors, hhmm } from '../theme';
import { Button, Card, Empty, ErrorText, Header, s } from '../ui';

function signalText(e: AttendanceEvent) {
  const g = e.signals.gps;
  return [
    `Şirket IP: ${e.signals.ip_match ? '✓' : '✗'}`,
    `Wi-Fi: ${e.signals.bssid_match ? '✓' : '✗'}`,
    g ? `Konum: ${g.distance_m} m${g.accuracy_m ? ` (±${Math.round(g.accuracy_m)})` : ''}` : 'Konum: yok',
  ].join('  ·  ');
}

export default function ReviewScreen({ onBack }: { onBack: () => void }) {
  const [events, setEvents] = useState<AttendanceEvent[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [e, d] = await Promise.all([api.attendance.review(), api.devices.list('pending')]);
      setEvents(e);
      setDevices(d);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    try {
      await fn();
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={s.screen}>
      <Header title="Onay bekleyenler" onBack={onBack} />
      <ScrollView
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        <ErrorText text={error} />
        <Text style={s.h2}>Doğrulanamayan giriş-çıkışlar</Text>
        {events.length === 0 && <Empty text="Bekleyen kayıt yok" />}
        {events.map((e) => (
          <Card key={e.id}>
            <Text style={[s.text, { fontWeight: '700' }]}>
              {e.employee_name} — {e.type === 'in' ? 'Giriş' : 'Çıkış'} {new Date(e.ts * 1000).toLocaleDateString('tr-TR')} {hhmm(e.ts)}
            </Text>
            <Text style={{ color: colors.warn, marginTop: 4 }}>{e.reason_labels.join(', ')}</Text>
            <Text style={[s.sub, { marginTop: 4 }]}>{signalText(e)}</Text>
            {e.note && <Text style={[s.sub, { marginTop: 4 }]}>Not: {e.note}</Text>}
            <View style={[s.row, { gap: 10, marginTop: 12 }]}>
              <Button title="Reddet" variant="outline" color={colors.danger} style={{ flex: 1 }}
                loading={busy === e.id + 'r'} onPress={() => act(e.id + 'r', () => api.attendance.decide(e.id, 'reject'))} />
              <Button title="Onayla" color={colors.in} style={{ flex: 1 }}
                loading={busy === e.id + 'a'} onPress={() => act(e.id + 'a', () => api.attendance.decide(e.id, 'approve'))} />
            </View>
          </Card>
        ))}

        <Text style={[s.h2, { marginTop: 16 }]}>Yeni cihaz talepleri</Text>
        {devices.length === 0 && <Empty text="Bekleyen cihaz yok" />}
        {devices.map((d) => (
          <Card key={d.id}>
            <Text style={[s.text, { fontWeight: '700' }]}>{d.employee_name}</Text>
            <Text style={s.sub}>{[d.platform, d.model].filter(Boolean).join(' · ')} — {new Date(d.created_at * 1000).toLocaleString('tr-TR')}</Text>
            <Text style={[s.sub, { marginTop: 4 }]}>Onaylanırsa çalışanın eski cihazı devre dışı kalır.</Text>
            <View style={[s.row, { gap: 10, marginTop: 12 }]}>
              <Button title="Reddet" variant="outline" color={colors.danger} style={{ flex: 1 }}
                loading={busy === d.id + 'r'} onPress={() => act(d.id + 'r', () => api.devices.revoke(d.id))} />
              <Button title="Onayla" color={colors.in} style={{ flex: 1 }}
                loading={busy === d.id + 'a'} onPress={() => act(d.id + 'a', () => api.devices.approve(d.id))} />
            </View>
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}
