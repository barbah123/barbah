export { APP_VERSION } from './config';

export const colors = {
  bg: '#f4f6fb',
  card: '#ffffff',
  text: '#1c2333',
  sub: '#6b7489',
  border: '#e2e6ef',
  primary: '#3a5bd9',
  primaryText: '#ffffff',
  in: '#1f9d63',
  out: '#d9534f',
  warn: '#e0a100',
  danger: '#d9534f',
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
