// Ayar sayfalarının ortak parçaları: taslak + kaydet çubuğu, anahtar, alan.
import { useEffect, useState } from 'react';
import { saveSection, useSettings } from '../../data/settings';

/** Bölümün kayıtlı değeri üzerinde taslak tutar; değişiklik varsa alttaki kaydet çubuğu çıkar. */
export function useDraft(key) {
  const saved = useSettings()[key];
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  return { saved, draft, setDraft, set, dirty, reset: () => setDraft(saved) };
}

export function SaveBar({ d, sectionKey, what, validate }) {
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(''), 2500); return () => clearTimeout(t); }, [msg]);
  const [busy, setBusy] = useState(false);
  if (!d.dirty) return msg ? <div className="toast" role="status">{msg}</div> : null;
  const save = async () => {
    const problem = validate?.(d.draft);
    if (problem) return setErr(problem);
    setErr(''); setBusy(true);
    try {
      await saveSection(sectionKey, d.draft, what);
      setMsg('Kaydedildi');
    } catch (x) {
      setErr(x.message);
    } finally { setBusy(false); }
  };
  return (
    <div className="savebar" role="region" aria-label="Kaydedilmemiş değişiklikler">
      <span>{err ? <b style={{ color: '#ffd5cf' }}>{err}</b> : 'Kaydedilmemiş değişiklikleriniz var'}</span>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="btn" onClick={() => { d.reset(); setErr(''); }}>Vazgeç</button>
        <button type="button" className="btn btn--accent" onClick={save} disabled={busy}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
      </div>
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint, disabled }) {
  return (
    <label className={'toggle-row' + (disabled ? ' is-disabled' : '')}>
      <span className="toggle-row__text">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" role="switch" className="switch" checked={checked} disabled={disabled} onChange={(ev) => onChange(ev.target.checked)} />
    </label>
  );
}

export function Field({ label, hint, children, id }) {
  return (
    <div className="field">
      <label className="label" htmlFor={id}>{label}</label>
      {children}
      {hint && <div className="field__hint">{hint}</div>}
    </div>
  );
}

export function SectionHead({ title, children }) {
  return (
    <header className="set-head">
      <h1 className="page-title">{title}</h1>
      {children && <p className="subtitle">{children}</p>}
    </header>
  );
}

export const NewBadge = () => <span className="badge-new">Yeni</span>;
