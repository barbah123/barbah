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
