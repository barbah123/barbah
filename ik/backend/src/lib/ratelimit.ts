import type { Env } from '../index.ts';
import { HttpError } from './http.ts';

// Sabit pencereli sayaç (D1). Kaba kuvvet denemelerini (giriş, davet kodu) yavaşlatır.
export async function rateLimit(env: Env, key: string, max: number, windowSec: number): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN window_start <= ?3 THEN 1 ELSE count + 1 END,
       window_start = CASE WHEN window_start <= ?3 THEN ?2 ELSE window_start END
     RETURNING count`
  )
    .bind(key, now, now - windowSec)
    .first<{ count: number }>();
  if (row && row.count > max) throw new HttpError(429, 'Çok fazla deneme. Lütfen biraz sonra tekrar deneyin.');
}
