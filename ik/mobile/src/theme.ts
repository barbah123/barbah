export { APP_VERSION } from './config';

// Rita marka paleti (arita logosu) — web panelindeki tokens.css ile aynı değerler
export const colors = {
  bg: '#f4f6f5',
  card: '#ffffff',
  text: '#1c2321',
  sub: '#5c6b65',
  border: '#e1e7e4',
  primary: '#2b5a82',      // lacivert
  primaryText: '#ffffff',
  accent: '#37a0bc',       // turkuaz
  accentText: '#1e7d96',
  accentTint: '#e4f2f6',
  in: '#1e7d96',           // giriş / onaylı
  out: '#2b5a82',          // çıkış
  warn: '#b45309',
  warnTint: '#fdf1e3',
  danger: '#b42318',
};

const pad = (n: number) => String(n).padStart(2, '0');

export function hhmm(unix: number | null | undefined): string {
  if (!unix) return '—';
  const d = new Date(unix * 1000);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function duration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  return `${Math.floor(m / 60)} sa ${pad(m % 60)} dk`;
}

const TR_DAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const TR_MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

export function dayLabel(date: string): string {
  const d = new Date(`${date}T12:00:00`);
  return `${d.getDate()} ${TR_MONTHS[d.getMonth()]} ${TR_DAYS[d.getDay()]}`;
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
