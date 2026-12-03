import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Avatar, Tag, initials } from '../components/ui';
import { departments, roleLabels } from '../data/mock';
import { formatDate, matches, useEmployees } from '../data/store';

const SORTS = {
  name: (a, b) => a.name.localeCompare(b.name, 'tr'),
  start: (a, b) => (b.startISO || '').localeCompare(a.startISO || ''),
  dept: (a, b) => a.department.localeCompare(b.department, 'tr') || a.name.localeCompare(b.name, 'tr'),
};

export default function Employees() {
  const all = useEmployees();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('name');

  const list = useMemo(() => all
    .filter((e) => !dept || e.department === dept)
    .filter((e) => !status || e.status === status)
    .filter((e) => !q || matches(q, [e.name, e.email, e.title, e.department, e.office, e.sicil]))
    .sort(SORTS[sort]), [all, q, dept, status, sort]);

  const filtered = q || dept || status;
  const invited = all.filter((e) => e.status === 'invited').length;
  const reset = () => { setQ(''); setDept(''); setStatus(''); };

  return (
    <>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
        <div style={{ flex: '1 1 300px' }}>
          <h1 className="page-title">Çalışanlar</h1>
          <p className="subtitle">{all.length} çalışan · {invited} kişi uygulamaya henüz giriş yapmadı</p>
        </div>
        <Link to="/calisanlar/yeni" className="btn btn--primary btn--lg">+ Çalışan Ekle</Link>
      </header>

      <section className="card toolbar">
        <input
          className="input" type="search" name="employee-search" autoComplete="off" aria-label="Çalışan ara"
          placeholder="Ara: ad, unvan, birim, sicil" value={q} onChange={(ev) => setQ(ev.target.value)}
          style={{ flex: '2 1 240px' }}
        />
        <select className="input" aria-label="Birim" value={dept} onChange={(ev) => setDept(ev.target.value)} style={{ flex: '1 1 150px' }}>
          <option value="">Tüm birimler</option>
          {departments.map((d) => <option key={d}>{d}</option>)}
        </select>
        <select className="input" aria-label="Durum" value={status} onChange={(ev) => setStatus(ev.target.value)} style={{ flex: '1 1 150px' }}>
          <option value="">Tüm durumlar</option>
          <option value="active">Aktif</option>
          <option value="invited">Davet bekliyor</option>
        </select>
        <select className="input" aria-label="Sıralama" value={sort} onChange={(ev) => setSort(ev.target.value)} style={{ flex: '1 1 150px' }}>
          <option value="name">Ada göre</option>
          <option value="dept">Birime göre</option>
          <option value="start">En yeni giriş</option>
        </select>
      </section>

      <section className="card" style={{ padding: 0 }}>
        <div className="table-meta">
          <span>{filtered ? `${list.length} / ${all.length} çalışan gösteriliyor` : `${all.length} çalışan`}</span>
          {filtered && <button type="button" className="linkbtn" onClick={reset}>Filtreleri temizle</button>}
        </div>
        <table className="table stack">
          <thead>
            <tr><th>Çalışan</th><th>Unvan</th><th>Birim</th><th>Yöneticisi</th><th>İşe giriş</th><th>Rol</th><th>Durum</th></tr>
          </thead>
          <tbody>
            {list.map((e) => (
              <tr key={e.id} tabIndex={0} onClick={() => nav(`/calisanlar/${e.id}`)}
                onKeyDown={(ev) => ev.key === 'Enter' && nav(`/calisanlar/${e.id}`)}>
                <td>
                  <div className="person">
                    <Avatar initials={initials(e.name)} />
                    <div style={{ minWidth: 0 }}>
                      <Link to={`/calisanlar/${e.id}`} className="row__name" onClick={(ev) => ev.stopPropagation()}>{e.name}</Link>
                      <div className="row__meta">{e.email} · Sicil {e.sicil}</div>
                    </div>
                  </div>
                </td>
                <td data-l="Unvan">{e.title}</td>
                <td data-l="Birim">{e.department}<div className="row__meta">{e.office}</div></td>
                <td data-l="Yöneticisi">{e.manager}</td>
                <td data-l="İşe giriş" className="nowrap">{formatDate(e.startISO)}</td>
                <td data-l="Rol">{roleLabels[e.role] ?? '—'}</td>
                <td data-l="Durum">{e.status === 'invited' ? <Tag tone="warn">Davet bekliyor</Tag> : <Tag>Aktif</Tag>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && (
          <div className="muted small" style={{ padding: 24, textAlign: 'center' }}>
            Aramaya uyan çalışan yok. <button type="button" className="linkbtn" onClick={reset}>Filtreleri temizle</button>
          </div>
        )}
      </section>
    </>
  );
}
