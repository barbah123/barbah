// İzin onayları: yönetici / İK ekibinin bekleyen izin taleplerini onaylar ya da gerekçeyle reddeder.
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { api, LeaveRequest } from '../api';
import { colors } from '../theme';
import { Button, Empty, ErrorText, Header, Input, s } from '../ui';
import { LeaveCard } from './LeavesScreen';

export default function LeaveApprovalsScreen({ onBack, focusId }: { onBack: () => void; focusId?: string }) {
  const [rows, setRows] = useState<LeaveRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const list = await api.leaves.list('pending');
      // Bildirimden gelinen talep en üstte
      setRows(list.sort((a, b) => (a.id === focusId ? -1 : b.id === focusId ? 1 : a.start_date.localeCompare(b.start_date))));
    } catch (e: any) { setError(e.message); }
  }, [focusId]);
  useEffect(() => { load(); }, [load]);

  async function decide(r: LeaveRequest, decision: 'approve' | 'reject') {
    setBusy(r.id + decision); setError(null);
    try {
      await api.leaves.decide(r.id, decision, decision === 'reject' ? reason.trim() : undefined);
      setRejecting(null); setReason('');
      await load();
    } catch (e: any) { setError(e.message); } finally { setBusy(null); }
  }

  const mine = rows?.filter((r) => r.can_decide) ?? [];
  const others = rows?.filter((r) => !r.can_decide) ?? [];

  return (
    <View style={s.screen}>
      <Header title="İzin onayları" onBack={onBack} />
      <ScrollView
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        <ErrorText text={error} />
        {rows && mine.length === 0 && <Empty text="Onayınızı bekleyen izin talebi yok" />}
        {mine.map((r) => (
          <LeaveCard key={r.id} r={r} who={`${r.first_name} ${r.last_name}`}>
            {rejecting === r.id ? (
              <View style={{ marginTop: 10 }}>
                <Input label="Reddetme nedeni" value={reason} onChangeText={setReason} multiline maxLength={500}
                  placeholder="Ör. O hafta proje teslimi var, bir sonraki haftayı önerebilir misin?" style={{ minHeight: 60, textAlignVertical: 'top' }} />
                <View style={[s.row, { gap: 10 }]}>
                  <Button title="Vazgeç" variant="outline" style={{ flex: 1 }} onPress={() => { setRejecting(null); setReason(''); }} />
                  <Button title="Reddet" color={colors.danger} style={{ flex: 1 }} disabled={reason.trim().length < 3}
                    loading={busy === r.id + 'reject'} onPress={() => decide(r, 'reject')} />
                </View>
              </View>
            ) : (
              <View style={[s.row, { gap: 10, marginTop: 12 }]}>
                <Button title="Reddet" variant="outline" color={colors.danger} style={{ flex: 1 }}
                  disabled={!!busy} onPress={() => { setRejecting(r.id); setReason(''); }} />
                <Button title="Onayla" color={colors.in} style={{ flex: 1 }}
                  loading={busy === r.id + 'approve'} onPress={() => decide(r, 'approve')} />
              </View>
            )}
          </LeaveCard>
        ))}
        {others.length > 0 && (
          <>
            <Text style={[s.h2, { marginTop: 16 }]}>Diğer bekleyen talepler</Text>
            <Text style={[s.sub, { marginBottom: 8 }]}>Bunları başka bir yönetici veya İK onaylayacak.</Text>
            {others.map((r) => <LeaveCard key={r.id} r={r} who={`${r.first_name} ${r.last_name}`} />)}
          </>
        )}
      </ScrollView>
    </View>
  );
}
