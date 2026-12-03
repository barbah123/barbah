import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { DateField, todayIso } from '../DateField';
import { api, EmployeeDocument, PickedFile } from '../api';
import { colors, todayISO } from '../theme';
import { Badge, Button, Card, Empty, ErrorText, Header, Input, s } from '../ui';

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const trDate = (iso: string | null) => (iso ? iso.split('-').reverse().join('.') : '');
const tsDate = (ts: number) => new Date(ts * 1000).toLocaleDateString('tr-TR');
const kindOf = (t: string) => (t === 'application/pdf' ? 'PDF' : 'Fotoğraf');

/** Vize bitişine göre etiket: geçmiş / 30 gün içinde bitiyor / geçerli */
function validity(d: EmployeeDocument) {
  if (!d.valid_until) return null;
  const days = Math.round((Date.parse(d.valid_until) - Date.parse(todayISO())) / 86400000);
  if (days < 0) return { text: 'Süresi doldu', color: colors.danger };
  if (days <= 30) return { text: `${days} gün kaldı`, color: colors.warn };
  return { text: `${trDate(d.valid_until)} tarihine kadar`, color: colors.in };
}

function DocInfo({ d }: { d: EmployeeDocument }) {
  const v = validity(d);
  return (
    <>
      <View style={[s.row, { justifyContent: 'space-between', gap: 8 }]}>
        <Text style={[s.text, { fontWeight: '700', flex: 1 }]}>{d.title}</Text>
        {v && <Badge text={v.text} color={v.color} />}
      </View>
      <Text style={s.sub}>
        {[d.country, kindOf(d.content_type), kb(d.size), `${tsDate(d.created_at)} yüklendi`].filter(Boolean).join(' · ')}
      </Text>
    </>
  );
}

// ---------------------------------------------------------------------------
// Yönetici / İK: çalışan detayındaki "Vize belgeleri" sekmesi
// ---------------------------------------------------------------------------
export function VisaDocsAdmin({ employeeId, firstName, hasAccount }: { employeeId: string; firstName: string; hasAccount: boolean }) {
  const [docs, setDocs] = useState<EmployeeDocument[] | null>(null);
  const [picked, setPicked] = useState<PickedFile | null>(null);
  const [meta, setMeta] = useState({ title: '', country: '', valid_until: '' });
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => api.documents.listFor(employeeId).then(setDocs).catch((x) => setError(x.message)), [employeeId]);
  useEffect(() => { load(); }, [load]);

  async function pick() {
    setError(null); setNotice(null);
    const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true, multiple: false });
    if (r.canceled || !r.assets?.[0]) return;
    const a = r.assets[0];
    if (a.size && a.size > 10 * 1024 * 1024) return setError('Dosya en fazla 10 MB olabilir.');
    setPicked({ uri: a.uri, name: a.name, mimeType: a.mimeType, file: (a as any).file });
    setMeta((m) => ({ ...m, title: m.title || a.name.replace(/\.[^.]+$/, '') }));
  }

  async function upload() {
    if (!picked) return;
    if (meta.valid_until && !/^\d{4}-\d{2}-\d{2}$/.test(meta.valid_until)) return setError('Geçerlilik tarihi YYYY-AA-GG biçiminde olmalı.');
    setBusy('up'); setError(null);
    try {
      await api.documents.upload(employeeId, picked, { title: meta.title.trim() || 'Vize belgesi', country: meta.country.trim(), valid_until: meta.valid_until });
      setPicked(null); setMeta({ title: '', country: '', valid_until: '' });
      setNotice(`Yüklendi. ${firstName} bildirim aldı.`);
      await load();
    } catch (x: any) { setError(x.message); } finally { setBusy(null); }
  }

  async function remove(id: string) {
    setBusy(id); setError(null);
    try { await api.documents.remove(employeeId, id); setConfirm(null); await load(); }
    catch (x: any) { setError(x.message); } finally { setBusy(null); }
  }

  return (
    <>
      <Card style={{ backgroundColor: colors.accentTint, borderColor: colors.accentTint }}>
        <Text style={[s.text, { fontWeight: '700' }]}>Yalnızca {firstName} açabilir</Text>
        <Text style={[s.sub, { marginTop: 4 }]}>
          Yüklediğiniz belgeyi {firstName} kendi Rita uygulamasından görüp indirebilir. Siz ve diğer yöneticiler yalnızca
          belgenin adını ve açılıp açılmadığını görürsünüz; içeriği açamazsınız. Dosyalar şifreli saklanır.
        </Text>
        {!hasAccount && <Text style={[s.sub, { marginTop: 6, color: colors.warn }]}>{firstName} henüz uygulamaya giriş yapmadı; belgeleri hesabını açınca görür.</Text>}
      </Card>

      {picked ? (
        <Card style={{ borderColor: colors.primary }}>
          <Text style={s.h2}>Yeni vize belgesi</Text>
          <Text style={[s.sub, { marginBottom: 10 }]} numberOfLines={1}>Dosya: {picked.name}</Text>
          <Input label="Belge adı" value={meta.title} onChangeText={(v) => setMeta({ ...meta, title: v })} placeholder="Schengen vizesi" />
          <Input label="Ülke" value={meta.country} onChangeText={(v) => setMeta({ ...meta, country: v })} placeholder="Almanya" />
          <DateField label="Geçerlilik bitişi" value={meta.valid_until} onChange={(v) => setMeta({ ...meta, valid_until: v })} min={todayIso()} placeholder="Vizenin bitiş tarihini seçin" />
          <View style={[s.row, { gap: 8 }]}>
            <Button title="Vazgeç" variant="outline" onPress={() => setPicked(null)} style={{ flex: 1 }} />
            <Button title="Yükle" onPress={upload} loading={busy === 'up'} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : (
        <Button title="+ Vize belgesi yükle" onPress={pick} style={{ marginBottom: 12 }} />
      )}
      <Text style={[s.sub, { marginBottom: 10 }]}>PDF, JPG, PNG veya HEIC · en fazla 10 MB</Text>

      <ErrorText text={error} />
      {notice && <Text style={[s.sub, { color: colors.in, marginBottom: 10 }]}>{notice}</Text>}

      {docs === null ? <ActivityIndicator color={colors.primary} /> : docs.length === 0 ? (
        <Empty text="Henüz vize belgesi yüklenmedi." />
      ) : docs.map((d) => (
        <Card key={d.id}>
          <DocInfo d={d} />
          <Text style={[s.sub, { marginTop: 6 }]}>
            {d.first_downloaded_at ? `✓ ${firstName} ${tsDate(d.first_downloaded_at)} tarihinde açtı` : `${firstName} henüz açmadı`}
            {d.uploaded_by_name ? ` · Yükleyen: ${d.uploaded_by_name}` : ''}
          </Text>
          <View style={[s.row, { justifyContent: 'flex-end', gap: 8, marginTop: 10 }]}>
            {confirm === d.id ? (
              <>
                <Button title="Vazgeç" variant="outline" onPress={() => setConfirm(null)} />
                <Button title="Kalıcı olarak sil" color={colors.danger} loading={busy === d.id} onPress={() => remove(d.id)} />
              </>
            ) : (
              <Button title="Sil" variant="outline" color={colors.danger} onPress={() => setConfirm(d.id)} />
            )}
          </View>
        </Card>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Çalışan: "Vize belgelerim"
// ---------------------------------------------------------------------------
export function MyDocumentsScreen({ onBack }: { onBack: () => void }) {
  const [docs, setDocs] = useState<EmployeeDocument[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(() => api.documents.mine().then(setDocs).catch((x) => setError(x.message)), []);
  useEffect(() => { load(); }, [load]);

  async function open(d: EmployeeDocument) {
    setBusy(d.id); setError(null);
    try {
      const { url } = await api.documents.link(d.id);
      await Linking.openURL(url);   // belge tarayıcıda açılır; oradan kaydedilebilir / paylaşılabilir
      load();
    } catch (x: any) { setError(x.message); } finally { setBusy(null); }
  }

  return (
    <View style={s.screen}>
      <Header title="Vize belgelerim" onBack={onBack} />
      <ScrollView contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        <Text style={[s.sub, { marginBottom: 12 }]}>
          Şirketinizin sizin için yüklediği vize belgeleri. Bu belgeleri yalnızca siz açabilirsiniz.
        </Text>
        <ErrorText text={error} />
        {docs === null ? <ActivityIndicator color={colors.primary} /> : docs.length === 0 ? (
          <Empty text="Henüz size ait bir vize belgesi yok." />
        ) : docs.map((d) => (
          <Pressable key={d.id} onPress={() => open(d)} disabled={busy === d.id}>
            <Card>
              <DocInfo d={d} />
              <View style={[s.row, { justifyContent: 'space-between', marginTop: 10 }]}>
                <Text style={s.sub}>{d.download_count ? 'Açıldı' : 'Yeni'}</Text>
                {busy === d.id ? <ActivityIndicator color={colors.primary} />
                  : <Text style={{ color: colors.primary, fontWeight: '700' }}>Aç / indir ›</Text>}
              </View>
            </Card>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
