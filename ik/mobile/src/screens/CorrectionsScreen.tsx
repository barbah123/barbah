// Yönetici: çalışanların giriş-çıkış düzeltme talepleri. Günü düzenle → talebi "düzeltildi" ya da gerekçeyle "reddet".
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { api, Correction } from '../api';
import { DayEditor } from '../attendanceFix';
import { colors, dayLabel } from '../theme';
import { Button, Card, Chip, Empty, ErrorText, Header, Input, s } from '../ui';

export default function CorrectionsScreen({ onBack }: { onBack: () => void }) {
  const [status, setStatus] = useState<'open' | 'done' | 'rejected'>('open');
  const [list, setList] = useState<Correction[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState<Correction | null>(null);
  const [rejecting, setRejecting] = useState<{ id: string; text: string } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setList(await api.attendance.corrections.list({ status }));
    } catch (e: any) {
      setError(e.message);
    }
  }, [status]);
  useEffect(() => { setList(null); load(); }, [load]);

  async function resolve(id: string, decision: 'done' | 'rejected', response: string) {
    setBusy(id + decision);
    setError(null);
    try {
      await api.attendance.corrections.resolve(id, decision, response);
      setRejecting(null);
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={s.screen}>
      <Header title="Düzeltme talepleri" onBack={onBack} />
      <ScrollView
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        <View style={[s.row, { gap: 8, marginBottom: 12 }]}>
          <Chip label="Bekleyen" active={status === 'open'} onPress={() => setStatus('open')} />
          <Chip label="Düzeltilen" active={status === 'done'} onPress={() => setStatus('done')} />
          <Chip label="Reddedilen" active={status === 'rejected'} onPress={() => setStatus('rejected')} />
        </View>
        <ErrorText text={error} />
        {list && list.length === 0 && <Empty text={status === 'open' ? 'Bekleyen talep yok' : 'Kayıt yok'} />}
        {list?.map((c) => (
          <Card key={c.id}>
            <Text style={[s.text, { fontWeight: '700' }]}>{c.employee_name}</Text>
            <Text style={s.sub}>{dayLabel(c.date)}{c.department_name ? ` · ${c.department_name}` : ''}</Text>
            <Text style={[s.text, { marginTop: 6 }]}>{c.message}</Text>
            {(c.proposed_in || c.proposed_out) && (
              <Text style={s.sub}>Önerilen: {[c.proposed_in && `giriş ${c.proposed_in}`, c.proposed_out && `çıkış ${c.proposed_out}`].filter(Boolean).join(' · ')}</Text>
            )}
            {c.status !== 'open' && (
              <Text style={[s.sub, { marginTop: 6, color: c.status === 'done' ? colors.in : colors.danger }]}>
                {c.status === 'done' ? 'Düzeltildi' : 'Reddedildi'}{c.resolved_by_name ? ` · ${c.resolved_by_name}` : ''}{c.response ? `: ${c.response}` : ''}
              </Text>
            )}
            {c.status === 'open' && (
              rejecting?.id === c.id ? (
                <View style={{ marginTop: 10 }}>
                  <Input label="Ret gerekçesi (çalışana iletilir)" value={rejecting.text} onChangeText={(v) => setRejecting({ id: c.id, text: v })} />
                  <View style={[s.row, { gap: 10 }]}>
                    <Button title="Vazgeç" variant="outline" onPress={() => setRejecting(null)} style={{ flex: 1 }} />
                    <Button title="Reddet" color={colors.danger} disabled={!rejecting.text.trim()} loading={busy === c.id + 'rejected'}
                      onPress={() => resolve(c.id, 'rejected', rejecting.text.trim())} style={{ flex: 1 }} />
                  </View>
                </View>
              ) : (
                <View style={{ marginTop: 10, gap: 8 }}>
                  <Button title="Günü düzenle" variant="outline" onPress={() => setEditing(c)} />
                  <View style={[s.row, { gap: 10 }]}>
                    <Button title="Reddet" variant="outline" color={colors.danger} onPress={() => setRejecting({ id: c.id, text: '' })} style={{ flex: 1 }} />
                    <Button title="Düzeltildi" loading={busy === c.id + 'done'} onPress={() => resolve(c.id, 'done', '')} style={{ flex: 1 }} />
                  </View>
                </View>
              )
            )}
          </Card>
        ))}
      </ScrollView>
      <DayEditor
        target={editing ? { employeeId: editing.employee_id, name: editing.employee_name, date: editing.date, correction: editing } : null}
        onClose={() => setEditing(null)}
        onChanged={() => {}}
      />
    </View>
  );
}
