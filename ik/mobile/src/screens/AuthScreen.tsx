import { useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { api } from '../api';
import { APP_NAME, DEMO, LEGAL } from '../config';
import { APP_VERSION, colors } from '../theme';
import { Button, Card, ErrorText, Input, s } from '../ui';

type Mode = 'login' | 'invite' | 'setup';

export default function AuthScreen({ onAuthed }: { onAuthed: () => void }) {
  const [mode, setMode] = useState<Mode>('login');
  const [f, setF] = useState({
    company_name: '', first_name: '', last_name: '', email: DEMO ? 'barbah@arita.com.tr' : '', password: DEMO ? 'demo1234' : '', code: '',
  });
  const [terms, setTerms] = useState(false);
  const [invite, setInvite] = useState<Awaited<ReturnType<typeof api.auth.inviteInfo>> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  function switchTo(m: Mode) {
    setError(null);
    setInvite(null);
    setMode(m);
  }

  async function run(fn: () => Promise<void>) {
    setError(null);
    setLoading(true);
    try {
      await fn();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  const submit = () =>
    run(async () => {
      if (mode === 'login') {
        await api.auth.login(f.email.trim(), f.password);
        onAuthed();
      } else if (mode === 'setup') {
        await api.auth.setup({ ...f, email: f.email.trim(), accept_terms: terms });
        onAuthed();
      } else if (!invite) {
        const info = await api.auth.inviteInfo(f.code.trim());
        setInvite(info);
        if (info.email) setF((x) => ({ ...x, email: info.email! }));
      } else {
        await api.auth.acceptInvite({ code: f.code.trim(), password: f.password, email: f.email.trim() || undefined });
        onAuthed();
      }
    });

  const title = { login: 'Hesabınıza giriş yapın', invite: 'Aktivasyon kodu', setup: 'Şirketinizi oluşturun' }[mode];
  const button =
    mode === 'login' ? 'Giriş yap' : mode === 'setup' ? '30 gün ücretsiz başla' : invite ? (invite.is_reset ? 'Parolayı belirle' : 'Hesabımı aç') : 'Devam';

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Image source={require('../../assets/rita-mark.png')} style={{ width: 88, height: 88, alignSelf: 'center', marginBottom: 12 }} resizeMode="contain" />
      <Text style={{ fontSize: 30, fontWeight: '800', color: colors.primary, textAlign: 'center' }}>{APP_NAME}</Text>
      <Text style={[s.sub, { textAlign: 'center', marginBottom: 24, marginTop: 4 }]}>{title}</Text>

      {mode === 'setup' && (
        <>
          <Input placeholder="Şirket adı" value={f.company_name} onChangeText={set('company_name')} />
          <Input placeholder="Adınız" value={f.first_name} onChangeText={set('first_name')} textContentType="givenName" />
          <Input placeholder="Soyadınız" value={f.last_name} onChangeText={set('last_name')} textContentType="familyName" />
        </>
      )}

      {mode === 'invite' && (
        <>
          <Text style={[s.sub, { marginBottom: 12 }]}>
            İK yöneticinizin size gönderdiği kodu girin. Parolanızı unuttuysanız da yöneticinizden yeni kod isteyebilirsiniz.
          </Text>
          <Input
            placeholder="ABCD-EFGH-JK" autoCapitalize="characters" autoCorrect={false}
            value={f.code} onChangeText={(v) => { set('code')(v); setInvite(null); }}
          />
          {invite && (
            <Card>
              <Text style={[s.text, { fontWeight: '700' }]}>{invite.first_name} {invite.last_name}</Text>
              <Text style={s.sub}>{invite.company}</Text>
            </Card>
          )}
        </>
      )}

      {(mode !== 'invite' || (invite && !invite.is_reset)) && (
        <Input
          placeholder="E-posta" autoCapitalize="none" keyboardType="email-address" autoComplete="email"
          textContentType="username" value={f.email} onChangeText={set('email')} editable={!(mode === 'invite' && invite?.email)}
        />
      )}
      {(mode !== 'invite' || invite) && (
        <Input
          placeholder={mode === 'login' ? 'Parola' : 'Yeni parola (en az 8 karakter)'} secureTextEntry
          textContentType={mode === 'login' ? 'password' : 'newPassword'} value={f.password} onChangeText={set('password')}
        />
      )}

      {mode === 'setup' && (
        <Pressable onPress={() => setTerms(!terms)} style={[s.row, { marginBottom: 14, gap: 10 }]}>
          <View style={{
            width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.primary,
            backgroundColor: terms ? colors.primary : 'transparent', alignItems: 'center', justifyContent: 'center',
          }}>
            {terms && <Text style={{ color: '#fff', fontWeight: '800' }}>✓</Text>}
          </View>
          <Text style={[s.sub, { flex: 1 }]}>
            <Text style={{ color: colors.primary }} onPress={() => Linking.openURL(LEGAL.terms)}>Kullanım koşullarını</Text> ve{' '}
            <Text style={{ color: colors.primary }} onPress={() => Linking.openURL(LEGAL.privacy)}>gizlilik politikasını</Text> okudum, kabul ediyorum.
          </Text>
        </Pressable>
      )}

      {DEMO && mode === 'login' && (
        <Card style={{ backgroundColor: colors.accentTint, borderColor: colors.accent }}>
          <Text style={[s.text, { fontWeight: '700', color: colors.primary }]}>Önizleme (demo)</Text>
          <Text style={s.sub}>
            Örnek verilerle çalışır, parola fark etmez. Yönetici: barbah@arita.com.tr · Müdür: ayse@arita.com.tr ·
            Çalışan: can@arita.com.tr
          </Text>
        </Card>
      )}
      <ErrorText text={error} />
      <Button title={button} onPress={submit} loading={loading} disabled={mode === 'setup' && !terms} />

      <View style={{ marginTop: 22, gap: 14 }}>
        {mode !== 'login' && <Link text="Hesabım var, giriş yap" onPress={() => switchTo('login')} />}
        {mode !== 'invite' && <Link text="Aktivasyon kodum var" onPress={() => switchTo('invite')} />}
        {mode !== 'setup' && <Link text="Şirketim için yeni hesap oluştur" onPress={() => switchTo('setup')} />}
      </View>
      <Text style={[s.sub, { textAlign: 'center', marginTop: 28, fontSize: 12 }]}>{APP_VERSION}</Text>
    </ScrollView>
  );
}

function Link({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8}>
      <Text style={{ color: colors.primary, textAlign: 'center', fontWeight: '600' }}>{text}</Text>
    </Pressable>
  );
}
