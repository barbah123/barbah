import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Modal, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, AttendanceEvent, Daily, DailyRow, Highlights, Me, MonthSheet, Today, can } from '../api';
import { autoLog, AutoLogItem, AutoState, syncAutoAttendance } from '../autoAttendance';
import { CorrectionForm } from '../attendanceFix';
import { getItem, setItem } from '../storage';
import { deviceInfo, getDeviceUid, readLocation, readWifi, WifiInfo } from '../signals';
import { colors, dayLabel, duration, hhmm } from '../theme';
import { Badge, Button, Card, ErrorText, Header, s } from '../ui';

export type Nav = 'Personal' | 'Leaves' | 'LeaveApprovals' | 'Timesheet' | 'Documents' | 'History' | 'Team' | 'Review' | 'Employees' | 'Workplace' | 'Account' | 'Company' | 'Corrections';

export default function HomeScreen({ me, go, onNeedConsent }: { me: Me; go: (n: Nav, params?: Record<string, unknown>) => void; onNeedConsent: () => void }) {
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
  const [autoItems, setAutoItems] = useState<AutoLogItem[] | null>(null);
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
  const [menu, setMenu] = useState(false);
  const [reviewCount, setReviewCount] = useState(0);
  useEffect(() => {
    if (!canApprove) return;
    Promise.all([api.attendance.review(), api.devices.list('pending')])
      .then(([e, d]) => setReviewCount(e.length + d.length), () => {});
  }, [canApprove]);

  // Herkes: yaklaşan doğum günleri, iş yıldönümleri, bugün izinliler (şirket geneli)
  const [hl, setHl] = useState<Highlights | null>(null);
  const loadHl = useCallback(() => api.highlights().then(setHl, () => {}), []);
  useEffect(() => { loadHl(); }, [loadHl]);

  // Yönetici: ekibin bugünkü durumu, izinliler
  const [team, setTeam] = useState<Daily | null>(null);
  const loadTeam = useCallback(async () => {
    if (!canManage) return;
    try { setTeam(await api.attendance.daily()); } catch { /* yetki yoksa bölüm görünmez */ }
  }, [canManage]);
  useEffect(() => {
    loadTeam();
    const t = setInterval(loadTeam, 60_000);
    return () => clearInterval(t);
  }, [loadTeam]);

  const sections: MenuSection[] = [
    {
      title: 'Benim',
      items: [
        { label: 'Geçmişim', to: 'History' },
        { label: 'Aylık puantajım', to: 'Timesheet', count: sheetDue ? 1 : 0 },
        { label: 'İzinlerim', to: 'Leaves' },
        { label: 'Kişisel bilgilerim', to: 'Personal' },
        { label: 'Vize belgelerim', to: 'Documents' },
      ],
    },
    {
      title: 'Yönetim',
      items: [
        canManage && { label: 'Ekip durumu', to: 'Team' as Nav },
        canApprove && { label: 'Onay bekleyenler', to: 'Review' as Nav, count: reviewCount },
        canCorrect && { label: 'Düzeltme talepleri', to: 'Corrections' as Nav, count: corrPending },
        canManage && can(me, 'leaves') && { label: 'İzin onayları', to: 'LeaveApprovals' as Nav, count: leavePending },
        canEmployees && { label: isHR ? 'Çalışanlar' : 'Ekibim', to: 'Employees' as Nav },
        can(me, 'settings') && { label: 'İşyeri ve ağ ayarları', to: 'Workplace' as Nav },
        can(me, 'settings') && { label: 'Şirket ayarları', to: 'Company' as Nav },
      ].filter(Boolean) as MenuItem[],
    },
    { title: 'Hesap', items: [{ label: 'Hesabım', to: 'Account' }] },
  ];
  const pendingTotal = sections.flatMap((x) => x.items).reduce((a, i) => a + (i.count ?? 0), 0);

  return (
    <View style={s.screen}>
      <Header
        title={me.company_name}
        left={
          <Pressable onPress={() => setMenu(true)} hitSlop={12} accessibilityLabel="Menü" style={[s.row, { gap: 6 }]}>
            <Text style={{ color: colors.primary, fontSize: 24, lineHeight: 26 }}>☰</Text>
            {pendingTotal > 0 && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.warn }} />}
          </Pressable>
        }
        right={
          <Pressable onPress={() => go('Account')} hitSlop={10}>
            <Text style={{ color: colors.primary, fontWeight: '600' }}>Hesabım</Text>
          </Pressable>
        }
      />
      <ScrollView
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await Promise.all([load(), loadTeam(), loadHl()]); setRefreshing(false); }} />}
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
        {/* Yönetici: işlem bekleyenler tek satırda */}
        {canManage && (
          <View style={[s.row, { gap: 8, flexWrap: 'wrap', marginBottom: 4 }]}>
            {sections[1].items.filter((i) => i.count).map((i) => (
              <Pressable key={i.to} onPress={() => go(i.to)}>
                <View style={[s.row, { gap: 6, backgroundColor: colors.warnTint, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, marginBottom: 8 }]}>
                  <Text style={{ color: colors.warn, fontWeight: '800' }}>{i.count}</Text>
                  <Text style={{ color: colors.warn, fontWeight: '600' }}>{i.label} ›</Text>
                </View>
              </Pressable>
            ))}
          </View>
        )}

        <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>Merhaba {me.first_name}</Text>
        <Text style={[s.sub, { marginBottom: 16 }]}>
          {[me.title, me.department_name].filter(Boolean).join(' · ') || ' '}
        </Text>

        <Card style={{ alignItems: 'center', paddingVertical: canManage ? 16 : 24 }}>
          <Badge text={isIn ? 'İŞTE' : 'DIŞARIDA'} color={isIn ? colors.in : colors.sub} />
          <Text style={{ fontSize: canManage ? 28 : 34, fontWeight: '800', color: colors.text, marginTop: 10 }}>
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
            style={{ alignSelf: 'stretch', marginTop: 20, paddingVertical: canManage ? 14 : 18 }}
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
          {today?.auto_attendance && auto === 'active' && (
            <Text style={[s.sub, { marginTop: 4, fontSize: 12, textAlign: 'center', textDecorationLine: 'underline' }]}
              onPress={() => (autoItems ? setAutoItems(null) : autoLog().then(setAutoItems))}>
              {autoItems ? 'Otomatik kayıt geçmişini gizle' : 'Otomatik kayıt geçmişi'}
            </Text>
          )}
          {autoItems && (
            <View style={{ alignSelf: 'stretch', marginTop: 6 }}>
              {autoItems.length === 0 && <Text style={[s.sub, { fontSize: 12, textAlign: 'center' }]}>Henüz otomatik olay yok.</Text>}
              {autoItems.map((it, i) => (
                <Text key={i} style={[s.sub, { fontSize: 12 }]}>
                  {new Date(it.ts).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · {it.text}
                </Text>
              ))}
            </View>
          )}
          {last && (
            <Text style={[s.sub, { marginTop: 6, fontSize: 12 }]}>
              Son kayıt {hhmm(last.ts)} · {last.status === 'accepted' ? 'doğrulandı ✓' : 'onay bekliyor'}
            </Text>
          )}
        </Card>

        {!canManage && today && today.events.length > 0 && (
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

        {hl && <CompanyHighlights hl={hl} meId={me.id} />}

        {canManage && team && (
          <TeamToday
            team={team}
            meId={me.id}
            onAll={() => go('Team')}
            onOpen={(r) => go('History', { employeeId: r.id, title: `${r.first_name} ${r.last_name}` })}
          />
        )}

      </ScrollView>
      <CorrectionForm date={asking} onClose={() => setAsking(null)} onSent={() => { setAsking(null); load(); }} />
      <SideMenu
        visible={menu}
        me={me}
        sections={sections}
        onClose={() => setMenu(false)}
        onGo={(n) => { setMenu(false); go(n); }}
      />
    </View>
  );
}

type MenuItem = { label: string; to: Nav; count?: number };
type MenuSection = { title: string; items: MenuItem[] };

const ROLE_TR: Record<string, string> = { admin: 'Yönetici', hr: 'İK', manager: 'Müdür', employee: 'Çalışan' };

/** Sol üstten açılan menü */
function SideMenu({ visible, me, sections, onClose, onGo }: {
  visible: boolean; me: Me; sections: MenuSection[]; onClose: () => void; onGo: (n: Nav) => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={{ width: '80%', maxWidth: 340, backgroundColor: colors.card, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }}>
          <View style={{ paddingHorizontal: 20, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{me.first_name} {me.last_name}</Text>
            <Text style={s.sub}>{me.company_name} · {ROLE_TR[me.role]}</Text>
          </View>
          <ScrollView>
            {sections.filter((x) => x.items.length).map((sec) => (
              <View key={sec.title} style={{ paddingTop: 14 }}>
                <Text style={[s.sub, { paddingHorizontal: 20, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 }]}>{sec.title}</Text>
                {sec.items.map((i) => (
                  <Pressable key={i.to} onPress={() => onGo(i.to)} style={({ pressed }) => ({ backgroundColor: pressed ? colors.bg : 'transparent' })}>
                    <View style={[s.row, { justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 13 }]}>
                      <Text style={[s.text, { fontWeight: '600' }]}>{i.label}</Text>
                      {!!i.count && <Badge text={String(i.count)} color={colors.warn} />}
                    </View>
                  </Pressable>
                ))}
              </View>
            ))}
          </ScrollView>
        </View>
        <Pressable style={{ flex: 1, backgroundColor: '#0007' }} onPress={onClose} accessibilityLabel="Menüyü kapat" />
      </View>
    </Modal>
  );
}

const TEAM_STATE: Record<DailyRow['state'], [string, string]> = {
  iceride: ['İçeride', colors.in],
  cikti: ['Çıktı', colors.sub],
  gelmedi: ['Gelmedi', colors.danger],
  izinli: ['İzinli', colors.accentText],
};

/** Yönetici ana ekranı: ekibin bugünkü giriş-çıkışları, izinliler, doğum günleri */
function TeamToday({ team, meId, onAll, onOpen }: { team: Daily; meId: string; onAll: () => void; onOpen: (r: DailyRow) => void }) {
  const rows = team.rows.filter((r) => r.id !== meId);
  const t = team.totals;
  const workday = team.kind === 'workday' || team.kind === 'half_day';
  const onLeave = rows.filter((r) => r.state === 'izinli' || (r.leave && !r.first_in));
  const worked = rows.filter((r) => r.state !== 'izinli' && (r.first_in || workday))
    .sort((a, b) => (a.first_in ?? Infinity) - (b.first_in ?? Infinity) || a.first_name.localeCompare(b.first_name, 'tr'));
  // Onay bekleyen girişi olan kişi işe gelmiştir: "Gelmedi" sayılmaz
  const pending = (r: DailyRow) => r.state === 'gelmedi' && r.flagged > 0;
  const count = (st: DailyRow['state']) => rows.filter((r) => r.state === st && !pending(r)).length;
  if (!rows.length) return null;
  return (
    <>
      <View style={[s.row, { justifyContent: 'space-between', marginTop: 8, marginBottom: 8 }]}>
        <Text style={[s.h2, { marginBottom: 0 }]}>Bugün ekip{team.holiday_name ? ` · ${team.holiday_name}` : team.kind === 'weekend' ? ' · hafta sonu' : ''}</Text>
        <Text style={{ color: colors.primary, fontWeight: '600' }} onPress={onAll}>Tümü ›</Text>
      </View>
      <Card style={{ flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 12 }}>
        <Stat n={count('iceride')} label="İçeride" color={colors.in} />
        <Stat n={count('cikti')} label="Çıktı" color={colors.sub} />
        <Stat n={workday ? count('gelmedi') : 0} label="Gelmedi" color={colors.danger} />
        <Stat n={onLeave.length} label="İzinli" color={colors.accentText} />
        <Stat n={t.late} label="Geç" color={colors.warn} />
      </Card>

      {onLeave.length > 0 && (
        <Card>
          <Text style={s.h2}>İzinli</Text>
          {onLeave.map((r) => (
            <View key={r.id} style={[s.row, { justifyContent: 'space-between', paddingVertical: 4 }]}>
              <Text style={s.text}>{r.first_name} {r.last_name}</Text>
              <Text style={s.sub}>{r.leave?.name ?? 'İzin'}{r.leave?.half ? ' (yarım gün)' : ''}</Text>
            </View>
          ))}
        </Card>
      )}

      {worked.length > 0 && (
        <Card style={{ paddingVertical: 4 }}>
          {worked.map((r, i) => {
            const st: [string, string] = pending(r) ? ['Onay bekliyor', colors.warn] : TEAM_STATE[r.state];
            return (
              <Pressable key={r.id} onPress={() => onOpen(r)}>
                <View style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                  <View style={[s.row, { justifyContent: 'space-between' }]}>
                    <Text style={[s.text, { fontWeight: '600', flex: 1 }]} numberOfLines={1}>{r.first_name} {r.last_name}</Text>
                    <Badge text={st[0]} color={st[1]} />
                  </View>
                  <View style={[s.row, { gap: 8, marginTop: 2 }]}>
                    <Text style={s.sub}>
                      {r.first_in ? `${hhmm(r.first_in)} – ${r.open ? 'içeride' : hhmm(r.last_out)}  ·  ${duration(r.worked_seconds)}` : r.department_name ?? '—'}
                    </Text>
                    {r.late_minutes > 0 && <Text style={[s.sub, { color: colors.warn }]}>+{r.late_minutes} dk</Text>}
                    {r.flagged > 0 && !pending(r) && <Text style={[s.sub, { color: colors.warn }]}>onay bekliyor</Text>}
                  </View>
                </View>
              </Pressable>
            );
          })}
        </Card>
      )}
    </>
  );
}

const MONTHS_TR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const when = (n: number, md: string) => (n === 0 ? 'Bugün 🎉' : n === 1 ? 'Yarın' : `${dayMonth(md)} · ${n} gün sonra`);

/** Şirkette: yaklaşan doğum günleri, iş yıldönümleri, bugün izinli olanlar */
function CompanyHighlights({ hl, meId }: { hl: Highlights; meId: string }) {
  const { birthdays: b, anniversaries: a, on_leave: l } = hl;
  if (!b.length && !a.length && !l.length) return null;
  const name = (p: { id: string; first_name: string; last_name: string }) => (p.id === meId ? 'Sen' : `${p.first_name} ${p.last_name}`);
  const Row = ({ left, right, bold }: { left: string; right: string; bold?: boolean }) => (
    <View style={[s.row, { justifyContent: 'space-between', paddingVertical: 4, gap: 8 }]}>
      <Text style={[s.text, { flex: 1, fontWeight: bold ? '700' : '400' }]} numberOfLines={1}>{left}</Text>
      <Text style={[s.sub, bold && { color: colors.accentText, fontWeight: '700' }]}>{right}</Text>
    </View>
  );
  return (
    <>
      <Text style={[s.h2, { marginTop: 8 }]}>Şirkette</Text>
      {b.length > 0 && (
        <Card style={{ backgroundColor: colors.accentTint, borderColor: colors.accentTint }}>
          <Text style={s.h2}>🎂 Yaklaşan doğum günleri</Text>
          {b.map((x) => <Row key={x.id} left={name(x)} right={when(x.in_days, x.day)} bold={x.in_days === 0} />)}
        </Card>
      )}
      {a.length > 0 && (
        <Card>
          <Text style={s.h2}>🎉 Şirket yıldönümleri</Text>
          {a.map((x) => <Row key={x.id} left={`${name(x)} · ${x.years}. yıl`} right={when(x.in_days, x.day)} bold={x.in_days === 0} />)}
        </Card>
      )}
      {l.length > 0 && (
        <Card>
          <Text style={s.h2}>🌴 Bugün izinli</Text>
          {l.map((x) => (
            <Row key={x.id} left={name(x)}
              right={`${x.leave_name ? `${x.leave_name} · ` : ''}${x.half_day ? 'yarım gün' : `${dayMonth(x.until.slice(5))} dahil`}`} />
          ))}
        </Card>
      )}
    </>
  );
}

const dayMonth = (md: string) => `${Number(md.slice(3))} ${MONTHS_TR[Number(md.slice(0, 2)) - 1]}`;

function Stat({ n, label, color }: { n: number; label: string; color: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ fontSize: 20, fontWeight: '800', color }}>{n}</Text>
      <Text style={[s.sub, { fontSize: 12 }]}>{label}</Text>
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
