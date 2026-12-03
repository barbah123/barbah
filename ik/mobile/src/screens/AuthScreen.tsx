import { useState } from 'react';
import { ScrollView, Pressable, Text } from 'react-native';
import { api } from '../api';
import { APP_VERSION, colors } from '../theme';
import { Button, ErrorText, Input, s } from '../ui';

export default function AuthScreen({ onAuthed }: { onAuthed: () => void }) {
  const [mode, setMode] = useState<'login' | 'setup'>('login');
  const [f, setF] = useState({ company_name: '', first_name: '', last_name: '', email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  async function submit() {
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') await api.auth.login(f.email.trim(), f.password);
      else await api.auth.setup({ ...f, email: f.email.trim() });
      onAuthed();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Text style={{ fontSize: 30, fontWeight: '800', color: colors.text, textAlign: 'center' }}>İK</Text>
      <Text style={[s.sub, { textAlign: 'center', marginBottom: 24, marginTop: 4 }]}>
        {mode === 'login' ? 'Hesabınıza giriş yapın' : 'Şirketinizi oluşturun'}
      </Text>
      {mode === 'setup' && (
        <>
          <Input placeholder="Şirket adı" value={f.company_name} onChangeText={set('company_name')} />
          <Input placeholder="Adınız" value={f.first_name} onChangeText={set('first_name')} />
          <Input placeholder="Soyadınız" value={f.last_name} onChangeText={set('last_name')} />
        </>
      )}
      <Input
        placeholder="E-posta" autoCapitalize="none" keyboardType="email-address" autoComplete="email"
        value={f.email} onChangeText={set('email')}
      />
      <Input placeholder="Parola" secureTextEntry value={f.password} onChangeText={set('password')} />
      <ErrorText text={error} />
      <Button title={mode === 'login' ? 'Giriş yap' : 'Şirketi oluştur'} onPress={submit} loading={loading} />
      <Pressable onPress={() => { setError(null); setMode(mode === 'login' ? 'setup' : 'login'); }}>
        <Text style={{ color: colors.primary, textAlign: 'center', marginTop: 18, fontWeight: '600' }}>
          {mode === 'login' ? 'Yeni şirket kaydı' : 'Zaten hesabım var'}
        </Text>
      </Pressable>
      <Text style={[s.sub, { textAlign: 'center', marginTop: 28, fontSize: 12 }]}>{APP_VERSION}</Text>
    </ScrollView>
  );
}
