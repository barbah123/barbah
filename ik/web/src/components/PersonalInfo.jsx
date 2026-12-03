// Çalışan kartı → Kişisel sekmesi: özlük doluluk oranı ve bölüm kartları (vatandaşlık, eğitim, aile, adres, banka,
// iletişim, acil durum). Her kart kendi içinde düzenlenir; yalnızca değişen alanlar gönderilir.
// Kimlik no, engel derecesi, hesap no ve IBAN maskeli gelir; "göster" sunucudan açar ve denetim kaydına yazılır.
import { useEffect, useState } from 'react';
import { Card, Progress } from './ui';
import { LIVE } from '../data/api';
import { updateEmployee } from '../data/store';
import {
  ACCOUNT, addEducation, deleteEducation, DISABILITY, EDU_LEVEL, EDU_STATUS, fetchProfile, fmtIban, GENDER, MARITAL, MILITARY,
  revealField, saveProfile, SECRET, updateEducation, validIban, validTCKN,
} from '../data/profile';

const COUNTRIES = ['Türkiye', 'Almanya', 'Azerbaycan', 'Bulgaristan', 'Gürcistan', 'Hollanda', 'İngiltere', 'İran', 'Irak', 'Kazakistan', 'KKTC', 'Özbekistan', 'Rusya', 'Suriye', 'Türkmenistan', 'Ukrayna'];
/** Doğum tarihi için en geç seçilebilir gün: bugünden 14 yıl önce. */
const minus14 = () => { const d = new Date(); d.setFullYear(d.getFullYear() - 14); return d.toISOString().slice(0, 10); };
const label = (map, v) => (v === null || v === undefined || v === '' ? null : map ? map[v] ?? v : v);

/** Bölümler: alan, etiket, giriş türü. src: 'emp' → çalışan kaydındaki alan (doğum tarihi). */
const SECTIONS = [
  { key: 'vatandaslik', title: 'Vatandaşlık', fields: [
    { k: 'birth_date', l: 'Doğum tarihi', type: 'date', src: 'emp' },
    { k: 'gender', l: 'Cinsiyet', map: GENDER },
    { k: 'disability', l: 'Engel derecesi', map: DISABILITY },
    { k: 'nationality', l: 'Uyruğu', list: 'countries' },
    { k: 'national_id', l: 'Kimlik numarası', inputMode: 'numeric', ph: '11 haneli T.C. kimlik no' },
    { k: 'military_status', l: 'Askerlik durumu', map: MILITARY, when: (v) => v.gender === 'erkek' },
  ] },
  { key: 'aile', title: 'Aile', fields: [
    { k: 'marital_status', l: 'Medeni hal', map: MARITAL },
    { k: 'children_count', l: 'Çocuk sayısı', type: 'number' },
  ] },
  { key: 'adres', title: 'Adres', fields: [
    { k: 'address_line1', l: 'Adres', wide: true, copy: true },
    { k: 'address_line2', l: 'Adres (devam)', wide: true },
    { k: 'city', l: 'Şehir' },
    { k: 'country', l: 'Ülke', list: 'countries' },
    { k: 'postal_code', l: 'Posta kodu', inputMode: 'numeric' },
    { k: 'home_phone', l: 'Ev telefonu', type: 'tel', copy: true },
  ] },
  { key: 'banka', title: 'Banka hesabı', fields: [
    { k: 'bank_name', l: 'Banka adı' },
    { k: 'account_type', l: 'Hesap tipi', map: ACCOUNT },
    { k: 'account_no', l: 'Hesap numarası', inputMode: 'numeric' },
    { k: 'iban', l: 'IBAN', ph: 'TR00 0000 0000 0000 0000 0000 00', wide: true },
  ] },
  { key: 'iletisim', title: 'İletişim', fields: [
    { k: 'personal_email', l: 'E-posta (kişisel)', type: 'email', hide: true },
    { k: 'personal_phone', l: 'Telefon (kişisel)', type: 'tel', hide: true },
  ] },
  { key: 'acil', title: 'Acil durum', fields: [
    { k: 'emergency_name', l: 'Adı soyadı' },
    { k: 'emergency_phone', l: 'Telefon', type: 'tel', copy: true },
    { k: 'emergency_relation', l: 'Yakınlık derecesi', ph: 'Ör. Anne, Eş, Kardeş' },
  ] },
];

function useCopy() {
  const [copied, setCopied] = useState('');
  const copy = async (key, text) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(''), 1500); } catch { /* izin yok */ }
  };
  return [copied, copy];
}

const Eye = ({ open }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />{open ? <circle cx="12" cy="12" r="3" /> : <path d="M4 4l16 16" />}
  </svg>
);
const CopyIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>
);

/** Görüntüleme satırı: değer, gizle/göster ve kopyala. */
function Field({ f, value, shown, onToggle, copied, onCopy, busy }) {
  const secret = SECRET.includes(f.k);
  const hidden = (f.hide && !shown) || (secret && !shown);
  let text = f.map ? label(f.map, value) : value;
  if (f.k === 'iban' && shown) text = fmtIban(text);
  if (f.type === 'date' && value) text = new Date(`${value}T12:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  if (f.hide && !shown && text) text = '•'.repeat(8);
  if (f.k === 'children_count' && value === 0) text = '0';
  const empty = text === null || text === undefined || text === '';
  return (
    <div className={'pi__row' + (f.wide ? ' pi__row--wide' : '')}>
      <div className="pi__label">{f.l}</div>
      <div className="pi__val">
        <span className={empty ? 'muted' : secret && !shown ? 'tnum pi__masked' : 'tnum'}>{empty ? '—' : text}</span>
        {!empty && (secret || f.hide) && (
          <button type="button" className="pi__icon" disabled={busy} aria-label={hidden ? `${f.l} göster` : `${f.l} gizle`} title={hidden ? 'Göster' : 'Gizle'} onClick={onToggle}><Eye open={!hidden} /></button>
        )}
        {!empty && !hidden && (secret || f.hide || f.copy) && f.k !== 'disability' && (
          <button type="button" className="pi__icon" aria-label={`${f.l} kopyala`} title={copied ? 'Kopyalandı' : 'Kopyala'} onClick={() => onCopy(f.k, f.k === 'iban' ? String(value).replace(/\s/g, '') : String(text))}>
            {copied ? '✓' : <CopyIcon />}
          </button>
        )}
      </div>
    </div>
  );
}

/** Kart içi düzenleme formu. Hassas alanlar boş gelir: yazılırsa değişir, boş bırakılırsa korunur. */
function SectionForm({ sec, values, employee, onSave, onCancel, editable }) {
  const fields = sec.fields.filter((f) => editable(f) && (!f.when || f.when(values)));
  const init = Object.fromEntries(fields.map((f) => [f.k, SECRET.includes(f.k) && f.k !== 'disability' ? '' : (values[f.k] ?? '')]));
  const [v, setV] = useState(init);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const foreign = (v.nationality ?? values.nationality) && (v.nationality ?? values.nationality) !== 'Türkiye';

  const submit = async (e) => {
    e.preventDefault();
    const patch = {};
    for (const f of fields) {
      const nv = typeof v[f.k] === 'string' ? v[f.k].trim() : v[f.k];
      if (SECRET.includes(f.k) && f.k !== 'disability') { if (nv) patch[f.k] = nv; continue; }
      if (String(nv ?? '') !== String(init[f.k] ?? '')) patch[f.k] = nv === '' ? null : nv;
    }
    if (patch.national_id && !foreign && !validTCKN(patch.national_id)) return setErr('T.C. kimlik numarası geçerli değil (11 hane, sağlama tutmuyor).');
    if (patch.iban && !validIban(patch.iban)) return setErr('IBAN geçerli değil. TR ile başlayan 26 karakter olmalı.');
    if (!Object.keys(patch).length) return onCancel();
    setBusy(true); setErr('');
    try {
      const emp = {};
      if ('birth_date' in patch) { emp.birth_date = patch.birth_date; delete patch.birth_date; }
      if (patch.national_id && v.nationality === undefined && values.nationality) patch.nationality = values.nationality;
      if (Object.keys(emp).length) await updateEmployee(employee.id, emp);
      await onSave(patch);
    } catch (x) { setErr(x.message); setBusy(false); }
  };

  return (
    <form className="pi__form" onSubmit={submit}>
      <div className="pi__grid">
        {fields.map((f) => {
          const id = `pi-${f.k}`;
          const secret = SECRET.includes(f.k) && f.k !== 'disability';
          return (
            <div key={f.k} className={f.wide ? 'pi__row--wide' : ''}>
              <label className="label" htmlFor={id}>{f.l}</label>
              {f.map ? (
                <select id={id} className="input" value={v[f.k] ?? ''} onChange={set(f.k)}>
                  <option value="">Seçilmedi</option>
                  {Object.entries(f.map).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                </select>
              ) : (
                <input id={id} className="input" type={f.type ?? 'text'} inputMode={f.inputMode} list={f.list ? 'pi-countries' : undefined}
                  min={f.type === 'number' ? 0 : f.type === 'date' ? '1930-01-01' : undefined} max={f.type === 'number' ? 20 : f.type === 'date' ? minus14() : undefined} autoComplete="off"
                  placeholder={secret && values[f.k] ? `Kayıtlı (${values[f.k].slice(-4)}). Değiştirmek için yazın` : f.k === 'national_id' && foreign ? 'Yabancı kimlik / pasaport no' : f.ph}
                  value={v[f.k] ?? ''} onChange={set(f.k)} />
              )}
            </div>
          );
        })}
      </div>
      <datalist id="pi-countries">{COUNTRIES.map((c) => <option key={c} value={c} />)}</datalist>
      {err && <div className="warn-text" role="alert">{err}</div>}
      <div className="pi__foot">
        <button type="button" className="btn" onClick={onCancel}>Vazgeç</button>
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
      </div>
    </form>
  );
}

function Section({ sec, values, data, employee, editing, setEditing, onSaved, shown, toggle, copied, copy, revealing }) {
  const can = (f) => data.editable.includes('*') || data.editable.includes(f.src === 'emp' ? '__emp' : f.k) || (f.src === 'emp' && data.access === 'full');
  const anyEditable = sec.fields.some(can);
  const visible = sec.fields.filter((f) => !f.when || f.when(values) || values[f.k]);
  const text = visible.map((f) => {
    const raw = values[f.k];
    const t = f.map ? label(f.map, raw) : f.k === 'iban' && shown[f.k] ? fmtIban(raw) : raw;
    return t === null || t === undefined || t === '' || (SECRET.includes(f.k) && !shown[f.k]) || (f.hide && !shown[f.k]) ? null : `${f.l}: ${t}`;
  }).filter(Boolean).join('\n');
  return (
    <Card className="pi__card" title={sec.title} action={(
      <div className="pi__actions">
        {text && editing !== sec.key && <button type="button" className="pi__icon" title={copied === sec.key ? 'Kopyalandı' : 'Bölümü kopyala'} aria-label={`${sec.title} bölümünü kopyala`} onClick={() => copy(sec.key, text)}>{copied === sec.key ? '✓' : <CopyIcon />}</button>}
        {anyEditable && editing !== sec.key && <button type="button" className="linkbtn small" onClick={() => setEditing(sec.key)}>Düzenle</button>}
      </div>
    )}>
      {editing === sec.key ? (
        <SectionForm sec={sec} values={values} employee={employee} editable={can} onCancel={() => setEditing(null)}
          onSave={async (patch) => { await onSaved(patch); setEditing(null); }} />
      ) : (
        <div className="pi__grid">
          {visible.map((f) => (
            <Field key={f.k} f={f} value={values[f.k]} shown={!!shown[f.k]} busy={revealing === f.k} copied={copied === f.k} onCopy={copy} onToggle={() => toggle(f)} />
          ))}
        </div>
      )}
    </Card>
  );
}

function Education({ data, employee, onChange }) {
  const [form, setForm] = useState(null); // null | {} yeni | {id,...} düzenle
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const canEdit = data.access === 'full';
  const s = data.summary ?? {};
  const set = (k) => (e) => setForm((x) => ({ ...x, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    if (!form.school?.trim()) return setErr('Okul adını yazın.');
    setBusy(true); setErr('');
    const body = { level: form.level, status: form.status, school: form.school.trim(), department: form.department?.trim() || null, start_year: form.start_year || null, end_year: form.end_year || null };
    try {
      onChange(await (form.id ? updateEducation(employee.id, form.id, body) : addEducation(employee.id, body)));
      setForm(null);
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const remove = async (row) => {
    if (!window.confirm(`${row.school} kaydı silinsin mi?`)) return;
    try { onChange(await deleteEducation(employee.id, row.id)); } catch (x) { setErr(x.message); }
  };

  return (
    <Card className="pi__card" title="Eğitim" action={canEdit && !form && <button type="button" className="linkbtn small" onClick={() => { setErr(''); setForm({ level: 'lisans', status: 'mezun' }); }}>+ Ekle</button>}>
      <div className="pi__grid">
        <div className="pi__row"><div className="pi__label">Eğitim durumu</div><div className="pi__val">{label(EDU_STATUS, s.status) ?? <span className="muted">—</span>}</div></div>
        <div className="pi__row"><div className="pi__label">En yüksek tamamlanan seviye</div><div className="pi__val">{label(EDU_LEVEL, s.highest_level) ?? <span className="muted">—</span>}</div></div>
        <div className="pi__row"><div className="pi__label">Son eğitim kurumu</div><div className="pi__val">{s.last_school ?? <span className="muted">—</span>}</div></div>
        <div className="pi__row"><div className="pi__label">Bölüm</div><div className="pi__val">{s.last_department ?? <span className="muted">—</span>}</div></div>
      </div>
      {data.education.length > 0 && (
        <ul className="pi__edu">
          {data.education.map((r) => (
            <li key={r.id}>
              <div>
                <b>{r.school}</b>
                <div className="row__meta">{[EDU_LEVEL[r.level], r.department, EDU_STATUS[r.status], [r.start_year, r.end_year].filter(Boolean).join('–')].filter(Boolean).join(' · ')}</div>
              </div>
              {canEdit && (
                <span className="pi__actions">
                  <button type="button" className="linkbtn small" onClick={() => { setErr(''); setForm({ ...r }); }}>Düzenle</button>
                  <button type="button" className="linkbtn small danger" onClick={() => remove(r)}>Sil</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {form && (
        <form className="pi__form" onSubmit={submit}>
          <div className="pi__grid">
            <div><label className="label" htmlFor="edu-l">Seviye</label>
              <select id="edu-l" className="input" value={form.level} onChange={set('level')}>{Object.entries(EDU_LEVEL).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
            <div><label className="label" htmlFor="edu-s">Durum</label>
              <select id="edu-s" className="input" value={form.status} onChange={set('status')}>{Object.entries(EDU_STATUS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
            <div className="pi__row--wide"><label className="label" htmlFor="edu-sc">Okul / kurum</label><input id="edu-sc" className="input" value={form.school ?? ''} onChange={set('school')} autoFocus /></div>
            <div className="pi__row--wide"><label className="label" htmlFor="edu-d">Bölüm</label><input id="edu-d" className="input" value={form.department ?? ''} onChange={set('department')} /></div>
            <div><label className="label" htmlFor="edu-sy">Başlangıç yılı</label><input id="edu-sy" className="input" type="number" min="1940" max="2100" value={form.start_year ?? ''} onChange={set('start_year')} /></div>
            <div><label className="label" htmlFor="edu-ey">{form.status === 'devam' ? 'Beklenen mezuniyet' : 'Bitiş yılı'}</label><input id="edu-ey" className="input" type="number" min="1940" max="2100" value={form.end_year ?? ''} onChange={set('end_year')} /></div>
          </div>
          {err && <div className="warn-text" role="alert">{err}</div>}
          <div className="pi__foot">
            <button type="button" className="btn" onClick={() => setForm(null)}>Vazgeç</button>
            <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Kaydediliyor…' : form.id ? 'Kaydet' : 'Ekle'}</button>
          </div>
        </form>
      )}
      {!form && err && <div className="warn-text" role="alert">{err}</div>}
    </Card>
  );
}

/** Özlük doluluk oranı kartı (yan sütunda da kullanılır). */
export function Completion({ completion, onPick }) {
  const [open, setOpen] = useState(false);
  if (!completion) return null;
  const { percent, done, total, missing } = completion;
  return (
    <Card className="pi__done" title="Özlük doluluk oranı">
      <div className="pi__pct"><b>%{percent}</b><span className="muted small">{done} / {total} alan</span></div>
      <Progress value={done} max={total} />
      <div className="pi__counts">
        <div><span className="muted small">Tamamlanan</span><b className="tnum">{done}</b></div>
        <div><span className="muted small">Kalan</span><b className="tnum">{missing.length}</b></div>
      </div>
      {missing.length > 0 && (
        <>
          <button type="button" className="linkbtn small" aria-expanded={open} onClick={() => setOpen((x) => !x)}>{open ? 'Eksikleri gizle' : 'Eksik alanları göster'}</button>
          {open && <ul className="pi__missing">{missing.map((m) => <li key={m.key}>{onPick ? <button type="button" className="linkbtn small" onClick={() => onPick(m.key)}>{m.label}</button> : m.label}</li>)}</ul>}
        </>
      )}
    </Card>
  );
}

/** Eksik alanın bulunduğu bölüm (doluluk kartından tıklayınca açmak için). */
const sectionOf = (key) => (key === 'education' ? 'egitim' : SECTIONS.find((s) => s.fields.some((f) => f.k === key))?.key ?? null);

export default function PersonalInfo({ employee, onCompletion }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [editing, setEditing] = useState(null);
  const [shown, setShown] = useState({});
  const [plain, setPlain] = useState({}); // açılmış hassas değerler
  const [revealing, setRevealing] = useState(null);
  const [copied, copy] = useCopy();

  useEffect(() => {
    let live = true;
    setData(null); setShown({}); setPlain({}); setEditing(null); setErr('');
    fetchProfile(employee.id).then((d) => live && setData(d), (x) => live && setErr(x.message));
    return () => { live = false; };
  }, [employee.id]);
  useEffect(() => { onCompletion?.(data?.completion ?? null); }, [data, onCompletion]);

  if (err) return <Card title="Kişisel bilgiler"><div className="warn-text" role="alert">{err}</div></Card>;
  if (!data) return <Card title="Kişisel bilgiler"><div className="muted small">Yükleniyor…</div></Card>;

  // Açılmış hassas değer yalnızca "göster" açıkken kullanılır; gizlenince sunucunun maskeli değeri görünür.
  const values = { ...data.profile, ...Object.fromEntries(Object.entries(plain).filter(([k]) => shown[k])), birth_date: employee.birthISO || null };
  const toggle = async (f) => {
    if (shown[f.k]) return setShown((x) => ({ ...x, [f.k]: false }));
    if (SECRET.includes(f.k) && plain[f.k] === undefined) {
      setRevealing(f.k);
      try { const v = await revealField(employee.id, f.k); setPlain((x) => ({ ...x, [f.k]: v })); } catch (x) { setErr(x.message); }
      setRevealing(null);
    }
    setShown((x) => ({ ...x, [f.k]: true }));
  };
  const saved = async (patch) => {
    const d = Object.keys(patch).length ? await saveProfile(employee.id, patch) : await fetchProfile(employee.id);
    setPlain({}); setShown({});
    setData(d);
  };
  const sectionProps = { values, data, employee, editing, setEditing, onSaved: saved, shown, toggle, copied, copy, revealing };
  const order = data.access === 'limited' ? SECTIONS.filter((s) => s.key === 'iletisim' || s.key === 'acil') : SECTIONS;

  return (
    <div className="pi">
      {data.access === 'limited' && <div className="muted small">Ekibinizdeki çalışanın yalnızca iletişim ve acil durum bilgilerini görebilirsiniz.</div>}
      {data.access !== 'limited' && <Completion completion={data.completion} onPick={(k) => { const s = sectionOf(k); if (s && s !== 'egitim') setEditing(s); document.getElementById(`pi-sec-${s}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }} />}
      {order.map((sec) => (
        <div key={sec.key} id={`pi-sec-${sec.key}`}>
          <Section sec={sec} {...sectionProps} />
          {sec.key === 'vatandaslik' && <div id="pi-sec-egitim" style={{ marginTop: 'var(--space-4, 16px)' }}><Education data={data} employee={employee} onChange={setData} /></div>}
        </div>
      ))}
      <p className="muted small">
        Kimlik numarası, engel derecesi, hesap numarası ve IBAN şifreli saklanır; {LIVE ? 'görüntülendiğinde denetim kaydına yazılır' : 'canlı sistemde görüntüleme denetim kaydına yazılır'}.
        Engel derecesi KVKK'ya göre özel nitelikli kişisel veridir.
      </p>
    </div>
  );
}
