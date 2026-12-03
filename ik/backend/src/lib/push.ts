// Expo Push Service üzerinden iOS (APNs) + Android (FCM) bildirimi.
// Sertifika/anahtar yönetimini Expo (EAS) üstlenir; sunucu yalnızca Expo push token'larına gönderir.
import type { Env } from '../index.ts';

export interface PushMessage {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

export async function sendToTokens(env: Env, tokens: string[], msg: PushMessage): Promise<number> {
  let sent = 0;
  for (let i = 0; i < tokens.length; i += 100) {
    const chunk = tokens.slice(i, i + 100);
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}),
      },
      body: JSON.stringify(chunk.map((to) => ({ to, sound: 'default', priority: 'high', ...msg }))),
    });
    if (!res.ok) {
      console.error('expo push failed', res.status, await res.text());
      continue;
    }
    const out = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
    const dead: string[] = [];
    out.data?.forEach((t, idx) => {
      if (t.status === 'ok') sent++;
      else if (t.details?.error === 'DeviceNotRegistered') dead.push(chunk[idx]);
    });
    if (dead.length) {
      await env.DB.prepare(`DELETE FROM push_tokens WHERE token IN (${dead.map(() => '?').join(',')})`)
        .bind(...dead)
        .run();
    }
  }
  return sent;
}

export async function notifyEmployees(env: Env, tenantId: string, employeeIds: string[], msg: PushMessage) {
  if (!employeeIds.length) return 0;
  const { results } = await env.DB.prepare(
    `SELECT token FROM push_tokens WHERE tenant_id = ? AND employee_id IN (${employeeIds.map(() => '?').join(',')})`
  )
    .bind(tenantId, ...employeeIds)
    .all<{ token: string }>();
  return results.length ? sendToTokens(env, results.map((r) => r.token), msg) : 0;
}

// Bir çalışanla ilgili onay işini kime bildireceğiz: doğrudan yöneticisi, yoksa İK + adminler.
export async function approversOf(env: Env, tenantId: string, employeeId: string): Promise<string[]> {
  const emp = await env.DB.prepare(`SELECT manager_id FROM employees WHERE id = ? AND tenant_id = ?`)
    .bind(employeeId, tenantId)
    .first<{ manager_id: string | null }>();
  if (emp?.manager_id && emp.manager_id !== employeeId) return [emp.manager_id];
  const { results } = await env.DB.prepare(
    `SELECT u.employee_id FROM users u WHERE u.tenant_id = ? AND u.active = 1 AND u.role IN ('admin','hr') AND u.employee_id != ?`
  )
    .bind(tenantId, employeeId)
    .all<{ employee_id: string }>();
  return results.map((r) => r.employee_id);
}
