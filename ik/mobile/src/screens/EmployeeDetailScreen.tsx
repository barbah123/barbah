import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { VisaDocsAdmin } from './DocumentsScreens';
import { PersonalInfo } from './PersonalInfoScreen';
import { api, can, EmployeeDetail, Invite, Me, Role } from '../api';
import { colors, todayISO } from '../theme';
import { Badge, Button, Card, Chip, ErrorText, Header, Input, ROLE_LABEL, s } from '../ui';

export function InviteCard({ invite }: { invite: Invite }) {
  return (
    <Card style={{ borderColor: colors.primary }}>
      <Text style={s.h2}>Aktivasyon kodu</Text>
      <Text selectable style={{ fontSize: 28, fontWeight: '800', letterSpacing: 2, color: colors.primary, textAlign: 'center', marginVertical: 8 }}>
        {invite.code}
      </Text>
      <Text style={[s.sub, { textAlign: 'center', marginBottom: 12 }]}>
        {new Date(invite.expires_at * 1000).toLocaleDateString('tr-TR')} tarihine kadar geçerli · tek kullanımlık
      </Text>
      {invite.emailed_to ? <Text style={{ color: colors.in, textAlign: 'center', marginBottom: 12 }}>✓ {invite.emailed_to} adresine e-postayla gönderildi</Text>
        : invite.email_error ? <Text style={{ color: colors.danger, textAlign: 'center', marginBottom: 12 }}>E-posta gönderilemedi: {invite.email_error}</Text> : null}
      <Button title="WhatsApp / SMS ile gönder" onPress={() => Share.share({ message: invite.share_text })} />
    </Card>
  );
}

export default function EmployeeDetailScreen({ id, me, onBack, onHistory, initialTab = 'info' }: {
  id: string; me: Me; onBack: () => void; onHistory: (title: string) => void; initialTab?: 'info' | 'personal' | 'visa';
}) {
  const [e, setE] = useState<EmployeeDetail | null>(null);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [term, setTerm] = useState({ open: false, date: todayISO(), reason: '' });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'info' | 'personal' | 'visa'>(initialTab);

  const load = useCallback(() => api.employees.get(id).then(setE).catch((x) => setError(x.message)), [id]);
  useEffect(() => { load(); }, [load]);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try { await fn(); } catch (x: any) { setError(x.message); } finally { setBusy(null); }
  }

  if (!e) return <View style={s.screen}><Header title="Çalışan" onBack={onBack} /><ErrorText text={error} /></View>;
  const name = `${e.first_name} ${e.last_name}`;
  const active = e.status === 'active';
  const roles: Role[] = me.role === 'admin' ? ['employee', 'manager', 'hr', 'admin'] : ['employee', 'manager', 'hr'];
  const isHR = me.role === 'admin' || me.role === 'hr';
  const canEdit = can(me, 'employees');
  const tabs = ([['info', 'Bilgiler'], ['personal', 'Kişisel'], ['visa', 'Vize belgeleri']] as const).filter(([k]) => k !== 'visa' || can(me, 'visa'));
  const shown = tabs.some(([k]) => k === tab) ? tab : 'info';

  return (
    <View style={s.screen}>
      <Header title={name} onBack={onBack} />
      <View style={tabStyles.bar}>
        {tabs.map(([k, label]) => (
          <Pressable key={k} onPress={() => setTab(k)} style={[tabStyles.tab, shown === k && tabStyles.on]} accessibilityRole="tab" accessibilityState={{ selected: shown === k }}>
            <Text style={[tabStyles.text, shown === k && { color: colors.primary }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {shown === 'personal' ? <PersonalInfo employeeId={id} /> : shown === 'visa' ? <VisaDocsAdmin employeeId={id} firstName={e.first_name} hasAccount={!!e.login_email} /> : <>
        <Card>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, flex: 1 }}>{name}</Text>
            <Badge text={active ? 'Aktif' : 'Pasif'} color={active ? colors.in : colors.sub} />
          </View>
          <Info k="Unvan" v={e.title} />
          <Info k="Birim" v={e.department_name} />
          <Info k="Yönetici" v={e.manager_name} />
          <Info k="E-posta" v={e.email} />
          <Info k="Telefon" v={e.phone} />
          <Info k="İşe başlama" v={e.hire_date} />
          <Info k="Uygulama hesabı" v={e.login_email ?? 'Henüz aktive edilmedi'} />
          {!active && <Info k="Ayrılış" v={e.termination_date} />}
        </Card>

        <Button title="Giriş-çıkış geçmişi" variant="outline" onPress={() => onHistory(name)} style={{ marginBottom: 12 }} />
        <ErrorText text={error} />

        {active && canEdit && (
          <>
            {invite ? <InviteCard invite={invite} /> : (
              <>
                <Button
                  title={e.login_email ? 'Parola sıfırlama kodu üret' : 'Aktivasyon kodu üret'} loading={busy === 'inv'}
                  onPress={() => run('inv', async () => setInvite(await api.employees.invite(id, e.role ?? undefined)))}
                  style={{ marginBottom: 12 }}
                />
                {me.features?.email && !!(e.login_email || e.email) && (
                  <Button
                    title={`Kodu e-postayla gönder (${e.login_email || e.email})`} variant="outline" loading={busy === 'invmail'}
                    onPress={() => run('invmail', async () => setInvite(await api.employees.invite(id, e.role ?? undefined, true)))}
                    style={{ marginBottom: 12 }}
                  />
                )}
              </>
            )}

            {e.login_email && isHR && (
              <Card>
                <Text style={s.h2}>Yetki</Text>
                <View style={[s.row, { flexWrap: 'wrap', gap: 8 }]}>
                  {roles.map((r) => (
                    <Chip key={r} label={ROLE_LABEL[r]} active={e.role === r}
                      onPress={() => run('role', async () => { await api.employees.update(id, { role: r }); await load(); })} />
                  ))}
                </View>
              </Card>
            )}

            {id !== me.id && isHR && (term.open ? (
              <Card style={{ borderColor: colors.danger }}>
                <Text style={[s.h2, { color: colors.danger }]}>İşten çıkış</Text>
                <Input label="Ayrılış tarihi" value={term.date} onChangeText={(v) => setTerm({ ...term, date: v })} />
                <Input label="Neden" value={term.reason} onChangeText={(v) => setTerm({ ...term, reason: v })} placeholder="İstifa, emeklilik…" />
                <Button title="Çalışanı pasife al" color={colors.danger} loading={busy === 'term'}
                  onPress={() => Alert.alert('Emin misiniz?', `${name} pasife alınacak, uygulama erişimi kapanacak.`, [
                    { text: 'Vazgeç', style: 'cancel' },
                    { text: 'Pasife al', style: 'destructive', onPress: () => run('term', async () => { await api.employees.terminate(id, term.date, term.reason); await load(); }) },
                  ])} />
              </Card>
            ) : (
              <Button title="İşten çıkış" variant="outline" color={colors.danger} onPress={() => setTerm({ ...term, open: true })} />
            ))}
          </>
        )}
        </>}
      </ScrollView>
    </View>
  );
}

const tabStyles = {
  bar: { flexDirection: 'row' as const, backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border, paddingHorizontal: 12 },
  tab: { paddingVertical: 12, paddingHorizontal: 12, borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1 },
  on: { borderBottomColor: colors.accent },
  text: { fontSize: 15, fontWeight: '600' as const, color: colors.sub },
};

function Info({ k, v }: { k: string; v: string | null | undefined }) {
  return (
    <View style={[s.row, { justifyContent: 'space-between', marginTop: 8 }]}>
      <Text style={s.sub}>{k}</Text>
      <Text style={[s.text, { flexShrink: 1, textAlign: 'right' }]}>{v || '—'}</Text>
    </View>
  );
}
