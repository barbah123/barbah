// Ayarlar → İzin türleri: şirketin kullandığı izin türlerini aç/kapat, adını ve tek talepteki en fazla günü değiştir.
// Her satır ayrı kaydedilir (anında); yıllık izin yasal hak olduğu için kapatılamaz.
import { useEffect, useState } from 'react';
import { Card, Tag } from '../../components/ui';
import { can } from '../../data/api';
import { fetchTypes, updateType } from '../../data/leaves';
import { SectionHead } from './kit';

export default function LeaveTypes() {
  const [types, setTypes] = useState(null);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState('');
  const editable = can('settings');
  useEffect(() => { fetchTypes(true).then(setTypes, (x) => setErr(x.message)); }, []);
  useEffect(() => { if (saved) { const t = setTimeout(() => setSaved(''), 2500); return () => clearTimeout(t); } }, [saved]);

  const save = async (t, patch) => {
    setErr('');
    try {
      const r = await updateType(t.id, patch);
      setTypes((x) => x.map((y) => (y.id === t.id ? { ...y, ...r } : y)));
      setSaved(`${r.name} kaydedildi`);
    } catch (x) { setErr(x.message); }
  };

  return (
    <>
      <SectionHead title="İzin türleri">Çalışanların mobil uygulamada seçebileceği izin türleri. Kapattığınız tür yeni taleplerde görünmez; eski kayıtlar korunur.</SectionHead>
      {err && <div className="warn-text" role="alert">{err}</div>}
      {saved && <div className="lv__toast" role="status">{saved}</div>}
      <Card style={{ padding: 0 }}>
        <div className="scroll">
          <table className="table lt">
            <thead><tr><th>Açık</th><th>İzin türü</th><th>Sayım</th><th>Ücret</th><th>Bakiye</th><th>Tek talepte en fazla</th></tr></thead>
            <tbody>
              {!types && <tr><td colSpan={6} className="muted">Yükleniyor…</td></tr>}
              {types?.map((t) => (
                <tr key={t.id} className={t.active ? '' : 'is-off'}>
                  <td><input type="checkbox" className="switch" aria-label={`${t.name} açık`} checked={!!t.active} disabled={!editable || t.code === 'annual'} onChange={(e) => save(t, { active: e.target.checked })} /></td>
                  <td>
                    <input className="input lt__name" defaultValue={t.name} disabled={!editable} aria-label="Ad"
                      onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== t.name && save(t, { name: e.target.value.trim() })} />
                    {t.code === 'annual' && <div className="row__meta">Yasal hak; kıdeme göre otomatik hesaplanır</div>}
                  </td>
                  <td className="small">{t.counting === 'calendar' ? 'Takvim günü' : 'İş günü'}</td>
                  <td>{t.paid ? <Tag>Ücretli</Tag> : <Tag tone="muted">Ücretsiz</Tag>}</td>
                  <td className="small">{t.uses_balance ? 'Yıllık izinden düşer' : '—'}</td>
                  <td>
                    <input className="input lt__max" type="number" min="1" max="366" step="0.5" defaultValue={t.max_days ?? ''} placeholder="Sınırsız" disabled={!editable} aria-label="En fazla gün"
                      onBlur={(e) => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== (t.max_days ?? null)) save(t, { max_days: v }); }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="muted small">
        Yasal sınırlar: evlilik ve ölüm izni 3 gün, babalık izni 5 gün (İş Kanunu ek madde 2), doğum izni 16 hafta (md. 74).
        Hastalık raporu ve ücretsiz izin takvim günüyle sayılır ve yıllık izinden düşmez.
      </p>
    </>
  );
}
