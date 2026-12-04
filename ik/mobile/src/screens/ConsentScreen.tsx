import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { colors } from '../theme';
import { Button, ErrorText, s } from '../ui';

// KVKK aydınlatma metni — giriş-çıkış yapabilmek için bir kez (metin değişirse yeniden) onaylanır.
export default function ConsentScreen({ onDone, onLogout }: { onDone: () => void; onLogout: () => void }) {
  const insets = useSafeAreaInsets();
  const [doc, setDoc] = useState<{ version: number; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.consent.get().then(setDoc).catch((e) => setError(e.message));
  }, []);

  async function accept() {
    if (!doc) return;
    setBusy(true);
    setError(null);
    try {
      await api.consent.accept(doc.version);
      onDone();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[s.screen, { paddingTop: insets.top + 12 }]}>
      <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text, paddingHorizontal: 16 }}>Aydınlatma metni</Text>
      <Text style={[s.sub, { paddingHorizontal: 16, marginBottom: 8 }]}>Devam etmeden önce lütfen okuyun.</Text>
      {!doc && !error ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16 }}>
          <Text style={[s.text, { lineHeight: 22 }]}>{doc?.text}</Text>
        </ScrollView>
      )}
      <View style={{ padding: 16, paddingBottom: insets.bottom + 16, gap: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
        <ErrorText text={error} />
        <Button title="Okudum, anladım" onPress={accept} loading={busy} disabled={!doc} />
        <Button title="Çıkış yap" variant="outline" color={colors.sub} onPress={onLogout} />
      </View>
    </View>
  );
}
