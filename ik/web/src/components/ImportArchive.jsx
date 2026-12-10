// Çalışan kartı → Kolay İK arşivi: Rita'da karşılığı olmayan bölümler (maaş geçmişi, zimmet, özel alanlar…).
// Yalnızca İK görür; her açılış denetim kaydına yazılır.
import { useEffect, useState } from 'react';
import { Card } from './ui';
import { fetchArchive } from '../data/imports';

const SECTIONS = [['salary', 'Maaş geçmişi'], ['assets', 'Zimmet'], ['custom', 'Özel alanlar'], ['files', 'Dosyalar (liste)'], ['social', 'Sosyal hesaplar'], ['managed', 'Yönettiği birimler'], ['subs', 'Astları']];
const show = (v) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'boolean' ? (v ? 'Evet' : 'Hayır') : typeof v === 'object' ? (v.name ?? v.title ?? v.label ?? JSON.stringify(v)) : String(v));
const rowsOf = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? (['items', 'list', 'data', 'rows'].map((k) => v[k]).find(Array.isArray) ?? [v]) : []);

function Table({ data }) {
  const rows = rowsOf(data).filter((r) => r && typeof r === 'object');
  if (!rows.length) return <div className="muted small">Kayıt yok.</div>;
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((k) => !/^(id|uuid|personId|companyId|tenantId)$/i.test(k)).slice(0, 8);
  return (
    <div className="daily__scroll">
      <table className="table rep__table">
        <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c} data-l={c}>{show(r[c])}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export default function ImportArchive({ employee }) {
  const [a, setA] = useState(undefined);
  const [err, setErr] = useState('');
  useEffect(() => { fetchArchive(employee.id).then(setA, (x) => setErr(x.message)); }, [employee.id]);
  if (err) return <Card title="Kolay İK arşivi"><div className="warn-text">{err}</div></Card>;
  if (a === undefined) return <Card title="Kolay İK arşivi"><div className="muted small">Yükleniyor…</div></Card>;
  if (!a) return <Card title="Kolay İK arşivi"><div className="muted small">Bu çalışan için aktarılmış arşiv yok.</div></Card>;
  const p = a.data?.person ?? {};
  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(a.data, null, 2)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `kolayik-arsiv-${employee.name}.json` }).click();
    URL.revokeObjectURL(url);
  };
  return (
    <>
      <Card title="Kolay İK arşivi" action={<button type="button" className="btn" onClick={download}>Ham veriyi indir (JSON)</button>}>
        <p className="small muted">Kolay İK'dan aktarılan ve Rita'da karşılığı olmayan bilgiler. Şifreli saklanır, yalnızca İK görür; her açılış denetim kaydına yazılır.
          Son aktarım: {new Date(a.updated_at * 1000).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}.</p>
      </Card>
      {SECTIONS.filter(([k]) => rowsOf(p[k]).length).map(([k, t]) => <Card key={k} title={t}><Table data={p[k]} /></Card>)}
    </>
  );
}
