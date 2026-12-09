import { useState } from 'react';
import { Alert, Linking, ScrollView, Text, View } from 'react-native';
import { api, Me } from '../api';
import { LEGAL } from '../config';
import { registerForPush } from '../push';
import { APP_VERSION, colors } from '../theme';
import { Button, Card, ErrorText, Header, Input, s } from '../ui';

const ROLE: Record<string, string> = { admin: 'Yönetici', hr: 'İK', manager: 'Müdür', employee: 'Çalışan' };

export default function AccountScreen({ me, onBack, onLogout, onDeleted }: {
  me: Me; onBack: () => void; onLogout: () => void; onDeleted: () => void;
}) {
  const [pw, setPw] = useState({ current: '', next: '' });
  const [del, setDel] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={s.screen}>
      <Header title="Hesabım" onBack={onBack} />
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Card>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{me.first_name} {me.last_name}</Text>
          <Text style={s.sub}>{me.login_email}</Text>
          <Text style={s.sub}>{me.company_name} · {ROLE[me.role]}</Text>
        </Card>
        <ErrorText text={error} />

        <Card>
          <Text style={s.h2}>Bildirimler</Text>
          <Text style={[s.sub, { marginBottom: 10 }]}>
            Sabah giriş yapmadıysan bir kez, mesai bitiminde içeride görünüyorsan çıkış hatırlatması gelir.
          </Text>
          <Button
            title="Bildirimleri aç / yenile" variant="outline" loading={busy === 'push'}
            onPress={() => run('push', async () => {
              const r = await registerForPush();
              if (r === 'denied') {
                Alert.alert('Bildirim izni kapalı', 'Telefon ayarlarından bu uygulamaya bildirim izni verin.', [
                  { text: 'Vazgeç', style: 'cancel' },
                  { text: 'Ayarları aç', onPress: () => Linking.openSettings() },
                ]);
              } else if (r === 'granted') Alert.alert('Bildirimler açık');
              else if (r === 'unsupported') Alert.alert('Bu cihazda bildirim desteklenmiyor (simülatör).');
            })}
          />
        </Card>

        <Card>
          <Text style={s.h2}>Parola değiştir</Text>
          <Input placeholder="Mevcut parola" secureTextEntry value={pw.current} onChangeText={(v) => setPw({ ...pw, current: v })} />
          <Input placeholder="Yeni parola (en az 8 karakter)" secureTextEntry value={pw.next} onChangeText={(v) => setPw({ ...pw, next: v })} />
          <Button
            title="Parolayı güncelle" loading={busy === 'pw'}
            onPress={() => run('pw', async () => {
              await api.account.changePassword(pw.current, pw.next);
              setPw({ current: '', next: '' });
              Alert.alert('Parolanız güncellendi');
            })}
          />
        </Card>

        <Card>
          <Text style={s.h2}>Yasal</Text>
          <Text style={[s.text, { color: colors.primary, paddingVertical: 6 }]} onPress={() => Linking.openURL(LEGAL.privacy)}>Gizlilik politikası</Text>
          <Text style={[s.text, { color: colors.primary, paddingVertical: 6 }]} onPress={() => Linking.openURL(LEGAL.terms)}>Kullanım koşulları</Text>
          <Text style={[s.text, { color: colors.primary, paddingVertical: 6 }]} onPress={() => Linking.openURL(LEGAL.support)}>Destek</Text>
        </Card>

        <Button title="Oturumu kapat" variant="outline" onPress={onLogout} style={{ marginBottom: 24 }} />

        <Card style={{ borderColor: colors.danger }}>
          <Text style={[s.h2, { color: colors.danger }]}>Hesabımı sil</Text>
          <Text style={[s.sub, { marginBottom: 10 }]}>
            Uygulama hesabın, cihaz ve bildirim kayıtların hemen silinir. Çalışma kayıtların işverenin yasal saklama
            yükümlülüğü nedeniyle şirkette kalır; silme talebin İK’ya iletilir.
          </Text>
          <Input placeholder="Onay için parolanız" secureTextEntry value={del} onChangeText={setDel} />
          <Button
            title="Hesabımı kalıcı olarak sil" color={colors.danger} loading={busy === 'del'} disabled={!del}
            onPress={() => Alert.alert('Emin misiniz?', 'Bu işlem geri alınamaz.', [
              { text: 'Vazgeç', style: 'cancel' },
              { text: 'Sil', style: 'destructive', onPress: () => run('del', async () => { await api.account.delete(del); onDeleted(); }) },
            ])}
          />
        </Card>
        <Text style={[s.sub, { textAlign: 'center', fontSize: 12 }]}>{APP_VERSION}</Text>
      </ScrollView>
    </View>
  );
}
