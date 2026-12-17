import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Face, Tag } from '../components/ui';
import { roleLabels } from '../data/mock';
import { BulkInvite, canInvite } from '../components/Invite';
import { LIVE, useAuth } from '../data/api';
import { addEmployee, departmentNames, formatDate, matches, useEmployees } from '../data/store';

const VIEWS = [
  { id: 'grid', label: 'Kart görünümü', icon: <svg viewBox="0 0 20 20"><g fill="currentColor"><rect x="2" y="2" width="7" height="7" rx="1.5" /><rect x="11" y="2" width="7" height="7" rx="1.5" /><rect x="2" y="11" width="7" height="7" rx="1.5" /><rect x="11" y="11" width="7" height="7" rx="1.5" /></g></svg> },
  { id: 'list', label: 'Liste görünümü', icon: <svg viewBox="0 0 20 20"><g fill="currentColor"><rect x="2" y="3" width="16" height="2.4" rx="1.2" /><rect x="2" y="8.8" width="16" height="2.4" rx="1.2" /><rect x="2" y="14.6" width="16" height="2.4" rx="1.2" /></g></svg> },
  { id: 'org', label: 'Organizasyon şeması', icon: <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="7" y="2" width="6" height="4.5" rx="1" /><rect x="1.5" y="13.5" width="6" height="4.5" rx="1" /><rect x="12.5" y="13.5" width="6" height="4.5" rx="1" /><path d="M10 6.5v3.5M4.5 13.5V10h11v3.5" /></svg> },
];

export default function Employees() {
  const all = useEmployees();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('');
  const [status, setStatus] = useState('active');
  const [view, setView] = useState(() => { try { return localStorage.getItem('rita.empView') || 'grid'; } catch { return 'grid'; } });
  const [menu, setMenu] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [bulkInv, setBulkInv] = useState(false);
  const { me } = useAuth();
  const [toast, setToast] = useState('');
  useEffect(() => { try { localStorage.setItem('rita.empView', view); } catch {} }, [view]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2500); return () => clearTimeout(t); }, [toast]);

  const count = (st) => all.filter((e) => !st || e.status === st).length;
  const list = useMemo(() => all
    .filter((e) => !dept || e.department === dept)
    .filter((e) => !status || e.status === status)
    .filter((e) => !q || matches(q, [e.name, e.email, e.title, e.department, e.office, e.sicil]))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr')), [all, q, dept, status]);
  const filtered = q || dept;
  const reset = () => { setQ(''); setDept(''); setStatus(''); };
  const open = (e) => nav(`/calisanlar/${e.id}`);

  const copyList = async () => {
    setMenu(false);
    const rows = [['Ad Soyad', 'E-posta', 'Unvan', 'Birim', 'Yöneticisi', 'İşe giriş', 'Durum'],
      ...list.map((e) => [e.name, e.email, e.title, e.department, e.manager, formatDate(e.startISO), e.status === 'invited' ? 'Davet bekliyor' : e.status === 'passive' ? 'Ayrıldı' : 'Aktif'])];
    try { await navigator.clipboard.writeText(rows.map((r) => r.join('\t')).join('\n')); setToast(`${list.length} çalışan kopyalandı. Excel'e yapıştırabilirsiniz.`); }
    catch { setToast('Tarayıcı panoya kopyalamaya izin vermedi.'); }
  };

  return (
    <>
      <header className="emp-head">
        <h1 className="page-title">{count('active')} Çalışan</h1>
        <div className="emp-head__actions">
          <div className="menu-wrap">
            <button type="button" className="btn btn--lg" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>Toplu İşlemler ▾</button>
            {menu && (
              <div className="menu" role="menu" onMouseLeave={() => setMenu(false)}>
                <button role="menuitem" onClick={() => { setMenu(false); setBulk(true); }}>Excel'den toplu çalışan ekle</button>
                {(!LIVE || canInvite(me)) && <button role="menuitem" onClick={() => { setMenu(false); setBulkInv(true); }}>Davet bekleyenlere kod üret ({count('invited')})</button>}
                <button role="menuitem" onClick={copyList}>Görünen listeyi kopyala (Excel için)</button>
              </div>
            )}
          </div>
          <Link to="/calisanlar/yeni" className="btn btn--primary btn--lg">Yeni Çalışan Ekle</Link>
        </div>
      </header>

      <section className="emp-tools">
        <label className="searchbox">
          <input type="search" name="employee-search" autoComplete="off" aria-label="Çalışan ara"
            placeholder="Ara: ad, unvan, birim, sicil" value={q} onChange={(ev) => setQ(ev.target.value)} />
          <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M13 13l4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        </label>
        <div className="emp-tools__right">
          <select className="input" aria-label="Durum" value={status} onChange={(ev) => setStatus(ev.target.value)}>
            <option value="active">Aktif çalışanlar ({count('active')})</option>
            <option value="invited">Davet bekleyenler ({count('invited')})</option>
            {count('passive') > 0 && <option value="passive">Ayrılanlar ({count('passive')})</option>}
            <option value="">Tümü ({count('')})</option>
          </select>
          <select className="input" aria-label="Birim" value={dept} onChange={(ev) => setDept(ev.target.value)}>
            <option value="">Tüm birimler</option>
            {departmentNames().map((d) => <option key={d}>{d}</option>)}
          </select>
          <div className="seg" role="group" aria-label="Görünüm">
            {VIEWS.map((v) => (
              <button key={v.id} type="button" title={v.label} aria-label={v.label} aria-pressed={view === v.id}
                className={view === v.id ? 'on' : ''} onClick={() => setView(v.id)}>{v.icon}</button>
            ))}
          </div>
        </div>
      </section>

      {filtered && (
        <div className="muted small">{list.length} sonuç · <button type="button" className="linkbtn" onClick={reset}>Filtreleri temizle</button></div>
      )}

      {list.length === 0 ? (
        <div className="card muted" style={{ textAlign: 'center', padding: 40 }}>
          Bu filtrelere uyan çalışan yok. <button type="button" className="linkbtn" onClick={reset}>Tümünü göster</button>
        </div>
      ) : view === 'grid' ? (
        <section className="emp-grid">
          {list.map((e) => (
            <Link key={e.id} to={`/calisanlar/${e.id}`} className="emp-card">
              {e.status === 'invited' && <span className="emp-card__flag"><Tag tone="warn">Davet bekliyor</Tag></span>}
              <Face name={e.name} />
              <div className="emp-card__name">{e.name}</div>
              <div className="emp-card__title">{e.title}</div>
              <div className="emp-card__meta">{e.email !== '—' ? e.email : ''}</div>
              {e.phone && e.phone !== '—' && <div className="emp-card__meta">{e.phone}</div>}
              <div className="emp-card__foot">
                <span className="chip">{e.department}</span>
                {e.role !== 'employee' && roleLabels[e.role] !== e.department && <span className="chip chip--role">{roleLabels[e.role]}</span>}
              </div>
            </Link>
          ))}
        </section>
      ) : view === 'list' ? (
        <section className="card" style={{ padding: 0 }}>
          <table className="table stack">
            <thead><tr><th>Çalışan</th><th>Unvan</th><th>Birim</th><th>Yöneticisi</th><th>İşe giriş</th><th>Rol</th><th>Durum</th></tr></thead>
            <tbody>
              {list.map((e) => (
                <tr key={e.id} tabIndex={0} onClick={() => open(e)} onKeyDown={(ev) => ev.key === 'Enter' && open(e)}>
                  <td><div className="person"><Face name={e.name} size={36} /><div style={{ minWidth: 0 }}>
                    <div className="row__name">{e.name}</div><div className="row__meta">{e.email} · Sicil {e.sicil}</div></div></div></td>
                  <td data-l="Unvan">{e.title}</td>
                  <td data-l="Birim">{e.department}<div className="row__meta">{e.office}</div></td>
                  <td data-l="Yöneticisi">{e.manager}</td>
                  <td data-l="İşe giriş" className="nowrap">{formatDate(e.startISO)}</td>
                  <td data-l="Rol">{roleLabels[e.role] ?? '—'}</td>
                  <td data-l="Durum">{e.status === 'invited' ? <Tag tone="warn">Davet bekliyor</Tag> : e.status === 'passive' ? <Tag tone="danger">Ayrıldı</Tag> : <Tag>Aktif</Tag>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <OrgChart people={list} />
      )}

      {bulk && <BulkAdd onClose={() => setBulk(false)} onDone={(n) => { setBulk(false); setStatus('invited'); setToast(`${n} çalışan eklendi, davet kodları oluşturuldu.`); }} />}
      {bulkInv && <BulkInvite people={all.filter((e) => e.status === 'invited' && (!dept || e.department === dept)).sort((a, b) => a.name.localeCompare(b.name, 'tr'))} onClose={() => setBulkInv(false)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

/* Organizasyon şeması: yöneticisi listede olmayanlar kök olur */
function OrgChart({ people }) {
  const names = new Set(people.map((p) => p.name));
  const kids = (m) => people.filter((p) => p.manager === m);
  const roots = people.filter((p) => !names.has(p.manager));
  const Node = ({ p }) => {
    const c = kids(p.name);
    return (
      <li>
        <Link to={`/calisanlar/${p.id}`} className="org-node">
          <Face name={p.name} size={40} />
          <span><b>{p.name}</b><small>{p.title}</small></span>
        </Link>
        {c.length > 0 && <ul>{c.map((k) => <Node key={k.id} p={k} />)}</ul>}
      </li>
    );
  };
  return (
    <section className="card org-scroll">
      <ul className="org">{roots.map((r) => <Node key={r.id} p={r} />)}</ul>
    </section>
  );
}

/* Excel'den kopyalanan satırlar: Ad Soyad | E-posta | Unvan | Birim (sekme ya da ; ile ayrılmış) */
function BulkAdd({ onClose, onDone }) {
  const [text, setText] = useState('');
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); const k = (ev) => ev.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const rows = text.split('\n').map((l) => l.trim()).filter(Boolean)
    .map((l) => l.split(/\t|;/).map((c) => c.trim()))
    .filter((c) => !/^ad\s*soyad/i.test(c[0]))  // başlık satırını atla
    .map(([name = '', email = '', title = '', department = '']) => {
      const parts = name.split(/\s+/);
      const lastName = parts.length > 1 ? parts.pop() : '';
      return { firstName: parts.join(' '), lastName, email, title, department: departmentNames().includes(department) ? department : '', ok: !!lastName };
    });
  const good = rows.filter((r) => r.ok);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    const d = new Date(); const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    setBusy(true); setErr('');
    let n = 0;
    try {
      // Sırayla: koltuk sınırı ve aynı e-posta hataları satır satır görünsün
      for (const r of good) { await addEmployee({ ...r, phone: '', manager: '', office: '', start: iso, role: 'employee' }); n++; }
      onDone(n);
    } catch (x) {
      setErr(`${n} çalışan eklendi; ${good[n].firstName} ${good[n].lastName} eklenemedi: ${x.message}`);
    } finally { setBusy(false); }
  };
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="bulk-t" onClick={(ev) => ev.stopPropagation()}>
        <h2 id="bulk-t" className="card__title" style={{ fontSize: 18 }}>Excel'den toplu çalışan ekle</h2>
        <p className="muted small">Excel'de <b>Ad Soyad · E-posta · Unvan · Birim</b> sütunlarını seçip kopyalayın ve aşağıya yapıştırın. Her satır bir çalışan olur; her birine davet kodu oluşturulur.</p>
        <textarea ref={ref} className="input" style={{ height: 160, fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 13 }}
          placeholder={'Deniz Aksoy\tdeniz@arita.com.tr\tMuhasebe Uzmanı\tYönetim\nEce Yılmaz\tece@arita.com.tr\tSatış Uzmanı\tSatış'}
          value={text} onChange={(ev) => setText(ev.target.value)} />
        {rows.length > 0 && (
          <div className="small">
            <b>{good.length}</b> çalışan eklenecek
            {rows.length > good.length && <span style={{ color: 'var(--color-warn-text)' }}> · {rows.length - good.length} satırda soyad eksik, atlanacak</span>}
            <div className="bulk-prev">{good.slice(0, 6).map((r, i) => <span key={i} className="chip">{r.firstName} {r.lastName}</span>)}{good.length > 6 && <span className="muted">+{good.length - 6}</span>}</div>
          </div>
        )}
        {err && <div className="warn-text" role="alert">{err}</div>}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn--lg" onClick={onClose}>Vazgeç</button>
          <button type="button" className="btn btn--primary btn--lg" disabled={!good.length || busy} onClick={save}>{busy ? 'Ekleniyor…' : `${good.length || ''} Çalışanı Ekle`}</button>
        </div>
      </div>
    </div>
  );
}
