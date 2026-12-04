// Paketler. Fiyatlar pazarlama sayfasında; burada yalnızca teknik limitler.
export const PLANS = {
  trial: { name: 'Deneme (30 gün)', seat_limit: 25 },
  starter: { name: 'Başlangıç', seat_limit: 25 },
  business: { name: 'İşletme', seat_limit: 150 },
  enterprise: { name: 'Kurumsal', seat_limit: 100000 },
} as const;
export type PlanId = keyof typeof PLANS;

export const TRIAL_DAYS = 30;
export const GRACE_DAYS = 7; // ödeme gecikirse yazma erişimi bu kadar gün daha açık kalır

export interface SubscriptionRow {
  plan: PlanId;
  status: 'trialing' | 'active' | 'past_due' | 'canceled';
  seat_limit: number;
  trial_ends_at: number | null;
  current_period_end: number | null;
}

// Abonelik yazma işlemlerine (giriş-çıkış dahil) izin veriyor mu?
export function subscriptionUsable(s: SubscriptionRow | null, now: number): boolean {
  if (!s) return false;
  const grace = GRACE_DAYS * 86400;
  switch (s.status) {
    case 'trialing':
      return (s.trial_ends_at ?? 0) > now;
    case 'active':
      return s.current_period_end == null || s.current_period_end + grace > now;
    case 'past_due':
      return (s.current_period_end ?? 0) + grace > now;
    default:
      return false;
  }
}
