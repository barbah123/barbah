import { useEffect, useState } from 'react';
import { Alert, ScrollView, Switch, Text, View } from 'react-native';
import { api, Workplace } from '../api';
import { readLocation, readWifi } from '../signals';
import { colors } from '../theme';
import { Button, Card, ErrorText, Header, Input, s } from '../ui';

// İşyeri tanımı. En kolay kurulum: yönetici ofisteyken, şirket Wi-Fi'ına bağlı telefondan
// "Bulunduğum yeri/ağı ekle" butonlarına basar — IP, Wi-Fi erişim noktası ve konum otomatik dolar.
export default function WorkplaceScreen({ onBack }: { onBack: () => void }) {
  const [wp, setWp] = useState<Partial<Workplace> & { name: string }>({
    name: 'Merkez Ofis', radius_m: 150, allowed_ips: [], wifi_bssids: [], require_device_binding: true,
  });
  const [ips, setIps] = useState('');
  const [macs, setMacs] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.workplaces.list().then((list) => {
      if (list[0]) {
        setWp(list[0]);
        setIps(list[0].allowed_ips.join('\n'));
        setMacs(list[0].wifi_bssids.join('\n'));
      }
    }).catch((e) => setError(e.message));
  }, []);

  const lines = (t: string) => t.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
  const addLine = (t: string, v: string) => (lines(t).includes(v) ? t : [...lines(t), v].join('\n'));

  async function useHere() {
    setBusy('loc');
    setError(null);
    try {
      const loc = await readLocation();
      if (!loc) throw new Error('Konum alınamadı (izin verildi mi?)');
      setWp({ ...wp, lat: Number(loc.lat.toFixed(6)), lng: Number(loc.lng.toFixed(6)) });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function useNetwork() {
    setBusy('net');
    setError(null);
    try {
      const [{ ip }, wifi] = await Promise.all([api.network(), readWifi()]);
      let nextIps = ips;
      let nextMacs = macs;
      const notes: string[] = [];
      if (ip) { nextIps = addLine(nextIps, ip); notes.push(`Genel IP: ${ip}`); }
      if (wifi.bssid) { nextMacs = addLine(nextMacs, wifi.bssid); notes.push(`Wi-Fi erişim noktası: ${wifi.ssid ?? ''} ${wifi.bssid}`); }
      else notes.push(wifi.connected
        ? 'Wi-Fi erişim noktası okunamadı (konum izni ya da iOS yetkisi gerekebilir). IP doğrulaması yine de çalışır.'
        : 'Telefon Wi-Fi’a bağlı değil — önce şirket ağına bağlanın.');
      setIps(nextIps);
      setMacs(nextMacs);
      Alert.alert('Ağ bilgisi eklendi', notes.join('\n') + '\n\nKaydet’e basmayı unutmayın.');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    setBusy('save');
    setError(null);
    try {
      const r: any = await api.workplaces.save({ ...wp, allowed_ips: lines(ips), wifi_bssids: lines(macs) });
      if (r?.id) setWp({ ...wp, id: r.id });
      Alert.alert('Kaydedildi');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));

  return (
    <View style={s.screen}>
      <Header title="İşyeri ve ağ" onBack={onBack} />
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Card>
          <Text style={s.h2}>Hızlı kurulum</Text>
          <Text style={[s.sub, { marginBottom: 12 }]}>
            Ofisteyken ve şirket Wi-Fi’ına bağlıyken aşağıdaki iki butona basın, sonra kaydedin.
          </Text>
          <Button title="📍 Bulunduğum konumu kullan" variant="outline" onPress={useHere} loading={busy === 'loc'} style={{ marginBottom: 10 }} />
          <Button title="📶 Bağlı olduğum ağı ekle" variant="outline" onPress={useNetwork} loading={busy === 'net'} />
        </Card>

        <Input label="Ad" value={wp.name} onChangeText={(v) => setWp({ ...wp, name: v })} />
        <Input label="Adres" value={wp.address ?? ''} onChangeText={(v) => setWp({ ...wp, address: v })} />
        <View style={[s.row, { gap: 10 }]}>
          <View style={{ flex: 1 }}>
            <Input label="Enlem" value={wp.lat?.toString() ?? ''} keyboardType="decimal-pad" onChangeText={(v) => setWp({ ...wp, lat: num(v) })} />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Boylam" value={wp.lng?.toString() ?? ''} keyboardType="decimal-pad" onChangeText={(v) => setWp({ ...wp, lng: num(v) })} />
          </View>
        </View>
        <Input label="Yarıçap (metre)" value={String(wp.radius_m ?? '')} keyboardType="number-pad"
          onChangeText={(v) => setWp({ ...wp, radius_m: Number(v) || 0 })} />
        <Input label="Şirket genel IP adresleri (satır başına bir; CIDR olabilir)" value={ips} onChangeText={setIps}
          multiline autoCapitalize="none" style={{ minHeight: 70 }} placeholder="85.105.12.34" />
        <Input label="Wi-Fi erişim noktası BSSID’leri (satır başına bir)" value={macs} onChangeText={setMacs}
          multiline autoCapitalize="none" style={{ minHeight: 70 }} placeholder="aa:bb:cc:dd:ee:ff" />
        <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={[s.text, { fontWeight: '600' }]}>Cihaz eşleme zorunlu</Text>
            <Text style={s.sub}>Çalışan yalnızca onaylı telefonundan giriş-çıkış yapabilir.</Text>
          </View>
          <Switch value={!!wp.require_device_binding} onValueChange={(v) => setWp({ ...wp, require_device_binding: v })}
            trackColor={{ true: colors.primary, false: colors.border }} />
        </Card>
        <ErrorText text={error} />
        <Button title="Kaydet" onPress={save} loading={busy === 'save'} />
      </ScrollView>
    </View>
  );
}
