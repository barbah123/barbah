import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { api, AttendanceEvent, Me, MonthSheet, Today, can } from '../api';
import { AutoState, syncAutoAttendance } from '../autoAttendance';
import { CorrectionForm } from '../attendanceFix';
import { getItem, setItem } from '../storage';
import { deviceInfo, getDeviceUid, readLocation, readWifi, WifiInfo } from '../signals';
import { colors, dayLabel, duration, hhmm } from '../theme';
import { Badge, Button, Card, ErrorText, Header, s } from '../ui';

export type Nav = 'Personal' | 'Leaves' | 'LeaveApprovals' | 'Timesheet' | 'Documents' | 'History' | 'Team' | 'Review' | 'Employees' | 'Workplace' | 'Account' | 'Company' | 'Corrections';

export default function HomeScreen({ me, go, onNeedConsent }: { me: Me; go: (n: Nav) => void; onNeedConsent: () => void }) {
  const [today, setToday] = useState<Today | null>(null);
  const [wifi, setWifi] = useState<WifiInfo | null>(null);
  const [deviceStatus, setDeviceStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<AttendanceEvent | null>(null);
  const [fetchedAt, setFetchedAt] = useState(0);
  const [, tick] = useState(0);
  // Onay bekleyen aylık puantaj (geçen ay ya da ayın son günüyse bu ay)
  const [sheetDue, setSheetDue] = useState<MonthSheet | null>(null);
  // Onayımı bekleyen izin talepleri (müdür / İK)
  const [leavePending, setLeavePending] = useState(0);
  // Bekleyen giriş-çıkış düzeltme talepleri (müdür / İK)
  const [corrPending, setCorrPending] = useState(0);
  const canCorrect = me.role === 'admin' || me.role === 'hr' || (me.role === 'manager' && can(me, 'review'));
  const [asking, setAsking] = useState<string | null>(null);
  const [auto, setAuto] = useState<AutoState | null>(null);
  useEffect(() => {
    if (me.role === 'employee' || !can(me, 'leaves')) return;
    api.leaves.list('pending').then((l) => setLeavePending(l.filter((x) => x.can_decide).length), () => {});
  }, [me]);
  useEffect(() => {
    if (canCorrect) api.attendance.corrections.list({ status: 'open' }).then((l) => setCorrPending(l.length), () => {});
  }, [canCorrect]);
  // Otomatik giriş-çıkış: ilk açılışta izni (açıklamayla) iste, sonraki açılışlarda bölgeleri güncelle
  useEffect(() => {
    (async () => {
      let st = await syncAutoAttendance(false);
      if (st === 'need_permission' && !(await getItem('ik_auto_asked'))) {
        await setItem('ik_auto_asked', '1');
        st = await new Promise<AutoState>((done) =>
          Alert.alert(
            'Otomatik giriş-çıkış',
            'İşyerine vardığında girişin, ayrıldığında çıkışın kendiliğinden alınsın ve bildirim gelsin. ' +
              'Bunun için konum iznini "Her zaman" olarak vermen gerekir. Konumun sürekli izlenmez; yalnızca işyeri bölgesine girip çıktığında bir kez okunur.',
            [
              { text: 'Şimdi değil', style: 'cancel', onPress: () => done('need_permission') },
              { text: 'Devam', onPress: () => syncAutoAttendance(true).then(done) },
            ]
          )
        );
      }
      setAuto(st);
    })().catch(() => {});
  }, []);
  useEffect(() => {
    (async () => {
      const cur = await api.timesheet.mine();
      const d = new Date(); d.setDate(0);
      const prevKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const prev = await api.timesheet.mine(prevKey);
      const need = (x: MonthSheet) => ['pending', 'changed', 'answered'].includes(x.status);
      setSheetDue(need(prev) ? prev : need(cur) ? cur : null);
    })().catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [t, w] = await Promise.all([api.attendance.today(), readWifi()]);
      setToday(t);
      setFetchedAt(Date.now());
      setWifi(w);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
    (async () => {
      try {
        const r = await api.devices.register({ device_uid: await getDeviceUid(), ...deviceInfo() });
        setDeviceStatus(r.status);
      } catch (e: any) {
        setDeviceStatus(e.status === 409 ? 'conflict' : null);
      }
    })();
    const t = setInterval(() => tick((x) => x + 1), 30_000); // çalışılan süreyi canlı güncelle
    return () => clearInterval(t);
  }, [load]);

  async function punch() {
    if (!today) return;
    setBusy(true);
    setError(null);
    try {
      const [loc, w, device_uid] = await Promise.all([readLocation(), readWifi(), getDeviceUid()]);
      setWifi(w);
      const r = await api.attendance.punch({
        type: today.next_action,
        device_uid,
        ssid: w.ssid,
        bssid: w.bssid,
        ...(loc ?? {}),
      });
      if ('skipped' in r) {
        setError(r.message);
        return void (await load());
      }
      const ev = r;
      setLast(ev);
      if (ev.status === 'flagged') {
        Alert.alert(
          'Kayıt onaya gönderildi',
          `${ev.reason_labels.join('\n')}\n\nKaydınız alındı; yöneticiniz onayladığında geçerli olacak.`
        );
      }
      await load();
    } catch (e: any) {
      if (e.status === 428) onNeedConsent();
      else setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const isIn = today?.next_action === 'out';
  const liveWorked = today
    ? today.worked_seconds + (today.open ? Math.max(0, Math.floor((Date.now() - fetchedAt) / 1000)) : 0)
    : 0;
  const canManage = me.role !== 'employee';
  const isHR = me.role === 'admin' || me.role === 'hr';
  const canApprove = can(me, 'review') || can(me, 'devices');
  // İK her zaman; müdür ancak çalışan veya vize yetkisi açıksa kendi ekibini yönetir
  const canEmployees = isHR || can(me, 'employees') || can(me, 'visa');

  return (
    <View style={s.screen}>
      <Header
        title={me.company_name}
        right={
          <Pressable onPress={() => go('Account')} hitSlop={10}>
            <Text style={{ color: colors.primary, fontWeight: '600' }}>Hesabım</Text>
          </Pressable>
        }
      />
      <ScrollView
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        <SubscriptionBanner me={me} />
        {sheetDue && (
          <Pressable onPress={() => go('Timesheet')}>
            <Card style={{ borderColor: colors.warn, backgroundColor: colors.warnTint }}>
              <Text style={[s.text, { fontWeight: '700', color: colors.warn }]}>{sheetDue.month_name} puantajın onayını bekliyor</Text>
              <Text style={s.sub}>{sheetDue.status === 'answered' ? 'İtirazın yanıtlandı; ' : sheetDue.status === 'changed' ? 'Kayıtların değişti; ' : ''}giriş-çıkışlarını incele, doğruysa onayla ›</Text>
            </Card>
          </Pressable>
        )}
        {today?.missing_out_days?.map((d) => (
          <Pressable key={d} onPress={() => setAsking(d)}>
            <Card style={{ borderColor: colors.danger, backgroundColor: '#fdecec' }}>
              <Text style={[s.text, { fontWeight: '700', color: colors.danger }]}>{dayLabel(d)}: çıkış kaydın eksik</Text>
              <Text style={s.sub}>O gün çıkışın alınmamış; süren hesaplanmıyor. Çıkış saatini yöneticine bildir ›</Text>
            </Card>
          </Pressable>
        ))}
        <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>Merhaba {me.first_name}</Text>
        <Text style={[s.sub, { marginBottom: 16 }]}>
          {[me.title, me.department_name].filter(Boolean).join(' · ') || ' '}
        </Text>

        <Card style={{ alignItems: 'center', paddingVertical: 24 }}>
          <Badge text={isIn ? 'İŞTE' : 'DIŞARIDA'} color={isIn ? colors.in : colors.sub} />
          <Text style={{ fontSize: 34, fontWeight: '800', color: colors.text, marginTop: 10 }}>
            {today ? duration(liveWorked) : '—'}
          </Text>
          <Text style={s.sub}>Bugün çalışılan süre</Text>
          {today && today.kind !== 'workday' && (
            <Text style={[s.sub, { marginTop: 4 }]}>
              {today.holiday_name ?? (today.kind === 'weekend' ? 'Hafta sonu' : '')}{today.kind === 'half_day' ? ' (13:00’e kadar)' : ''}
            </Text>
          )}
          {today && today.late_minutes > 0 && <View style={{ marginTop: 6 }}><Badge text={`${today.late_minutes} dk geç`} color={colors.warn} /></View>}
          <View style={[s.row, { marginTop: 14, gap: 24 }]}>
            <View style={{ alignItems: 'center' }}>
              <Text style={s.sub}>İlk giriş</Text>
              <Text style={[s.text, { fontWeight: '700' }]}>{hhmm(today?.first_in)}</Text>
            </View>
            <View style={{ alignItems: 'center' }}>
              <Text style={s.sub}>Son çıkış</Text>
              <Text style={[s.text, { fontWeight: '700' }]}>{hhmm(today?.last_out)}</Text>
            </View>
          </View>
          <Button
            title={isIn ? 'Çıkış yap' : 'İşe giriş yap'}
            color={isIn ? colors.out : colors.in}
            onPress={punch}
            loading={busy}
            disabled={!today}
            style={{ alignSelf: 'stretch', marginTop: 20, paddingVertical: 18 }}
          />
          <ErrorText text={error} />
          <Text style={[s.sub, { marginTop: 10, fontSize: 12, textAlign: 'center' }]}>
            {wifi?.connected ? `Wi-Fi: ${wifi.ssid ?? 'bağlı'}` : 'Wi-Fi bağlı değil'}
            {'  ·  '}
            {deviceStatus === 'approved' ? 'Cihaz onaylı' : deviceStatus === 'pending' ? 'Cihaz onay bekliyor' : deviceStatus === 'conflict' ? 'Cihaz başka çalışana kayıtlı' : 'Cihaz kontrol ediliyor'}
          </Text>
          {today?.auto_attendance && auto && auto !== 'unsupported' && auto !== 'disabled' && (
            <Text
              style={[s.sub, { marginTop: 6, fontSize: 12, textAlign: 'center', color: auto === 'active' ? colors.in : colors.warn }]}
              onPress={auto === 'need_permission' ? () => syncAutoAttendance(true).then((st) => { setAuto(st); if (st === 'need_permission') Linking.openSettings(); }) : undefined}
            >
              {auto === 'active' ? 'Otomatik giriş-çıkış açık ✓' : auto === 'no_workplace' ? 'Otomatik giriş-çıkış: işyeri konumu tanımlı değil' : 'Otomatik giriş-çıkış için konum iznini "Her zaman" yap ›'}
            </Text>
          )}
          {last && (
            <Text style={[s.sub, { marginTop: 6, fontSize: 12 }]}>
              Son kayıt {hhmm(last.ts)} · {last.status === 'accepted' ? 'doğrulandı ✓' : 'onay bekliyor'}
            </Text>
          )}
        </Card>

        {today && today.events.length > 0 && (
          <Card>
            <Text style={s.h2}>Bugünkü hareketler</Text>
            {today.events.map((e) => (
              <View key={e.id} style={[s.row, { justifyContent: 'space-between', paddingVertical: 6 }]}>
                <Text style={s.text}>{e.type === 'in' ? '→ Giriş' : '← Çıkış'}  {hhmm(e.ts)}{e.auto ? '  · otomatik' : ''}</Text>
                <StatusBadge status={e.status} />
              </View>
            ))}
          </Card>
        )}

        <Menu label="Geçmişim" onPress={() => go('History')} />
        <Menu label="Aylık puantajım" onPress={() => go('Timesheet')} />
        <Menu label="İzinlerim" onPress={() => go('Leaves')} />
        <Menu label="Kişisel bilgilerim" onPress={() => go('Personal')} />
        <Menu label="Vize belgelerim" onPress={() => go('Documents')} />
        {canManage && <Menu label="Ekip durumu (bugün)" onPress={() => go('Team')} />}
        {canApprove && <Menu label="Onay bekleyenler" onPress={() => go('Review')} />}
        {canCorrect && <Menu label="Düzeltme talepleri" count={corrPending} onPress={() => go('Corrections')} />}
        {canManage && can(me, 'leaves') && <Menu label="İzin onayları" count={leavePending} onPress={() => go('LeaveApprovals')} />}
        {canEmployees && <Menu label={isHR ? 'Çalışanlar' : 'Ekibim'} onPress={() => go('Employees')} />}
        {can(me, 'settings') && <Menu label="İşyeri ve ağ ayarları" onPress={() => go('Workplace')} />}
        {can(me, 'settings') && <Menu label="Şirket ayarları ve hatırlatmalar" onPress={() => go('Company')} />}
      </ScrollView>
      <CorrectionForm date={asking} onClose={() => setAsking(null)} onSent={() => { setAsking(null); load(); }} />
    </View>
  );
}

export function StatusBadge({ status }: { status: AttendanceEvent['status'] }) {
  const map = {
    accepted: ['Doğrulandı', colors.in],
    approved: ['Onaylandı', colors.in],
    flagged: ['Onay bekliyor', colors.warn],
    rejected: ['Reddedildi', colors.danger],
  } as const;
  const [t, c] = map[status];
  return <Badge text={t} color={c} />;
}

function SubscriptionBanner({ me }: { me: Me }) {
  const isAdmin = me.role === 'admin' || me.role === 'hr';
  if (!me.subscription_ok) {
    return (
      <Card style={{ borderColor: colors.danger, backgroundColor: '#fdecec' }}>
        <Text style={[s.text, { color: colors.danger, fontWeight: '700' }]}>
          {isAdmin ? 'Aboneliğiniz sona erdi' : 'Şirketinizin aboneliği sona erdi'}
        </Text>
        <Text style={s.sub}>
          {isAdmin ? 'Kayıtlar görüntülenebilir ancak yeni giriş-çıkış alınamaz. Paketinizi yenileyin.' : 'Lütfen yöneticinize başvurun.'}
        </Text>
      </Card>
    );
  }
  if (isAdmin && me.subscription_status === 'trialing' && me.trial_ends_at) {
    const days = Math.max(0, Math.ceil((me.trial_ends_at * 1000 - Date.now()) / 86400_000));
    if (days <= 10) {
      return (
        <Card style={{ borderColor: colors.warn }}>
          <Text style={[s.text, { fontWeight: '700' }]}>Deneme süreniz {days} gün sonra bitiyor</Text>
          <Text style={s.sub}>Kesintisiz devam etmek için bir paket seçin.</Text>
        </Card>
      );
    }
  }
  return null;
}

function Menu({ label, onPress, count }: { label: string; onPress: () => void; count?: number }) {
  return (
    <Pressable onPress={onPress}>
      {({ pressed }) => (
        <Card style={{ flexDirection: 'row', justifyContent: 'space-between', opacity: pressed ? 0.6 : 1 }}>
          <Text style={[s.text, { fontWeight: '600' }]}>{label}</Text>
          <View style={[s.row, { gap: 8 }]}>
            {!!count && <Badge text={String(count)} color={colors.warn} />}
            <Text style={{ color: colors.sub, fontSize: 18 }}>›</Text>
          </View>
        </Card>
      )}
    </Pressable>
  );
}
