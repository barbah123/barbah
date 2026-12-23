import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, Tag } from '../../components/ui';
import { HOLIDAY_YEARS, PLANS, publicHolidays, useAudit, useSettings } from '../../data/settings';
import { useEmployees } from '../../data/store';
import { Field, NewBadge, SaveBar, SectionHead, Toggle, useDraft } from './kit';

const DAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const WEEKDAY = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const clock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const hm = (m) => `${Math.floor(m / 60)} sa${m % 60 ? ` ${m % 60} dk` : ''}`;
const parseISO = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };

// --------------------------------------------------------------------------- Şirket bilgileri
export function Company() {
  const d = useDraft('company');
  const [del, setDel] = useState('');
  const t = (k) => ({ id: k, className: 'input', value: d.draft[k], onChange: (ev) => d.set(k, ev.target.value) });
  return (
    <>
      <SectionHead title="Şirket bilgileri">Uygulamada, davet mesajlarında ve puantaj raporlarında görünür.</SectionHead>
      <Card>
        <div className="form-grid">
          <Field id="name" label="Görünen ad" hint="Çalışanlar uygulamada bu adı görür."><input {...t('name')} /></Field>
          <Field id="legal_name" label="Ticari unvan"><input {...t('legal_name')} placeholder="Tam ticari unvan" /></Field>
          <Field id="tax_office" label="Vergi dairesi"><input {...t('tax_office')} /></Field>
          <Field id="tax_no" label="Vergi numarası"><input {...t('tax_no')} inputMode="numeric" maxLength={11} /></Field>
          <Field id="phone" label="Telefon"><input {...t('phone')} type="tel" /></Field>
          <Field id="website" label="Web sitesi"><input {...t('website')} placeholder="https://" /></Field>
        </div>
        <Field id="address" label="Adres"><textarea {...t('address')} rows={2} /></Field>
        <div className="form-grid">
          <Field id="timezone" label="Saat dilimi" hint="Mesai, geç kalma ve hatırlatma saatleri buna göre hesaplanır.">
            <select {...t('timezone')}>
              <option value="Europe/Istanbul">Türkiye (GMT+3)</option>
              <option value="Europe/Berlin">Almanya (Orta Avrupa)</option>
              <option value="Europe/London">Birleşik Krallık</option>
              <option value="Asia/Dubai">BAE (GMT+4)</option>
            </select>
          </Field>
          <Field id="country" label="Resmi tatil takvimi">
            <select {...t('country')}><option value="TR">Türkiye</option></select>
          </Field>
        </div>
      </Card>
      <Card title="Şirket hesabını sil" className="danger-card">
        <p className="small muted">Erişim hemen kapanır; tüm çalışan, giriş-çıkış ve belge verileri 30 gün sonra kalıcı olarak silinir. Bu süre içinde destek ekibiyle geri alınabilir.</p>
        <div className="inline-form">
          <input className="input" placeholder={`Onaylamak için "${d.saved.name}" yazın`} value={del} onChange={(ev) => setDel(ev.target.value)} aria-label="Şirket adını yazarak onaylayın" />
          <button type="button" className="btn btn--danger" disabled={del !== d.saved.name} title="Önizlemede kapalı">Şirketi sil</button>
        </div>
      </Card>
      <SaveBar d={d} sectionKey="company" what="Şirket bilgilerini güncelledi"
        validate={(x) => (!x.name.trim() ? 'Görünen ad boş olamaz' : x.tax_no && !/^\d{10,11}$/.test(x.tax_no) ? 'Vergi numarası 10, TC kimlik no 11 haneli olmalı' : '')} />
    </>
  );
}

// --------------------------------------------------------------------------- Abonelik
export function Subscription() {
  const { subscription: sub } = useSettings();
  const used = useEmployees().length;
  const plan = PLANS.find((p) => p.id === sub.plan) ?? { name: sub.plan || '—' };
  const daysLeft = sub.trial_ends_at ? Math.ceil((sub.trial_ends_at - Date.now()) / 86400000) : 0;
  return (
    <>
      <SectionHead title="Abonelik">Rita, şirketlere aktif çalışan sayısına göre aylık faturalanır.</SectionHead>
      <Card>
        <div className="sub-top">
          <div>
            <div className="muted small">Mevcut paket</div>
            <div className="sub-plan">{plan.name}</div>
            {sub.plan === 'trial' && <Tag tone={daysLeft <= 7 ? 'warn' : 'ok'}>Denemenin bitmesine {daysLeft} gün</Tag>}
          </div>
          <div className="sub-seats">
            <div className="small"><b>{used}</b> / {sub.seat_limit >= 100000 ? 'sınırsız' : sub.seat_limit} çalışan</div>
            <div className="bar"><span style={{ width: `${Math.min(100, (used / sub.seat_limit) * 100)}%` }} /></div>
          </div>
        </div>
        <p className="small muted" style={{ marginTop: 12 }}>
          Deneme bittiğinde hesap salt okunur olur: kayıtlar görünür ama yeni giriş-çıkış alınmaz. Paket seçmek ya da fatura bilgilerinizi
          güncellemek için destek ekibiyle iletişime geçin.
        </p>
      </Card>
      <div className="plan-grid">
        {PLANS.filter((p) => p.id !== 'trial').map((p) => (
          <div key={p.id} className={'plan' + (p.id === sub.plan ? ' plan--on' : '')}>
            <b>{p.name}</b>
            <span className="small">{p.seats ? `${p.seats} çalışana kadar` : 'Sınırsız çalışan'}</span>
            <span className="small muted">{p.note}</span>
          </div>
        ))}
      </div>
    </>
  );
}

// --------------------------------------------------------------------------- Çalışma düzeni
export function Work() {
  const d = useDraft('work');
  const w = d.draft;
  const span = toMin(w.work_end) - toMin(w.work_start);
  const net = span - (w.deduct_break ? w.break_min : 0);
  const weekly = net * w.workdays.length;
  const toggleDay = (n) => d.set('workdays', w.workdays.includes(n) ? w.workdays.filter((x) => x !== n) : [...w.workdays, n].sort());
  return (
    <>
      <SectionHead title="Çalışma düzeni">Geç kalma, eksik çıkış ve hatırlatmalar bu kurallara göre hesaplanır.</SectionHead>
      <Card title="Çalışma günleri">
        <div className="daypick" role="group" aria-label="Çalışma günleri">
          {DAYS.map((n, i) => (
            <button key={n} type="button" aria-pressed={w.workdays.includes(i + 1)} className={w.workdays.includes(i + 1) ? 'on' : ''} onClick={() => toggleDay(i + 1)}>{n}</button>
          ))}
        </div>
      </Card>
      <Card title="Mesai">
        <div className="form-grid form-grid--4">
          <Field id="ws" label="Başlangıç"><input id="ws" type="time" className="input" value={w.work_start} onChange={(ev) => d.set('work_start', ev.target.value)} /></Field>
          <Field id="we" label="Bitiş"><input id="we" type="time" className="input" value={w.work_end} onChange={(ev) => d.set('work_end', ev.target.value)} /></Field>
          <Field id="lt" label="Geç kalma toleransı" hint="Bu süreye kadar geç sayılmaz.">
            <div className="suffix"><input id="lt" type="number" min={0} max={120} className="input" value={w.late_tolerance_min} onChange={(ev) => d.set('late_tolerance_min', Number(ev.target.value))} /><span>dk</span></div>
          </Field>
          <Field id="hd" label="Arife günü bitişi" hint="Yarım gün tatillerde.">
            <input id="hd" type="time" className="input" value={w.half_day_end} onChange={(ev) => d.set('half_day_end', ev.target.value)} />
          </Field>
        </div>
        <div className="form-grid form-grid--4">
          <Field id="br" label={<>Mola süresi <NewBadge /></>}>
            <div className="suffix"><input id="br" type="number" min={0} max={180} step={5} className="input" value={w.break_min} onChange={(ev) => d.set('break_min', Number(ev.target.value))} /><span>dk</span></div>
          </Field>
        </div>
        <Toggle checked={w.deduct_break} onChange={(v) => d.set('deduct_break', v)} label="Molayı çalışma süresinden düş" hint="Puantajda net çalışma saati gösterilir." />
        <div className="summary">
          <div><b>{w.work_start} – {w.work_end}</b><span>Mesai</span></div>
          <div><b>{span > 0 ? hm(net) : '—'}</b><span>Günlük net</span></div>
          <div><b>{span > 0 ? hm(weekly) : '—'}</b><span>Haftalık ({w.workdays.length} gün)</span></div>
          <div><b>{clock(toMin(w.work_start) + w.late_tolerance_min)}</b><span>Bu saatten sonra “geç”</span></div>
        </div>
        {weekly > 45 * 60 && <p className="warn-text">Haftalık süre 45 saati aşıyor; aşan kısım İş Kanunu'na göre fazla mesaidir.</p>}
      </Card>
      <SaveBar d={d} sectionKey="work" what="Çalışma düzenini güncelledi"
        validate={(x) => (!x.workdays.length ? 'En az bir çalışma günü seçin' : toMin(x.work_end) <= toMin(x.work_start) ? 'Mesai bitişi başlangıçtan sonra olmalı' : '')} />
    </>
  );
}

// --------------------------------------------------------------------------- İşyeri ve doğrulama
export function Verification() {
  const d = useDraft('attendance');
  const a = d.draft;
  const [open, setOpen] = useState(a.workplaces[0]?.id ?? null);
  const setWp = (id, patch) => d.set('workplaces', a.workplaces.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  const addWp = () => { const id = 'w' + Date.now(); d.set('workplaces', [...a.workplaces, { id, name: 'Yeni işyeri', address: '', radius_m: 150, lat: null, lng: null, allowed_ips: [], wifi_bssids: [] }]); setOpen(id); };
  return (
    <>
      <SectionHead title="İşyeri ve doğrulama">
        Çalışan "İşe giriş yap"a bastığında kaydın işyerinde yapıldığı bu bilgilerle doğrulanır. Donanım gerekmez.
      </SectionHead>
      <Card title="Otomatik giriş-çıkış">
        <Toggle checked={a.auto} onChange={(v) => d.set('auto', v)} label="İşyerine girince giriş, ayrılınca çıkış otomatik alınsın"
          hint="Giriş, telefon işyeri bölgesindeyken şirket Wi-Fi'sine (ya da işyeri IP'sine) de bağlandığı anda alınır; çıkış, telefon hem bölgeden hem şirket ağından ayrılınca alınır. İşyerinde Wi-Fi/IP tanımlı değilse konum yeterlidir. Çalışana bildirim gider. Öğle arası gibi ara çıkışlar kaydedilir; puantajda günün ilk girişi ile son çıkışı esas alınır. Çalışan kaydını değiştiremez, düzeltme talebi bırakır." />
      </Card>
      <Card title="Doğrulama kuralları">
        <Toggle checked={a.device_binding} onChange={(v) => d.set('device_binding', v)} label="Cihaz eşleme"
          hint="Her çalışan yalnızca onaylı telefonundan kayıt yapar. Başkasının yerine basmayı önler." />
        <div className="radio-cards radio-cards--3" role="radiogroup" aria-label="Doğrulanamayan kayıtlar">
          {[['accept', 'Doğrudan kabul et', 'Uygulamadan yapılan giriş-çıkış onaya düşmez. Doğrulanamadıysa nedeni kayıtta görünür.'],
            ['review', 'Onaya düşür', 'Kayıt alınır, yönetici onaylar. Sahada çalışanlar için önerilir.'],
            ['reject', 'Reddet', 'İşyerinde olmayan kayıt hiç alınmaz.']].map(([v, t, h]) => (
            <label key={v} className={'radio-card' + (a.unverified === v ? ' on' : '')}>
              <input type="radio" name="unverified" checked={a.unverified === v} onChange={() => d.set('unverified', v)} />
              <b>{t}</b><span>{h}</span>
            </label>
          ))}
        </div>
      </Card>
      {a.workplaces.map((w) => (
        <Card key={w.id} className="wp">
          <button type="button" className="wp__head" aria-expanded={open === w.id} onClick={() => setOpen(open === w.id ? null : w.id)}>
            <span><b>{w.name}</b><small>{[w.lat ? `Konum ${w.radius_m} m` : 'Konum yok', `${w.allowed_ips.length} IP`, `${w.wifi_bssids.length} Wi-Fi`].join(' · ')}</small></span>
            <span aria-hidden="true">{open === w.id ? '▴' : '▾'}</span>
          </button>
          {open === w.id && (
            <div className="wp__body">
              <div className="form-grid">
                <Field id={`n${w.id}`} label="Ad"><input id={`n${w.id}`} className="input" value={w.name} onChange={(ev) => setWp(w.id, { name: ev.target.value })} /></Field>
                <Field id={`a${w.id}`} label="Adres"><input id={`a${w.id}`} className="input" value={w.address} onChange={(ev) => setWp(w.id, { address: ev.target.value })} /></Field>
              </div>
              <Field id={`r${w.id}`} label={`Konum yarıçapı: ${w.radius_m} m`} hint={w.lat ? `Kayıtlı konum: ${w.lat.toFixed(4)}, ${w.lng.toFixed(4)}. Ofisteyken mobil uygulamadan güncellenir.` : 'Konum, ofisteyken mobil uygulamadan (İşyeri ve ağ ayarları) tek dokunuşla kaydedilir.'}>
                <input id={`r${w.id}`} type="range" min={50} max={1000} step={25} value={w.radius_m} onChange={(ev) => setWp(w.id, { radius_m: Number(ev.target.value) })} />
              </Field>
              <ListEditor label="Şirket IP adresleri" hint="Ofis internetinin dış IP'si veya aralığı (ör. 85.105.12.0/24)." items={w.allowed_ips}
                onChange={(v) => setWp(w.id, { allowed_ips: v })} validate={(x) => /^[\d.:a-fA-F]+(\/\d{1,3})?$/.test(x) ? '' : 'Geçerli bir IP veya CIDR girin'} />
              <ListEditor label="Wi-Fi erişim noktaları (BSSID)" hint="Telefonun MAC adresi değil, ofis modeminin kimliği. Mobil uygulamadan otomatik eklenir." items={w.wifi_bssids}
                onChange={(v) => setWp(w.id, { wifi_bssids: v })} validate={(x) => /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(x) ? '' : 'Biçim: aa:bb:cc:dd:ee:ff'} normalize={(x) => x.toLowerCase().replace(/-/g, ':')} />
              {a.workplaces.length > 1 && <button type="button" className="linkbtn" style={{ color: '#b42318' }} onClick={() => d.set('workplaces', a.workplaces.filter((x) => x.id !== w.id))}>Bu işyerini kaldır</button>}
            </div>
          )}
        </Card>
      ))}
      <button type="button" className="btn btn--lg" onClick={addWp}>+ İşyeri / şube ekle</button>
      <SaveBar d={d} sectionKey="attendance" what="İşyeri ve doğrulama ayarlarını güncelledi" validate={(x) => (x.workplaces.some((w) => !w.name.trim()) ? 'İşyeri adı boş olamaz' : '')} />
    </>
  );
}

function ListEditor({ label, hint, items, onChange, validate, normalize = (x) => x.trim() }) {
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  const add = (ev) => {
    ev.preventDefault();
    const x = normalize(v.trim());
    if (!x) return;
    const e = validate(x); if (e) return setErr(e);
    if (items.includes(x)) return setErr('Zaten listede');
    onChange([...items, x]); setV(''); setErr('');
  };
  return (
    <div className="field">
      <span className="label">{label}</span>
      <div className="chips">
        {items.map((x) => <span key={x} className="chip chip--x"><code>{x}</code><button type="button" aria-label={`${x} kaldır`} onClick={() => onChange(items.filter((y) => y !== x))}>×</button></span>)}
        {!items.length && <span className="muted small">Henüz eklenmedi</span>}
      </div>
      <form className="inline-form" onSubmit={add}>
        <input className="input" value={v} onChange={(ev) => { setV(ev.target.value); setErr(''); }} aria-label={`${label} ekle`} />
        <button type="submit" className="btn">Ekle</button>
      </form>
      {err ? <div className="warn-text">{err}</div> : <div className="field__hint">{hint}</div>}
    </div>
  );
}

// --------------------------------------------------------------------------- Tatil takvimi
export function Holidays() {
  const d = useDraft('holidays');
  const [year, setYear] = useState(() => (HOLIDAY_YEARS.includes(new Date().getFullYear()) ? new Date().getFullYear() : HOLIDAY_YEARS[0]));
  const [f, setF] = useState({ date: '', name: '', half_day: false });
  const list = useMemo(() => [
    ...publicHolidays(year).map((h) => ({ ...h, kind: 'public' })),
    ...d.draft.filter((h) => h.date.startsWith(String(year))).map((h) => ({ ...h, kind: 'company' })),
  ].sort((a, b) => a.date.localeCompare(b.date)), [year, d.draft]);
  const add = (ev) => {
    ev.preventDefault();
    if (!f.date || !f.name.trim()) return;
    d.setDraft([...d.draft, { id: 'h' + Date.now(), date: f.date, name: f.name.trim(), half_day: f.half_day }]);
    setF({ date: '', name: '', half_day: false });
  };
  const workdays = useSettings().work.workdays;
  const offWorkday = list.filter((h) => workdays.includes(((parseISO(h.date).getDay() + 6) % 7) + 1) && !h.half_day).length;
  return (
    <>
      <SectionHead title="Tatil takvimi">Tatil günlerinde hatırlatma gönderilmez ve puantajda “gelmedi” yazılmaz. Arife günleri yarım gündür.</SectionHead>
      <div className="year-tabs" role="tablist">
        {HOLIDAY_YEARS.map((y) => <button key={y} role="tab" aria-selected={y === year} className={y === year ? 'on' : ''} onClick={() => setYear(y)}>{y}</button>)}
        <span className="muted small">{offWorkday} tam gün iş gününe denk geliyor</span>
      </div>
      <Card>
        {list.map((h) => {
          const dt = parseISO(h.date);
          return (
            <div key={h.kind + h.date + h.name} className="hol">
              <div className="hol__date"><b>{dt.getDate()}</b><span>{MONTHS[dt.getMonth()]}</span></div>
              <div className="row__body">
                <div className="row__name">{h.name}</div>
                <div className="row__meta">{WEEKDAY[dt.getDay()]}{h.half_day ? ' · yarım gün' : ''}</div>
              </div>
              {h.kind === 'company' ? <>
                <Tag tone="warn">Şirkete özel</Tag>
                <button type="button" className="btn" onClick={() => d.setDraft(d.draft.filter((x) => x.id !== h.id))}>Kaldır</button>
              </> : <Tag>Resmi</Tag>}
            </div>
          );
        })}
      </Card>
      <Card title="Şirkete özel tatil ekle">
        <form className="inline-form inline-form--wrap" onSubmit={add}>
          <input type="date" className="input" value={f.date} onChange={(ev) => setF({ ...f, date: ev.target.value })} aria-label="Tarih" />
          <input className="input" placeholder="Ör. köprü günü, şirket yıl dönümü" value={f.name} onChange={(ev) => setF({ ...f, name: ev.target.value })} aria-label="Ad" style={{ flex: '2 1 220px' }} />
          <label className="check"><input type="checkbox" checked={f.half_day} onChange={(ev) => setF({ ...f, half_day: ev.target.checked })} /> Yarım gün</label>
          <button type="submit" className="btn btn--primary" disabled={!f.date || !f.name.trim()}>Ekle</button>
        </form>
        <p className="field__hint">Dini bayram tarihleri her yıl Diyanet takviminden eklenir; 2028 tarihleri Ocak 2028'de gelir.</p>
      </Card>
      <SaveBar d={d} sectionKey="holidays" what="Şirket tatillerini güncelledi" />
    </>
  );
}

// --------------------------------------------------------------------------- Roller ve yetkiler
const PERMS = [
  { label: 'Kendi giriş-çıkışını yapar, geçmişini görür', admin: true, hr: true, manager: true, employee: true },
  { label: 'Ekibinin günlük durumunu görür', admin: true, hr: true, manager: true, employee: false },
  { label: 'Doğrulanamayan kayıtları onaylar', admin: true, hr: true, manager: 'manager.review', employee: false },
  { label: 'Yeni cihaz taleplerini onaylar', admin: true, hr: true, manager: 'manager.devices', employee: false },
  { label: 'Ekibinin izin taleplerini onaylar / reddeder', admin: true, hr: true, manager: 'manager.leaves', employee: false, note: 'Kapalıysa talepler İK’ya düşer.' },
  { label: 'Puantajı Excel olarak indirir', admin: true, hr: true, manager: 'manager.report', employee: false },
  { label: 'Çalışan ekler, düzenler, davet kodu üretir', admin: true, hr: true, manager: 'manager.employees', employee: false },
  { label: 'Vize belgesi yükler ve siler', admin: true, hr: true, manager: 'manager.visa', employee: false, note: 'İçeriği yalnızca belgenin sahibi açar.' },
  { label: 'Şirket ayarlarını değiştirir', admin: true, hr: 'hr.settings', manager: false, employee: false },
  { label: 'Abonelik, yönetici atama, şirketi silme', admin: true, hr: false, manager: false, employee: false },
];
const COLS = [['admin', 'Yönetici'], ['hr', 'İK'], ['manager', 'Müdür'], ['employee', 'Çalışan']];
export function Roles() {
  const d = useDraft('roles');
  return (
    <>
      <SectionHead title="Roller ve yetkiler">Gri kutular sabittir. Açılıp kapanabilenler şirketinize göre ayarlanır. Müdürler yalnızca kendilerine bağlı çalışanlar için yetkilidir.</SectionHead>
      <Card style={{ padding: 0 }}>
        <div className="scroll">
          <table className="table perm">
            <thead><tr><th>Yetki</th>{COLS.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
            <tbody>
              {PERMS.map((p) => (
                <tr key={p.label}>
                  <td>{p.label}{p.note && <div className="row__meta">{p.note}</div>}</td>
                  {COLS.map(([k, l]) => {
                    const v = p[k];
                    if (typeof v === 'string') {
                      return <td key={k}><input type="checkbox" className="switch" aria-label={`${l}: ${p.label}`} checked={d.draft[v]} onChange={(ev) => d.set(v, ev.target.checked)} /></td>;
                    }
                    return <td key={k}><span className={'fixed ' + (v ? 'fixed--yes' : 'fixed--no')} aria-label={v ? 'Var (sabit)' : 'Yok (sabit)'}>{v ? '✓' : '–'}</span></td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <SaveBar d={d} sectionKey="roles" what="Rol yetkilerini güncelledi" />
    </>
  );
}

// --------------------------------------------------------------------------- Profil düzenleme izinleri
const PFIELDS = [
  ['phone', 'Telefon'], ['personal_email', 'Kişisel e-posta'], ['address', 'Adres'], ['emergency', 'Acil durum kişisi'],
  ['iban', 'IBAN (maaş hesabı)'], ['birth_date', 'Doğum tarihi'], ['photo', 'Profil fotoğrafı'],
  ['title', 'Unvan'], ['department', 'Birim'], ['hire_date', 'İşe giriş tarihi'],
];
const MODES = [['self', 'Çalışan değiştirir'], ['approval', 'Onaya gider'], ['hr', 'Yalnızca İK']];
export function ProfileFields() {
  const d = useDraft('profileFields');
  const count = (m) => Object.values(d.draft).filter((x) => x === m).length;
  return (
    <>
      <SectionHead title="Profil düzenleme izinleri">Çalışan bilgilerinin güncel kalması için hangilerini kendisinin değiştirebileceğini seçin. “Onaya gider” değişiklikleri İK onaylayana kadar eski değer geçerlidir.</SectionHead>
      <div className="pill-sum">{MODES.map(([m, l]) => <span key={m}><b>{count(m)}</b> {l.toLocaleLowerCase('tr')}</span>)}</div>
      <Card>
        {PFIELDS.map(([k, l]) => (
          <div key={k} className="pf-row">
            <span>{l}</span>
            <div className="seg seg--text" role="radiogroup" aria-label={l}>
              {MODES.map(([m, ml]) => (
                <button key={m} type="button" role="radio" aria-checked={d.draft[k] === m} className={d.draft[k] === m ? 'on' : ''} onClick={() => d.set(k, m)}>{ml}</button>
              ))}
            </div>
          </div>
        ))}
      </Card>
      <SaveBar d={d} sectionKey="profileFields" what="Profil düzenleme izinlerini güncelledi" />
    </>
  );
}

// --------------------------------------------------------------------------- Özel alanlar
const TYPES = { text: 'Metin', number: 'Sayı', date: 'Tarih', select: 'Seçenek listesi', yesno: 'Evet / Hayır' };
export function CustomFields() {
  const d = useDraft('customFields');
  const [f, setF] = useState({ label: '', type: 'text', options: '', visibility: 'hr', required: false });
  const [err, setErr] = useState('');
  const add = (ev) => {
    ev.preventDefault();
    if (!f.label.trim()) return setErr('Alan adı girin');
    const options = f.type === 'select' ? f.options.split(',').map((x) => x.trim()).filter(Boolean) : [];
    if (f.type === 'select' && options.length < 2) return setErr('En az iki seçenek girin (virgülle ayırın)');
    d.setDraft([...d.draft, { id: 'f' + Date.now(), label: f.label.trim(), type: f.type, options, visibility: f.visibility, required: f.required }]);
    setF({ label: '', type: 'text', options: '', visibility: 'hr', required: false }); setErr('');
  };
  const move = (i, dir) => { const a = [...d.draft]; [a[i], a[i + dir]] = [a[i + dir], a[i]]; d.setDraft(a); };
  return (
    <>
      <SectionHead title="Özel alanlar">Çalışan profilinde “Kişisel” sekmesinin altında görünür. Excel içe aktarmada sütun olarak da kullanılabilir.</SectionHead>
      <Card>
        {d.draft.length === 0 && <div className="muted small">Henüz özel alan yok.</div>}
        {d.draft.map((x, i) => (
          <div key={x.id} className="cf-row">
            <div className="cf-order">
              <button type="button" aria-label="Yukarı taşı" disabled={i === 0} onClick={() => move(i, -1)}>▴</button>
              <button type="button" aria-label="Aşağı taşı" disabled={i === d.draft.length - 1} onClick={() => move(i, 1)}>▾</button>
            </div>
            <div className="row__body">
              <div className="row__name">{x.label}{x.required && <span className="req"> *</span>}</div>
              <div className="row__meta">{TYPES[x.type]}{x.options.length ? `: ${x.options.join(', ')}` : ''} · {x.visibility === 'all' ? 'Çalışan görür ve doldurur' : 'Yalnızca İK görür'}</div>
            </div>
            <button type="button" className="btn" onClick={() => d.setDraft(d.draft.filter((y) => y.id !== x.id))}>Kaldır</button>
          </div>
        ))}
      </Card>
      <Card title="Yeni alan">
        <form onSubmit={add} className="stack-form">
          <div className="form-grid">
            <Field id="cfl" label="Alan adı"><input id="cfl" className="input" value={f.label} onChange={(ev) => setF({ ...f, label: ev.target.value })} placeholder="Ör. Kan grubu" /></Field>
            <Field id="cft" label="Tür"><select id="cft" className="input" value={f.type} onChange={(ev) => setF({ ...f, type: ev.target.value })}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          </div>
          {f.type === 'select' && <Field id="cfo" label="Seçenekler" hint="Virgülle ayırın."><input id="cfo" className="input" value={f.options} onChange={(ev) => setF({ ...f, options: ev.target.value })} placeholder="0 Rh+, A Rh+, B Rh+, AB Rh+" /></Field>}
          <div className="inline-form inline-form--wrap">
            <select className="input" aria-label="Kim görür" value={f.visibility} onChange={(ev) => setF({ ...f, visibility: ev.target.value })} style={{ flex: '1 1 220px' }}>
              <option value="hr">Yalnızca İK görür</option><option value="all">Çalışan görür ve doldurur</option>
            </select>
            <label className="check"><input type="checkbox" checked={f.required} onChange={(ev) => setF({ ...f, required: ev.target.checked })} /> Zorunlu</label>
            <button type="submit" className="btn btn--primary">Alanı ekle</button>
          </div>
          {err && <div className="warn-text">{err}</div>}
        </form>
      </Card>
      <SaveBar d={d} sectionKey="customFields" what="Özel alanları güncelledi" />
    </>
  );
}

// --------------------------------------------------------------------------- Bildirimler
export function Notifications() {
  const d = useDraft('notifications');
  const n = d.draft;
  const time = (k, on) => <input type="time" className="input time" value={n[k]} disabled={!n[on]} onChange={(ev) => d.set(k, ev.target.value)} aria-label="Saat" />;
  return (
    <>
      <SectionHead title="Bildirimler">Bildirimler sunucudan, gerçek duruma göre gönderilir: giriş yapmış olana sabah hatırlatması gitmez.</SectionHead>
      <div className="notif-layout">
        <div className="col">
          <Card title="Çalışanlara">
            <div className="toggle-time"><Toggle checked={n.morning_enabled} onChange={(v) => d.set('morning_enabled', v)} label="Sabah giriş hatırlatması" hint="O gün henüz giriş yapmayanlara, günde bir kez." />{time('morning_time', 'morning_enabled')}</div>
            <div className="toggle-time"><Toggle checked={n.evening_enabled} onChange={(v) => d.set('evening_enabled', v)} label="Akşam çıkış hatırlatması" hint="Hâlâ içeride görünenlere. Arife günlerinde 13:00'te." />{time('evening_time', 'evening_enabled')}</div>
            <div className="toggle-time"><Toggle checked={n.visa_expiry} onChange={(v) => d.set('visa_expiry', v)} label={<>Vize bitiş uyarısı <NewBadge /></>} hint="Çalışana ve İK'ya, vize bitmeden önce." />
              <div className="suffix"><input type="number" className="input time" min={7} max={120} value={n.visa_expiry_days} disabled={!n.visa_expiry} onChange={(ev) => d.set('visa_expiry_days', Number(ev.target.value))} aria-label="Kaç gün önce" /><span>gün önce</span></div></div>
          </Card>
          <Card title="Yöneticilere">
            <Toggle checked={n.manager_flagged} onChange={(v) => d.set('manager_flagged', v)} label="Doğrulanamayan giriş-çıkış" hint="Anında, onay yetkisi olanlara." />
            <Toggle checked={n.manager_devices} onChange={(v) => d.set('manager_devices', v)} label="Yeni cihaz talebi" />
            <div className="toggle-time"><Toggle checked={n.daily_summary} onChange={(v) => d.set('daily_summary', v)} label={<>Günlük ekip özeti <NewBadge /></>} hint="“3 kişi gelmedi, 1 kişi geç kaldı” gibi tek bildirim." />{time('daily_summary_time', 'daily_summary')}</div>
          </Card>
        </div>
        <div className="phone" aria-label="Bildirim önizlemesi">
          <div className="phone__time">{n.morning_enabled ? n.morning_time : '09:00'}</div>
          {n.morning_enabled && <Push title="Günaydın 👋" body="Bugün henüz işe giriş yapmadın. Ofisteysen tek dokunuşla giriş yap." />}
          {n.evening_enabled && <Push title="Çıkış yapmayı unutma" body="Mesai bitti; hâlâ içeride görünüyorsun. Çıkıyorsan çıkış kaydını yap." when={n.evening_time} />}
          {n.daily_summary && <Push title="Ekip özeti" body="Bugün 2 kişi gelmedi, 1 kişi geç kaldı. 1 kayıt onay bekliyor." when={n.daily_summary_time} />}
          {n.visa_expiry && <Push title="Vizenin bitmesine az kaldı" body={`ABD B1/B2 vizesinin bitmesine ${n.visa_expiry_days} gün var.`} when="10:00" />}
          {!n.morning_enabled && !n.evening_enabled && !n.daily_summary && !n.visa_expiry && <div className="phone__empty">Bildirim yok</div>}
        </div>
      </div>
      <SaveBar d={d} sectionKey="notifications" what="Bildirim ayarlarını güncelledi" />
    </>
  );
}
function Push({ title, body, when = 'şimdi' }) {
  return <div className="push"><div className="push__app"><span>RITA</span><span>{when}</span></div><b>{title}</b><p>{body}</p></div>;
}

// --------------------------------------------------------------------------- KVKK
export function Kvkk() {
  const d = useDraft('kvkk');
  const changed = d.draft.text !== d.saved.text;
  return (
    <>
      <SectionHead title="KVKK aydınlatma metni">Çalışanlar uygulamayı ilk açtığında bu metni onaylar; onaylamadan giriş-çıkış yapılamaz.</SectionHead>
      <Card>
        <div className="kv-head">
          <span>Sürüm <b>{d.saved.version}</b>{d.saved.updated_at ? ` · ${new Date(d.saved.updated_at).toLocaleDateString('tr-TR')} tarihinde güncellendi` : ''}</span>
          <span className="muted small">{d.draft.text.length} karakter</span>
        </div>
        <textarea className="input" rows={12} value={d.draft.text} onChange={(ev) => d.set('text', ev.target.value)} aria-label="Aydınlatma metni" />
        {changed && <p className="warn-text">Kaydedince sürüm {d.saved.version + 1} olur ve <b>tüm çalışanlardan yeniden onay istenir</b>. Onaylayana kadar giriş-çıkış yapamazlar.</p>}
        <p className="field__hint">Metni bir hukukçuya kontrol ettirmeniz önerilir. Rita veri işleyen, şirketiniz veri sorumlusudur.</p>
      </Card>
      <SaveBar d={{ ...d, draft: { ...d.draft, version: changed ? d.saved.version + 1 : d.saved.version, updated_at: changed ? Date.now() : d.saved.updated_at }, dirty: changed }}
        sectionKey="kvkk" what="KVKK metnini güncelledi (yeni sürüm)" validate={(x) => (x.text.trim().length < 100 ? 'Metin çok kısa' : '')} />
    </>
  );
}

// --------------------------------------------------------------------------- Denetim kaydı
const KINDS = { '': 'Tüm işlemler', attendance: 'Giriş-çıkış', leave: 'İzin', employee: 'Çalışan', device: 'Cihaz', document: 'Belge', settings: 'Ayarlar' };
export function Audit() {
  const all = useAudit();
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const list = all.filter((a) => (!kind || a.kind === kind) && (!q || `${a.user} ${a.action} ${a.target}`.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr'))));
  return (
    <>
      <SectionHead title="Denetim kaydı">Yöneticilerin yaptığı her değişiklik silinemez biçimde kaydedilir. KVKK denetimlerinde ve anlaşmazlıklarda kullanılır.</SectionHead>
      <div className="inline-form inline-form--wrap">
        <input className="input" type="search" placeholder="Kişi veya işlem ara" value={q} onChange={(ev) => setQ(ev.target.value)} style={{ flex: '2 1 220px' }} aria-label="Ara" />
        <select className="input" value={kind} onChange={(ev) => setKind(ev.target.value)} style={{ flex: '1 1 160px' }} aria-label="İşlem türü">
          {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <Card style={{ padding: 0 }}>
        <table className="table stack">
          <thead><tr><th>Zaman</th><th>Kim</th><th>İşlem</th><th>Ayrıntı</th></tr></thead>
          <tbody>
            {list.map((a) => (
              <tr key={a.id} style={{ cursor: 'default' }}>
                <td data-l="Zaman" className="nowrap">{new Date(a.at).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                <td data-l="Kim">{a.user}</td>
                <td data-l="İşlem">{a.action}</td>
                <td data-l="Ayrıntı" className="muted">{a.target}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <div className="muted small" style={{ padding: 20 }}>Eşleşen kayıt yok.</div>}
      </Card>
    </>
  );
}

// --------------------------------------------------------------------------- Veri aktarımı
const TEMPLATE = ['Ad Soyad', 'E-posta', 'Unvan', 'Birim', 'Telefon', 'İşe giriş tarihi', 'Yöneticisi'];
export function DataTransfer() {
  const [msg, setMsg] = useState('');
  const custom = useSettings().customFields.map((f) => f.label);
  const copy = async () => {
    try { await navigator.clipboard.writeText([...TEMPLATE, ...custom].join('\t')); setMsg("Başlıklar kopyalandı. Excel'de A1 hücresine yapıştırın."); }
    catch { setMsg('Tarayıcı panoya kopyalamaya izin vermedi.'); }
  };
  return (
    <>
      <SectionHead title="Veri aktarımı">Başka bir sistemden geçerken çalışanlarınızı tek seferde aktarın.</SectionHead>
      <div className="set-grid">
        <Card title="Excel'den içe aktar">
          <p className="small muted">1. Şablon başlıklarını kopyalayıp Excel'e yapıştırın. 2. Çalışanları doldurun. 3. Satırları kopyalayıp Çalışanlar → Toplu İşlemler'e yapıştırın.</p>
          <div className="chips" style={{ margin: '10px 0' }}>{[...TEMPLATE, ...custom].map((x) => <span key={x} className="chip">{x}</span>)}</div>
          <div className="inline-form inline-form--wrap">
            <button type="button" className="btn" onClick={copy}>Şablon başlıklarını kopyala</button>
            <Link to="/calisanlar" className="btn btn--primary">Çalışanlara git</Link>
          </div>
          {msg && <p className="field__hint" role="status">{msg}</p>}
        </Card>
        <Card title="Kolay İK'dan geçiş">
          <p className="small muted">Çalışanlar, özlük bilgileri, eğitim, tüm izin geçmişi ve devreden yıllık izin bakiyeleri tek dosyayla aktarılır.</p>
          <Link to="/ayarlar/kolayik" className="btn btn--primary" style={{ marginTop: 10 }}>Kolay İK'dan aktar</Link>
        </Card>
        <Card title="Dışa aktar">
          <p className="small muted">Aylık puantaj Raporlar'dan Excel olarak alınır. Tüm şirket verisinin (çalışanlar, giriş-çıkışlar, ayarlar) arşivi KVKK'daki veri taşınabilirliği hakkı için hazırlanır.</p>
          <button type="button" className="btn" disabled title="Önizlemede kapalı" style={{ marginTop: 10 }}>Tüm veriyi arşivle (ZIP)</button>
        </Card>
      </div>
    </>
  );
}
