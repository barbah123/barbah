// Küçük, tekrar kullanılan UI parçaları. Her biri global.css'teki sınıflara bağlıdır.

export function Card({ title, action, children, className = '', style }) {
  return (
    <section className={'card ' + className} style={style}>
      {(title || action) && (
        <div className="card__head">
          {title && <h2 className="card__title">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Button({ primary, lg, className = '', ...rest }) {
  const cls = ['btn', primary && 'btn--primary', lg && 'btn--lg', className].filter(Boolean).join(' ');
  return <button type="button" className={cls} {...rest} />;
}

export function Avatar({ initials, size = 'sm' }) {
  return <div className={`avatar avatar--${size}`} aria-hidden="true">{initials}</div>;
}

export function Tag({ tone = 'ok', children }) {
  return <span className={`tag tag--${tone}`}>{children}</span>;
}

export function KpiCard({ label, value, hint, warn, hintOk }) {
  return (
    <div className="card">
      <div className="kpi__label">{label}</div>
      <div className={'kpi__value' + (warn ? ' kpi__value--warn' : '')}>{value}</div>
      <div className={'kpi__hint' + (hintOk ? ' kpi__hint--ok' : '')}>{hint}</div>
    </div>
  );
}

export function Progress({ value, max }) {
  const pct = Math.round((value / max) * 100);
  return (
    <div className="bar" role="progressbar" aria-valuenow={value} aria-valuemax={max}>
      <span style={{ width: pct + '%' }} />
    </div>
  );
}

export function KV({ k, children }) {
  return (
    <div className="kv"><b>{k}</b><span>{children}</span></div>
  );
}

export const initials = (name) =>
  name.split(' ').map((p) => p[0]).join('').toLocaleUpperCase('tr').slice(0, 2);

// Kişiye özel, her açılışta aynı kalan avatar rengi
const TONES = [['#d6eef5', '#1e7d96'], ['#dfe8f3', '#2b5a82'], ['#fdeccf', '#9a5b07'], ['#f6dde3', '#a23b55'], ['#e4e1f5', '#5146a0'], ['#dcefe2', '#2f7a4a']];
const tone = (name) => TONES[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % TONES.length];
export function Face({ name, size = 72 }) {
  const [bg, fg] = tone(name);
  return <div className="face" style={{ width: size, height: size, background: bg, color: fg, fontSize: size * 0.36 }} aria-hidden="true">{initials(name)}</div>;
}

