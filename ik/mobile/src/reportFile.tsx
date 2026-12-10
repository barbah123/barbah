// Hastalık raporu: dosya seçme (kamera / galeri / PDF) ve rapor satırı.
import { useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { api, LeaveRequest, PickedFile } from './api';
import { colors } from './theme';
import { Button, s } from './ui';

const MAX = 10 * 1024 * 1024;

/** Dosya seçtirir; iptal edilirse null, sorun varsa hata fırlatır. */
export async function pickReport(source: 'camera' | 'library' | 'pdf'): Promise<PickedFile | null> {
  if (source === 'pdf') {
    const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true, multiple: false });
    if (r.canceled || !r.assets?.[0]) return null;
    const a = r.assets[0];
    if (a.size && a.size > MAX) throw new Error('Dosya en fazla 10 MB olabilir.');
    return { uri: a.uri, name: a.name, mimeType: a.mimeType, file: (a as any).file };
  }
  if (source === 'camera') {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) throw new Error('Kamera izni verilmedi. Ayarlar’dan Rita için kamerayı açabilir ya da galeriden seçebilirsiniz.');
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7, allowsMultipleSelection: false, exif: false };
  const r = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  if (a.fileSize && a.fileSize > MAX) throw new Error('Fotoğraf en fazla 10 MB olabilir.');
  const type = a.mimeType ?? 'image/jpeg';
  const ext = type.includes('png') ? 'png' : type.includes('heic') ? 'heic' : 'jpg';
  return { uri: a.uri, name: a.fileName || `rapor.${ext}`, mimeType: type, file: (a as any).file };
}

/** Kamera / galeri / PDF düğmeleri; seçilen dosyayı gösterir. */
export function ReportPicker({ value, onChange, onError }: { value: PickedFile | null; onChange: (f: PickedFile | null) => void; onError: (m: string | null) => void }) {
  async function go(src: 'camera' | 'library' | 'pdf') {
    onError(null);
    try { const f = await pickReport(src); if (f) onChange(f); } catch (e: any) { onError(e.message); }
  }
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.label}>Rapor belgesi</Text>
      {value ? (
        <View style={[s.row, { gap: 8, padding: 10, borderRadius: 10, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border }]}>
          <Text style={[s.text, { flex: 1 }]} numberOfLines={1}>📎 {value.name}</Text>
          <Text style={{ color: colors.danger, fontWeight: '600' }} onPress={() => onChange(null)}>Kaldır</Text>
        </View>
      ) : (
        <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
          {Platform.OS !== 'web' && <Button title="📷 Fotoğraf çek" variant="outline" style={{ flex: 1 }} onPress={() => go('camera')} />}
          <Button title="🖼 Galeri" variant="outline" style={{ flex: 1 }} onPress={() => go('library')} />
          <Button title="📄 PDF" variant="outline" style={{ flex: 1 }} onPress={() => go('pdf')} />
        </View>
      )}
      <Text style={[s.sub, { fontSize: 12, marginTop: 6 }]}>PDF, JPG, PNG ya da HEIC · en fazla 10 MB. Rapor şifreli saklanır; yalnızca onaylayan yöneticiniz ve İK görebilir.</Text>
    </View>
  );
}

const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** İzin kartında rapor bilgisi + "Raporu aç". Rapor gerektiren izinde eksikse uyarır. */
export function ReportInfo({ r }: { r: LeaveRequest }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!r.report_id) {
    if (r.type_code !== 'sick' || r.status === 'cancelled' || r.status === 'rejected') return null;
    return <Text style={[s.sub, { marginTop: 6, color: colors.warn }]}>⚠︎ Rapor belgesi eklenmemiş</Text>;
  }
  async function open() {
    setBusy(true); setError(null);
    try {
      const { url } = await api.leaves.reportLink(r.id);
      if (Platform.OS === 'web') window.open(url, '_blank'); else await Linking.openURL(url);
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }
  return (
    <View style={{ marginTop: 8, padding: 10, borderRadius: 10, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border }}>
      <View style={[s.row, { gap: 8 }]}>
        <View style={{ flex: 1 }}>
          <Text style={[s.text, { fontWeight: '600' }]} numberOfLines={1}>📎 Rapor{r.report_institution ? ` · ${r.report_institution}` : ''}</Text>
          <Text style={[s.sub, { fontSize: 12 }]} numberOfLines={1}>{r.report_name}{r.report_size ? ` · ${kb(r.report_size)}` : ''}</Text>
        </View>
        <Button title="Raporu aç" variant="outline" loading={busy} onPress={open} style={{ paddingHorizontal: 14 }} />
      </View>
      {error && <Text style={[s.sub, { color: colors.danger, marginTop: 4 }]}>{error}</Text>}
    </View>
  );
}
