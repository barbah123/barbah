import { useEffect, useMemo, useState } from 'react';
import { LIVE, request, useAuth } from '../data/api';
import { roleLabels } from '../data/mock';
import { departmentList, updateEmployee, useEmployees, workplaceList, WORK_MODE } from '../data/store';

const isHR = (me) => !LIVE || me?.role === 'admin' || me?.role === 'hr';
const v = (x) => (x && x !== '—' ? x : '');
const EMPLOYMENT = [
  ['belirsiz_sureli', 'Belirsiz süreli'], ['belirli_sureli', 'Belirli süreli'], ['part_time', 'Yarı zamanlı'], ['stajyer', 'Stajyer'],
];

/** Çalışanın iş bilgilerini düzenleme (İK/yönetici tümünü, müdür kendi ekibinin temel bilgilerini) */
export default function JobEditor({ employee: e, onClose }) {
  const { me } = useAuth();
  const all = useEmployees();
  const hr = isHR(me);
  const init = useMemo(() => ({
    first_name: e.firstName ?? e.name.split(' ').slice(0, -1).join(' '),
    last_name: e.lastName ?? e.name.split(' ').slice(-1)[0],
    title: v(e.title), email: v(e.email), phone: v(e.phone),
    department_id: e.departmentId ?? '', workplace_id: e.workplaceId ?? '', manager_id: e.managerId ?? '',
    hire_date: e.startISO ?? '', employment_type: e.employmentType ?? '', contract_end_date: e.contractEnd ?? '',
    work_mode: e.workMode ?? '', role: e.role ?? 'employee',
  }), [e]);
  const [f, setF] = useState(init);
  const [deps, setDeps] = useState(departmentList);
  const [newDep, setNewDep] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (ev) => setF((x) => ({ ...x, [k]: ev.target.value }));
  useEffect(() => { const k = (ev) => ev.key === 'Escape' && !busy && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [busy, onClose]);

  const managers = all.filter((x) => x.status !== 'passive' && String(x.id) !== String(e.id)).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const canRole = hr && e.hasAccount !== false && String(e.id) !== String(me?.id) && (me?.role === 'admin' || !LIVE);

  const save = async (ev) => {
    ev.preventDefault();
    if (!f.first_name.trim() || !f.last_name.trim()) return setErr('Ad ve soyad zorunlu.');
    if (f.email && !/^\S+@\S+\.\S+$/.test(f.email.trim())) return setErr('E-posta adresi geçersiz görünüyor.');
    if (f.employment_type === 'belirli_sureli' && f.contract_end_date && f.hire_date && f.contract_end_date < f.hire_date) return setErr('Sözleşme bitişi işe girişten önce olamaz.');
    setBusy(true); setErr('');
    try {
      const out = { ...f };
      if (newDep.trim()) {
        const name = newDep.trim();
        const hit = deps.find((d) => d.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'));
        out.department_id = hit ? hit.id : LIVE ? (await request('/departments', { method: 'POST', body: { name } })).id : name;
        if (!hit) setDeps((d) => [...d, { id: out.department_id, name }]);
      }
      if (out.employment_type !== 'belirli_sureli') out.contract_end_date = '';
      // Yalnızca değişen alanlar gönderilir; boş bırakılan alan temizlenir (null)
      const patch = {};
      for (const k of Object.keys(out)) {
        if (k === 'role' && !canRole) continue;
        if (k === 'manager_id' && !hr) continue;
        const a = typeof out[k] === 'string' ? out[k].trim() : out[k];
        if (a !== init[k]) patch[k] = a === '' && k !== 'role' ? null : a;
      }
      if (!Object.keys(patch).length) return onClose();
      await updateEmployee(e.id, patch);
      onClose(true);
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-bg" onClick={() => !busy && onClose()}>
      <form className="modal modal--wide" role="dialog" aria-modal="true" aria-labelledby="job-t" onClick={(ev) => ev.stopPropagation()} onSubmit={save}>
        <h2 id="job-t" className="card__title" style={{ fontSize: 18 }}>İş bilgilerini düzenle · {e.name}</h2>
        <div className="form-grid">
          <Field label="Ad"><input className="input" value={f.first_name} onChange={set('first_name')} /></Field>
          <Field label="Soyad"><input className="input" value={f.last_name} onChange={set('last_name')} /></Field>
          <Field label="Unvan"><input className="input" value={f.title} onChange={set('title')} placeholder="ör. Satış Uzmanı" /></Field>
          <Field label="Birim">
            <select className="input" value={newDep ? '__new' : f.department_id} onChange={(ev) => { if (ev.target.value === '__new') setNewDep(' '); else { setNewDep(''); set('department_id')(ev); } }}>
              <option value="">—</option>
              {deps.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              <option value="__new">+ Yeni birim…</option>
            </select>
            {newDep && <input className="input" style={{ marginTop: 6 }} autoFocus placeholder="Yeni birim adı" value={newDep.trimStart()} onChange={(ev) => setNewDep(ev.target.value || ' ')} />}
          </Field>
          <Field label="Yöneticisi">
            <select className="input" value={f.manager_id} onChange={set('manager_id')} disabled={!hr} title={hr ? undefined : 'Yönetici değişikliği için İK yetkisi gerekir'}>
              <option value="">—</option>
              {managers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </Field>
          <Field label="İşyeri">
            <select className="input" value={f.workplace_id} onChange={set('workplace_id')}>
              <option value="">— (şirketin tüm işyerleri)</option>
              {workplaceList().map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </Field>
          <Field label="E-posta (iş)"><input className="input" type="email" value={f.email} onChange={set('email')} /></Field>
          <Field label="Telefon (iş)"><input className="input" type="tel" value={f.phone} onChange={set('phone')} placeholder="05xx xxx xx xx" /></Field>
          <Field label="İşe giriş"><input className="input" type="date" value={f.hire_date} onChange={set('hire_date')} /></Field>
          <Field label="Çalışma şekli">
            <select className="input" value={f.employment_type} onChange={set('employment_type')}>
              <option value="">—</option>
              {EMPLOYMENT.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
          </Field>
          {f.employment_type === 'belirli_sureli' && (
            <Field label="Sözleşme bitişi"><input className="input" type="date" value={f.contract_end_date} onChange={set('contract_end_date')} /></Field>
          )}
          <Field label="Çalışma modeli">
            <select className="input" value={f.work_mode} onChange={set('work_mode')}>
              <option value="">—</option>
              {Object.entries(WORK_MODE).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
          </Field>
          {canRole && (
            <Field label="Rol (uygulama yetkisi)">
              <select className="input" value={f.role} onChange={set('role')}>
                {['employee', 'manager', 'hr', 'admin'].map((r) => <option key={r} value={r}>{roleLabels[r] ?? r}</option>)}
              </select>
            </Field>
          )}
        </div>
        <p className="muted small">İşe giriş tarihi yıllık izin hakkını, işyeri otomatik giriş-çıkış bölgesini belirler.</p>
        {err && <div className="warn-text" role="alert">{err}</div>}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn--lg" disabled={busy} onClick={() => onClose()}>Vazgeç</button>
          <button type="submit" className="btn btn--primary btn--lg" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
        </div>
      </form>
    </div>
  );
}

function Field({ label, children }) {
  return <label className="field"><span className="label">{label}</span>{children}</label>;
}
