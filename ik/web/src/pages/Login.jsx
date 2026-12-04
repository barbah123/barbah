import { useState } from 'react';
import logo from '../assets/arita-logo.jpg';
import { login } from '../data/api';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (ev) => {
    ev.preventDefault();
    setErr(''); setBusy(true);
    try { await login(email, password); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="login">
      <form className="card login__box" onSubmit={submit}>
        <div className="login__brand"><img src={logo} alt="" /><b>Rita</b></div>
        <h1 className="page-title" style={{ fontSize: 22 }}>Yönetim paneline giriş</h1>
        <div className="field">
          <label className="label" htmlFor="le">E-posta</label>
          <input id="le" className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="field">
          <label className="label" htmlFor="lp">Parola</label>
          <input id="lp" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        {err && <div className="warn-text" role="alert">{err}</div>}
        <button type="submit" className="btn btn--primary btn--lg" disabled={busy}>{busy ? 'Giriş yapılıyor…' : 'Giriş yap'}</button>
        <p className="muted small">Hesabınız yoksa Rita mobil uygulamasından şirketinizi oluşturun ya da aktivasyon kodunuzu kullanın.</p>
      </form>
    </div>
  );
}
