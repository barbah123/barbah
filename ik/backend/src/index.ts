import { attendanceRoutes } from './routes/attendance.ts';
import { authRoutes } from './routes/auth.ts';
import { departmentRoutes } from './routes/departments.ts';
import { deviceRoutes } from './routes/devices.ts';
import { documentRoutes } from './routes/documents.ts';
import { leaveRoutes } from './routes/leaves.ts';
import { isLeaveFilePath, leaveFileRoutes } from './routes/leaveFiles.ts';
import { importRoutes, isImportPath } from './routes/imports.ts';
import { profileRoutes } from './routes/profile.ts';
import { timesheetRoutes } from './routes/timesheets.ts';
import { employeeRoutes } from './routes/employees.ts';
import { legalRoutes } from './routes/legal.ts';
import { meRoutes } from './routes/me.ts';
import { platformRoutes } from './routes/platform.ts';
import { reportRoutes } from './routes/reports.ts';
import { tenantRoutes } from './routes/tenant.ts';
import { workplaceRoutes } from './routes/workplaces.ts';
import { runScheduled } from './lib/cron.ts';
import { corsHeaders, HttpError, json } from './lib/http.ts';
import { timingSafeEqual } from './lib/password.ts';

export interface Env {
  DB: D1Database;
  JWT_SECRET: string;
  EXPO_ACCESS_TOKEN?: string;       // Expo push güvenliği açıksa (secret)
  PLATFORM_ADMIN_EMAILS?: string;   // virgülle ayrılmış platform yöneticileri (secret)
  CRON_SECRET?: string;             // /internal/tick için yedek tetikleyici anahtarı (secret)
  APP_NAME?: string;
  LEGAL_ENTITY?: string;
  SUPPORT_EMAIL?: string;
  DOCS?: R2Bucket;                  // çalışan belgeleri (R2)
  DOCS_KEY?: string;                // belge şifreleme ana anahtarı (secret)
  EMAIL?: import('./lib/email.ts').EmailBinding; // Cloudflare Email Service ([[send_email]])
  EMAIL_FROM?: string;              // gönderen adres, ör. rita@aritaturk.com
}

type Handler = (request: Request, env: Env, path: string, ctx: ExecutionContext) => Promise<Response>;

const ROUTES: [string, Handler][] = [
  ['/auth', authRoutes],
  ['/me', meRoutes],
  ['/tenant', tenantRoutes],
  ['/employees', employeeRoutes],
  ['/departments', departmentRoutes],
  ['/workplaces', workplaceRoutes],
  ['/devices', deviceRoutes],
  ['/attendance', attendanceRoutes],
  ['/reports', reportRoutes],
  ['/leaves', leaveRoutes],
  ['/platform', platformRoutes],
  ['/legal', legalRoutes],
];

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
    const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
    try {
      if (path === '/' || path === '/health') return json({ ok: true, service: 'ik-api' });
      // Cloudflare cron'u aksarsa dışarıdan (ör. GitHub Actions) tetiklemek için; işler idempotent.
      if (path === '/internal/tick' && request.method === 'POST') {
        const key = request.headers.get('X-Cron-Secret') ?? '';
        if (!env.CRON_SECRET || !timingSafeEqual(key, env.CRON_SECRET)) return json({ error: 'Yetkisiz' }, 401);
        return json({ ok: true, ...(await runScheduled(env)) });
      }
      if (path === '/documents/file' || path.startsWith('/me/documents') || /^\/employees\/[^/]+\/documents(\/|$)/.test(path)) {
        return await documentRoutes(request, env, path);
      }
      if (/^\/me\/(profile|education)(\/|$)/.test(path) || /^\/employees\/[^/]+\/(profile|education)(\/|$)/.test(path)) {
        return await profileRoutes(request, env, path);
      }
      if (isLeaveFilePath(path)) return await leaveFileRoutes(request, env, path, ctx);
      if (isImportPath(path)) return await importRoutes(request, env, path);
      if (path.startsWith('/me/leaves') || /^\/employees\/[^/]+\/leave/.test(path)) {
        return await leaveRoutes(request, env, path, ctx);
      }
      if (path.startsWith('/me/timesheet') || /^\/employees\/[^/]+\/timesheet(\/|$)/.test(path)) {
        return await timesheetRoutes(request, env, path, ctx);
      }
      for (const [prefix, handler] of ROUTES) {
        if (path === prefix || path.startsWith(prefix + '/')) return await handler(request, env, path, ctx);
      }
      return json({ error: 'Bulunamadı' }, 404);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Sunucu hatası' }, 500);
    }
  },

  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runScheduled(env).then((r) => console.log('cron', JSON.stringify(r))));
  },
};
