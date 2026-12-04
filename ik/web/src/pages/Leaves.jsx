// İzinler: onay bekleyen talepler, şu an izinde olanlar ve yaklaşanlar, tüm talepler; İK çalışan adına izin girer.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LeaveForm, LeaveTable } from '../components/Leave';
import { can } from '../data/api';
import { isoDate, shiftDate } from '../data/dates';
import { STATUS, fetchLeaves, fetchTypes, useLeavesVersion } from '../data/leaves';
import { matches } from '../data/store';

const TABS = [['bekleyen', 'Onay bekleyen'], ['takvim', 'İzinde ve yaklaşan'], ['tum', 'Tüm talepler']];

export default function Leaves() {
  const v = useLeavesVersion();
  const today = isoDate();
  const [tab, setTab] = useState('bekleyen');
  const [rows, setRows] = useState(null);
  const [types, setTypes] = useState([]);
  const [err, setErr] = useState('');
  const [form, setForm] = useState(false);
  const [toast, setToast] = useState('');
  const [f, setF] = useState({ q: '', status: '', type: '', year: today.slice(0, 4) });

  const load = useCallback(() => {
    fetchLeaves({ from: `${Number(today.slice(0, 4)) - 1}-01-01` }).then((r) => { setRows(r); setErr(''); }, (x) => setErr(x.message));
  }, [today]);
  useEffect(load, [load, v]);
  useEffect(() => { fetchTypes(true).then(setTypes, () => {}); }, []);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 5000); return () => clearTimeout(t); } }, [toast]);

  const all = rows ?? [];
  const pending = all.filter((r) => r.status === 'pending');
  const away = all.filter((r) => r.status === 'approved' && r.start_date <= today && r.end_date >= today);
  const soon = all.filter((r) => r.status === 'approved' && r.start_date > today && r.start_date <= shiftDate(today, 30));
  const list = useMemo(() => {
    if (tab === 'bekleyen') return [...pending].sort((a, b) => a.start_date.localeCompare(b.start_date));
    if (tab === 'takvim') return [...away, ...soon].sort((a, b) => a.start_date.localeCompare(b.start_date));
    return all.filter((r) => (!f.status || r.status === f.status) && (!f.type || r.type_id === f.type)
      && (!f.year || r.start_date.startsWith(f.year) || r.end_date.startsWith(f.year))
      && (!f.q || matches(f.q, [r.first_name, r.last_name, r.department_name, r.type_name])));
  }, [tab, all, f]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">İzinler</h1>
          <div className="subtitle">Talepleri onaylayın, çalışan adına izin girin. Yıllık izin bakiyesi kıdeme göre otomatik hesaplanır.</div>
        </div>
        <div className="lv__headbtns">
          <Link to="/raporlar/izin-kullanim" className="btn">İzin raporları</Link>
          {can('employees') && <button type="button" className="btn btn--primary" onClick={() => setForm((x) => !x)}>{form ? 'Formu kapat' : '+ İzin gir'}</button>}
        </div>
      </div>

      {toast && <div className="lv__toast" role="status">{toast}</div>}
      {form && <LeaveForm onCancel={() => setForm(false)} onDone={(r) => { setForm(false); setToast(`${r.first_name} ${r.last_name} için ${r.type_name} kaydedildi.${r.warning ? ' ' + r.warning : ''}`); load(); }} />}

      <div className="rep__stats lv__stats">
        <button type="button" className={`dstat ${tab === 'bekleyen' ? 'on' : ''} ${pending.length ? 'dstat--warn' : ''}`} onClick={() => setTab('bekleyen')}><b>{rows ? pending.length : '…'}</b><span>Onay bekleyen</span></button>
        <button type="button" className={`dstat dstat--ok ${tab === 'takvim' ? 'on' : ''}`} onClick={() => setTab('takvim')}><b>{rows ? away.length : '…'}</b><span>Bugün izinde</span></button>
        <button type="button" className={`dstat ${tab === 'takvim' ? 'on' : ''}`} onClick={() => setTab('takvim')}><b>{rows ? soon.length : '…'}</b><span>30 gün içinde başlayacak</span></button>
        <button type="button" className={`dstat ${tab === 'tum' ? 'on' : ''}`} onClick={() => setTab('tum')}><b>{rows ? all.length : '…'}</b><span>Talep (bu yıl ve geçen yıl)</span></button>
      </div>

      <section className="card ts">
        <div className="daily__tools">
          <div className="dseg" role="tablist" aria-label="Görünüm">
            {TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
          </div>
          {tab === 'tum' && (
            <div className="lv__filters">
              <select className="input" aria-label="Yıl" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })}>
                <option value="">Tüm yıllar</option>
                {[0, 1].map((n) => { const y = String(Number(today.slice(0, 4)) - n); return <option key={y}>{y}</option>; })}
              </select>
              <select className="input" aria-label="Tür" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
                <option value="">Tüm türler</option>{types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <select className="input" aria-label="Durum" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                <option value="">Tüm durumlar</option>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <input type="search" className="input" placeholder="Çalışan ara" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
            </div>
          )}
        </div>
        {err && <div className="warn-text" role="alert">{err}</div>}
        {!rows && !err ? <div className="muted">Yükleniyor…</div> : (
          <LeaveTable rows={list} onChange={load}
            empty={tab === 'bekleyen' ? 'Onay bekleyen izin talebi yok.' : tab === 'takvim' ? 'Önümüzdeki 30 günde izinli kimse yok.' : 'Bu filtreye uyan talep yok.'} />
        )}
        <p className="muted small rep__foot">
          Çalışanlar izin talebini Rita mobil uygulamasından gönderir; talep, yetkisi açıksa doğrudan yöneticisine, değilse İK'ya düşer.
          Onaylanan izin günleri giriş-çıkış raporlarında “gelmedi” sayılmaz ve o gün çalışana giriş hatırlatması gitmez.
        </p>
      </section>
    </>
  );
}
