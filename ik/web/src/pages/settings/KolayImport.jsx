// Ayarlar → Kolay İK'dan aktar: 1) Kolay İK'da konsol kodu ile dışa aktarım dosyası alınır, 2) dosya yüklenip
// önizlenir (yazılmadan), 3) onaylanınca kişiler tek tek aktarılır, 4) yöneticiler bağlanır ve özet gösterilir.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, Tag } from '../../components/ui';
import { fetchRuns, finishRun, importPerson, personsOf, previewKolay, startRun } from '../../data/imports';
import SCRIPT from '../../data/kolayikExport.txt?raw';
import { loadEmployees } from '../../data/store';
import { SectionHead } from './kit';

const fmtN = (n) => (n === null || n === undefined ? '—' : String(Math.round(n * 10) / 10).replace('.', ','));
const fmtTs = (s) => new Date(s * 1000).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
const SECTION_TR = { salary: 'maaş', assets: 'zimmet', custom: 'özel alanlar', social: 'sosyal', files: 'dosya listesi', managed: 'yönettiği birimler', subs: 'astlar', leaveYears: 'izin yılları' };

export default function KolayImport() {
  const [step, setStep] = useState('hazirla'); // hazirla | onizle | aktar | bitti
  const [file, setFile] = useState(null);      // { name, persons, failed }
  const [prev, setPrev] = useState(null);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState([]);
  const [final, setFinal] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [runs, setRuns] = useState([]);
  const [consent, setConsent] = useState(false);

  useEffect(() => { fetchRuns().then(setRuns, () => {}); }, [final]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(SCRIPT); setMsg('Kod kopyalandı.'); } catch { setMsg('Tarayıcı kopyalamaya izin vermedi; kodu aşağıdan seçip kopyalayın.'); }
  };

  const load = async (f) => {
    setErr(''); setPrev(null); setResults([]); setFinal(null);
    if (!f) return;
    try {
      const json = JSON.parse(await f.text());
      const persons = personsOf(json);
      if (!persons.length) throw new Error('Dosyada kişi bulunamadı. Rita’nın verdiği kodla alınan dosyayı yükleyin.');
      setFile({ name: f.name, persons, failed: json.failed ?? [] });
      setStep('onizle'); setProgress(0);
      setPrev(await previewKolay(persons, setProgress));
    } catch (x) { setErr(x instanceof SyntaxError ? 'Dosya okunamadı (JSON değil).' : x.message); }
  };

  const t = useMemo(() => {
    const ok = (prev ?? []).filter((r) => r.ok);
    return {
      ok: ok.length, bad: (prev ?? []).length - ok.length,
      create: ok.filter((r) => r.action === 'create').length, update: ok.filter((r) => r.action === 'update').length,
      active: ok.filter((r) => r.status === 'active').length, leaves: ok.reduce((a, r) => a + r.leaves.total, 0),
      warn: ok.filter((r) => r.warnings.length).length,
    };
  }, [prev]);

  const run = async () => {
    setErr(''); setStep('aktar'); setResults([]); setProgress(0);
    try {
      const { id } = await startRun();
      const out = [];
      for (let i = 0; i < file.persons.length; i++) {
        const p = file.persons[i];
        try { out.push({ ok: true, ...(await importPerson(id, p)) }); }
        catch (x) { out.push({ ok: false, ext_id: String(p?.id ?? ''), error: x.message }); }
        setProgress(i + 1); setResults([...out]);
      }
      const stats = {
        created: out.filter((r) => r.action === 'created').length, updated: out.filter((r) => r.action === 'updated').length,
        failed: out.filter((r) => !r.ok).length, leaves: out.reduce((a, r) => a + (r.leaves?.created ?? 0), 0),
      };
      setFinal(await finishRun(id, stats));
      loadEmployees().catch(() => {});
      setStep('bitti');
    } catch (x) { setErr(x.message); setStep('onizle'); }
  };

  const rows = (prev ?? []).filter((r) => !onlyIssues || !r.ok || r.warnings.length);

  return (
    <>
      <SectionHead title="Kolay İK'dan aktar">Çalışanlar, özlük bilgileri, eğitim, tüm izin geçmişi ve devreden yıllık izin bakiyesi tek seferde aktarılır.</SectionHead>

      <Card title="1. Kolay İK'dan dışa aktarım dosyasını alın">
        <ol className="small imp__steps">
          <li>Kolay İK'ya bilgisayarınızdaki tarayıcıdan (Chrome, Edge) <b>yönetici hesabıyla</b> giriş yapın.</li>
          <li>Aynı sekmede <kbd>F12</kbd> → <b>Console</b> sekmesini açın. Tarayıcı "yapıştırmaya izin ver" derse <code>allow pasting</code> yazıp Enter'a basın.</li>
          <li>Aşağıdaki kodu kopyalayıp yapıştırın, Enter'a basın. Çalışan kimliklerini (aktif + pasif) sorduğunda yapıştırın.</li>
          <li>Bittiğinde bilgisayarınıza <code>kolayik-export-….json</code> iner. Kod veriyi hiçbir yere göndermez.</li>
        </ol>
        <div className="inline-form inline-form--wrap">
          <button type="button" className="btn btn--primary" onClick={copy}>Kodu kopyala</button>
          {msg && <span className="small muted" role="status">{msg}</span>}
        </div>
        <details className="imp__code"><summary className="small">Kodu göster</summary><pre>{SCRIPT}</pre></details>
        <p className="small muted">Dosyada TC kimlik, IBAN ve maaş gibi hassas bilgiler bulunur: yalnızca bu ekrana yükleyin, e-posta ile göndermeyin; aktarımdan sonra bilgisayarınızdan silin.</p>
      </Card>

      <Card title="2. Dosyayı yükleyin ve kontrol edin">
        <input type="file" accept="application/json,.json" className="input" aria-label="Kolay İK dışa aktarım dosyası"
          disabled={step === 'aktar'} onChange={(e) => load(e.target.files?.[0])} />
        {err && <div className="warn-text" role="alert" style={{ marginTop: 8 }}>{err}</div>}
        {file && !prev && <p className="small muted" role="status">Kontrol ediliyor… {progress}/{file.persons.length}</p>}
        {file?.failed?.length > 0 && <p className="small warn-text">Kolay İK'dan alınamayan {file.failed.length} kişi: {file.failed.join(', ')}</p>}
        {prev && (
          <>
            <div className="rep__stats" role="group" aria-label="Önizleme özeti" style={{ marginTop: 12 }}>
              <div className="dstat"><b>{t.create}</b><span>Yeni çalışan</span></div>
              <div className="dstat"><b>{t.update}</b><span>Güncellenecek</span></div>
              <div className="dstat"><b>{t.active}</b><span>Aktif (koltuk)</span></div>
              <div className="dstat"><b>{t.leaves}</b><span>İzin kaydı</span></div>
              <div className={'dstat' + (t.warn ? ' is-warn' : '')}><b>{t.warn}</b><span>Uyarılı</span></div>
              <div className={'dstat' + (t.bad ? ' is-warn' : '')}><b>{t.bad}</b><span>Okunamayan</span></div>
            </div>
            <label className="check small" style={{ margin: '8px 0' }}><input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} /> Yalnızca uyarılı / hatalı satırlar</label>
            <div className="daily__scroll">
              <table className="table rep__table">
                <thead><tr><th>Çalışan</th><th>Birim · unvan</th><th>İşe giriş</th><th className="num">İzin</th><th className="num">Kalan yıllık</th><th>Ek bilgiler</th><th>İşlem</th></tr></thead>
                <tbody>
                  {rows.map((r, i) => r.ok ? (
                    <tr key={r.ext_id + i}>
                      <td data-l="Çalışan"><div className="row__name">{r.name}</div><div className="row__meta">{r.email || 'e-posta yok'}{r.status === 'passive' && ' · ayrılmış'}</div></td>
                      <td data-l="Birim">{r.department || '—'}<div className="row__meta">{r.title}</div></td>
                      <td data-l="İşe giriş" className="nowrap">{r.hire_date || '—'}</td>
                      <td data-l="İzin" className="num tnum">{r.leaves.total}{r.leaves.pending ? <div className="row__meta">{r.leaves.pending} bekleyen</div> : null}</td>
                      <td data-l="Kalan yıllık" className="num tnum">{fmtN(r.annual_remaining)}</td>
                      <td data-l="Ek bilgiler" className="small">
                        {[r.has.national_id && 'TC kimlik', r.has.iban && 'IBAN', r.has.profile && `${r.has.profile} özlük alanı`, r.education && `${r.education} eğitim`].filter(Boolean).join(' · ') || '—'}
                        {r.archived.length > 0 && <div className="row__meta">Arşiv: {r.archived.map((k) => SECTION_TR[k] ?? k).join(', ')}</div>}
                        {r.warnings.map((w) => <div key={w} className="row__meta warn-text">⚠︎ {w}</div>)}
                      </td>
                      <td data-l="İşlem"><Tag tone={r.action === 'create' ? 'ok' : 'muted'}>{r.action === 'create' ? 'Yeni' : 'Güncelle'}</Tag>{r.matched_by && <div className="row__meta">{r.matched_by} ile eşleşti</div>}</td>
                    </tr>
                  ) : (
                    <tr key={r.ext_id + i}><td colSpan={7} className="warn-text">Okunamadı: {r.error}</td></tr>
                  ))}
                  {!rows.length && <tr><td colSpan={7} className="muted">Gösterilecek satır yok.</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      {prev && step !== 'bitti' && (
        <Card title="3. Aktar">
          <ul className="small imp__notes">
            <li>Aynı dosyayı tekrar yüklerseniz kayıtlar çoğalmaz; Kolay İK kimliğiyle eşleşip güncellenir. Rita'da aynı iş e-postasına sahip çalışan varsa onunla birleştirilir.</li>
            <li>Geçmiş izinler Kolay İK'daki durumuyla (onaylı, reddedilen, iptal) gelir; onay bekleyenler yöneticiye bildirim göndermez.</li>
            <li>Kalan yıllık izin Kolay İK'daki gibi olur: aradaki fark "Kolay İK'dan devreden bakiye" düzeltmesi olarak yazılır.</li>
            <li>Maaş geçmişi, zimmet, özel alanlar gibi Rita'da karşılığı olmayan bölümler şifreli arşivlenir; çalışan kartındaki "Kolay İK arşivi" sekmesinden yalnızca İK görür.</li>
            <li>Çalışanlara davet kodu gönderilmez; hazır olduğunuzda Çalışanlar → Toplu İşlemler → “Davet bekleyenlere kod üret” ile hepsine birden kod üretirsiniz.</li>
          </ul>
          <label className="check small"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> Bu verileri şirketimiz adına aktarmaya yetkiliyim; çalışanlar Rita'nın KVKK aydınlatma metniyle bilgilendirilecek.</label>
          <div className="inline-form" style={{ marginTop: 10 }}>
            <button type="button" className="btn btn--primary" disabled={!consent || step === 'aktar' || !t.ok} onClick={run}>
              {step === 'aktar' ? `Aktarılıyor… ${progress}/${file.persons.length}` : `${t.ok} çalışanı aktar`}
            </button>
          </div>
          {step === 'aktar' && <progress className="imp__bar" max={file.persons.length} value={progress} aria-label="Aktarım ilerlemesi" />}
          {step === 'aktar' && <p className="small muted">Sayfayı kapatmayın. Yarıda kalırsa aynı dosyayla tekrar başlatabilirsiniz; aktarılanlar çoğalmaz.</p>}
        </Card>
      )}

      {step === 'bitti' && final && (
        <Card title="Aktarım tamamlandı">
          <div className="rep__stats" role="group" aria-label="Sonuç">
            <div className="dstat"><b>{final.created ?? 0}</b><span>Eklendi</span></div>
            <div className="dstat"><b>{final.updated ?? 0}</b><span>Güncellendi</span></div>
            <div className="dstat"><b>{final.leaves ?? 0}</b><span>Yeni izin kaydı</span></div>
            <div className="dstat"><b>{final.managers_linked}</b><span>Yönetici bağlandı</span></div>
            <div className={'dstat' + (final.failed ? ' is-warn' : '')}><b>{final.failed ?? 0}</b><span>Hatalı</span></div>
          </div>
          {final.managers_missing > 0 && <p className="small warn-text">{final.managers_missing} yönetici dosyada yoktu; bu çalışanların yöneticisini elle seçin.</p>}
          {results.filter((r) => !r.ok || r.warnings?.length).map((r, i) => (
            <div key={i} className="small" style={{ marginTop: 4 }}>
              <b>{r.name ?? r.ext_id}</b>: {r.ok ? r.warnings.join(' · ') : <span className="warn-text">{r.error}</span>}
            </div>
          ))}
          <p className="small muted" style={{ marginTop: 10 }}>Aktarılan aktif çalışanlar, uygulamaya davet edilene kadar Çalışanlar sayfasında <b>Davet bekleyenler</b> listesinde görünür; ayrılanlar <b>Ayrılanlar</b> listesindedir.</p>
          <div className="inline-form inline-form--wrap" style={{ marginTop: 12 }}>
            <Link to="/calisanlar" className="btn btn--primary">Çalışanlara git</Link>
            <Link to="/izinler" className="btn">İzinlere git</Link>
          </div>
        </Card>
      )}

      {runs.length > 0 && (
        <Card title="Geçmiş aktarımlar">
          {runs.map((r) => (
            <div key={r.id} className="small" style={{ padding: '4px 0' }}>
              {fmtTs(r.created_at)} · {r.created_by_name || '—'} · {r.finished_at ? `${r.stats.created ?? 0} eklendi, ${r.stats.updated ?? 0} güncellendi${r.stats.failed ? `, ${r.stats.failed} hatalı` : ''}` : 'yarıda kaldı'}
            </div>
          ))}
        </Card>
      )}
    </>
  );
}
